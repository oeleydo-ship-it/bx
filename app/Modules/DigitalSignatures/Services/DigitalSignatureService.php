<?php

namespace App\Modules\DigitalSignatures\Services;

use App\Core\Models\Organization;
use App\Core\Services\AuditLogger;
use App\Models\User;
use App\Modules\DigitalSignatures\Models\SignatureAuditEvent;
use App\Modules\DigitalSignatures\Models\SignatureRequest;
use App\Modules\DigitalSignatures\Models\SignatureSigner;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Services\DocumentService;
use App\Shared\Storage\WorkspaceStorage;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use setasign\Fpdi\Fpdi;

class DigitalSignatureService
{
    /**
     * Longest accepted signature payload (a base64 image data URI of roughly 2.2 MB of image bytes).
     */
    public const MAX_SIGNATURE_DATA_LENGTH = 3_000_000;

    /**
     * Signature types whose data is an image data URI rather than typed text.
     */
    public const IMAGE_SIGNATURE_TYPES = ['drawn', 'uploaded'];

    public function __construct(
        private readonly WorkspaceStorage $workspaceStorage,
        private readonly DocumentService $documentService,
        private readonly AuditLogger $auditLogger
    ) {}

    public function createRequest(
        Organization $organization,
        User $creator,
        Document $document,
        array $data
    ): array {
        return DB::transaction(function () use ($organization, $creator, $document, $data) {
            $sigRequest = SignatureRequest::create([
                'organization_id' => $organization->id,
                'document_id' => $document->id,
                'created_by' => $creator->id,
                'title' => $data['title'],
                'message' => $data['message'] ?? null,
                'status' => 'sent',
                'expires_at' => ! empty($data['expires_at']) ? $data['expires_at'] : now()->addDays(14),
            ]);

            $signingLinks = [];
            foreach ($data['signers'] as $idx => $signerData) {
                $plainToken = Str::random(56);
                $requiredFields = $this->normalizeFieldBoxes($signerData['required_fields'] ?? []);

                $signer = SignatureSigner::create([
                    'signature_request_id' => $sigRequest->id,
                    'name' => $signerData['name'],
                    'email' => strtolower(trim($signerData['email'])),
                    'role' => $signerData['role'] ?? 'Signer',
                    'signing_order' => $idx + 1,
                    'token_hash' => hash('sha256', $plainToken),
                    'status' => 'pending',
                    'display_name' => $signerData['name'],
                    'include_timestamp' => true,
                    'required_fields' => ! empty($requiredFields) ? $requiredFields : null,
                ]);
                $signingLinks[] = [
                    'signer' => $signer,
                    'url' => url("/sign/{$plainToken}"),
                ];
            }

            $this->logEvent($sigRequest, null, 'request.created', $creator->name, $creator->email, [
                'signers_count' => count($signingLinks),
            ]);

            $this->auditLogger->log('digital_signatures.request_created', $organization, $creator, $sigRequest);

            return [
                'request' => $sigRequest,
                'links' => $signingLinks,
            ];
        });
    }

    public function regenerateSignerLink(
        SignatureRequest $sigRequest,
        SignatureSigner $signer,
        User $actor
    ): string {
        if (in_array($sigRequest->status, ['completed', 'voided', 'declined'], true)) {
            throw new \RuntimeException('Signing links can only be generated while a request is awaiting signatures.');
        }

        if ($signer->status === 'signed') {
            throw new \RuntimeException("{$signer->name} has already signed this document.");
        }

        $plainToken = Str::random(56);
        $signer->update([
            'token_hash' => hash('sha256', $plainToken),
        ]);

        $this->logEvent($sigRequest, $signer, 'signer.link_generated', $actor->name, $actor->email);

        return url("/sign/{$plainToken}");
    }

    /**
     * @param  array<string, mixed>  $options
     */
    public function recordSignature(
        SignatureSigner $signer,
        string $signatureType,
        string $signatureData,
        ?string $ipAddress = null,
        ?string $userAgent = null,
        array $options = []
    ): SignatureRequest {
        return DB::transaction(function () use ($signer, $signatureType, $signatureData, $ipAddress, $userAgent, $options) {
            // Lock the envelope so two signers finishing at once cannot both miss the other's signature.
            $sigRequest = SignatureRequest::whereKey($signer->signature_request_id)
                ->lockForUpdate()
                ->with(['document', 'organization', 'creator'])
                ->firstOrFail();
            $signer->refresh();

            if (in_array($sigRequest->status, ['completed', 'declined', 'voided'], true)) {
                throw new \RuntimeException('This signature request is no longer active.');
            }

            if (in_array($signer->status, ['signed', 'declined'], true)) {
                throw new \RuntimeException('You have already responded to this signature request.');
            }

            $displayName = trim((string) ($options['display_name'] ?? $signer->name));
            if ($displayName === '') {
                $displayName = $signer->name;
            }

            $includeTimestamp = array_key_exists('include_timestamp', $options)
                ? (bool) $options['include_timestamp']
                : true;

            $placements = $this->normalizePlacements(
                $options['placements'] ?? [],
                $displayName,
                $includeTimestamp
            );

            // If required fields existed and no explicit placement was passed, stamp into required fields automatically
            if (empty($placements) && ! empty($signer->required_fields) && is_array($signer->required_fields)) {
                $placements = $this->normalizePlacements(
                    $signer->required_fields,
                    $displayName,
                    $includeTimestamp
                );
            }

            $signedAt = now();

            $signer->update([
                'status' => 'signed',
                'signature_type' => $signatureType,
                'signature_data' => $signatureData,
                'display_name' => $displayName,
                'signature_color' => $options['signature_color'] ?? '#0F172A',
                'signature_font' => $options['signature_font'] ?? 'script',
                'include_timestamp' => $includeTimestamp,
                'placements' => ! empty($placements) ? $placements : null,
                'ip_address' => $ipAddress,
                'user_agent' => $userAgent,
                'signed_at' => $signedAt,
            ]);

            $this->logEvent($sigRequest, $signer, 'signer.signed', $signer->name, $signer->email, [
                'signature_type' => $signatureType,
                'display_name' => $displayName,
                'include_timestamp' => $includeTimestamp,
                'placements_count' => count($placements),
            ], $ipAddress);

            $allSigners = $sigRequest->signers()->orderBy('signing_order')->get();
            if ($allSigners->every(fn (SignatureSigner $s) => $s->status === 'signed')) {
                $signedDoc = $this->generateSignedPdfWithCertificate($sigRequest, $allSigners->all());
                $sigRequest->update([
                    'status' => 'completed',
                    'signed_document_id' => $signedDoc->id,
                    'completed_at' => now(),
                ]);

                $this->logEvent($sigRequest, null, 'request.completed', 'BoxDocuments', null, [
                    'signed_document_id' => $signedDoc->id,
                ], $ipAddress);

                $this->auditLogger->log('digital_signatures.completed', $sigRequest->organization, null, $sigRequest, [
                    'signed_document_id' => $signedDoc->id,
                ]);
            } else {
                $sigRequest->update(['status' => 'partially_signed']);
            }

            return $sigRequest->fresh(['signers', 'signedDocument']);
        });
    }

    public function declineSignature(SignatureSigner $signer, string $reason, ?string $ipAddress = null): void
    {
        $sigRequest = $signer->request;

        if (! in_array($sigRequest->status, ['sent', 'partially_signed'], true)) {
            throw new \RuntimeException('This signature request is no longer active.');
        }

        if (in_array($signer->status, ['signed', 'declined'], true)) {
            throw new \RuntimeException('You have already responded to this signature request.');
        }

        $signer->update([
            'status' => 'declined',
            'declined_reason' => $reason,
            'ip_address' => $ipAddress,
        ]);
        $sigRequest->update(['status' => 'declined']);

        $this->logEvent($sigRequest, $signer, 'signer.declined', $signer->name, $signer->email, [
            'reason' => $reason,
        ], $ipAddress);
    }

    public function logEvent(
        SignatureRequest $request,
        ?SignatureSigner $signer,
        string $event,
        ?string $actorName = null,
        ?string $actorEmail = null,
        array $metadata = [],
        ?string $ipAddress = null
    ): SignatureAuditEvent {
        return SignatureAuditEvent::create([
            'signature_request_id' => $request->id,
            'signer_id' => $signer?->id,
            'event' => $event,
            'actor_name' => $actorName,
            'actor_email' => $actorEmail,
            'ip_address' => $ipAddress ?? request()?->ip(),
            'metadata' => $metadata,
            'created_at' => now(),
        ]);
    }

    /**
     * Stamp every signer's placed signature(s), displayed name, and optional timestamp
     * directly onto the target PDF page coordinates, then append a verifiable Certificate of Completion.
     *
     * @param  array<int, SignatureSigner>  $signers
     */
    private function generateSignedPdfWithCertificate(SignatureRequest $sigRequest, array $signers): Document
    {
        $tmpDir = storage_path('app/private/tmp');
        File::ensureDirectoryExists($tmpDir);

        $sourceDoc = $sigRequest->document;
        $inPath = $tmpDir.DIRECTORY_SEPARATOR.'sig_in_'.Str::uuid().'.pdf';
        $outPath = $tmpDir.DIRECTORY_SEPARATOR.'sig_out_'.Str::uuid().'.pdf';
        $tempImages = [];
        $signerPngMap = [];

        file_put_contents($inPath, $this->workspaceStorage->disk($sourceDoc->storage_disk)->get($sourceDoc->storage_path));

        try {
            // Write each drawn or uploaded signature image to a temp file once per signer
            foreach ($signers as $signer) {
                if (! in_array($signer->signature_type, self::IMAGE_SIGNATURE_TYPES, true)) {
                    continue;
                }

                $image = $this->decodeSignatureImage((string) $signer->signature_data);
                if ($image === null) {
                    continue;
                }

                $sigImagePath = $tmpDir.DIRECTORY_SEPARATOR.'sig_img_'.Str::uuid().'.'.strtolower($image['type']);
                file_put_contents($sigImagePath, $image['bytes']);
                $tempImages[] = $sigImagePath;
                $signerPngMap[$signer->id] = ['path' => $sigImagePath, 'type' => $image['type']];
            }

            $pdf = new Fpdi;
            $pdf->SetCompression(true);
            $pdf->SetAutoPageBreak(false);
            $pageCount = $pdf->setSourceFile($inPath);

            for ($p = 1; $p <= $pageCount; $p++) {
                $tpl = $pdf->importPage($p);
                $size = $pdf->getTemplateSize($tpl);
                $pageW = (float) $size['width'];
                $pageH = (float) $size['height'];

                $pdf->AddPage($pageW > $pageH ? 'L' : 'P', [$pageW, $pageH]);
                $pdf->useTemplate($tpl, 0, 0, $pageW, $pageH);

                // Stamp all drag-and-drop placements targeting page $p
                foreach ($signers as $signer) {
                    $placements = is_array($signer->placements) ? $signer->placements : [];
                    foreach ($placements as $placement) {
                        if ((int) ($placement['page'] ?? 0) !== $p) {
                            continue;
                        }
                        $this->stampSignatureOnPage(
                            pdf: $pdf,
                            signer: $signer,
                            placement: $placement,
                            pageW: $pageW,
                            pageH: $pageH,
                            sigImage: $signerPngMap[$signer->id] ?? null
                        );
                    }
                }
            }

            // Append Certificate of Completion page
            $pdf->SetAutoPageBreak(true, 15);
            $pdf->AddPage('P', 'A4');
            $pdf->SetFont('Helvetica', 'B', 16);
            $pdf->SetTextColor(15, 23, 42);
            $pdf->Cell(0, 10, 'Certificate of Electronic Signature & Completion', 0, 1);

            $pdf->SetFont('Helvetica', '', 10);
            $pdf->SetTextColor(71, 85, 105);
            $pdf->Cell(0, 6, 'Organization: '.$this->toLatin1($sigRequest->organization->name), 0, 1);
            $pdf->Cell(0, 6, 'Document Title: '.$this->toLatin1($sigRequest->title), 0, 1);
            $pdf->Cell(0, 6, 'Envelope ID: '.$sigRequest->id, 0, 1);
            $pdf->Cell(0, 6, 'Completed At (UTC): '.now()->utc()->toIso8601String(), 0, 1);
            $pdf->Cell(0, 6, 'Original SHA-256: '.($sourceDoc->checksum_sha256 ?: hash_file('sha256', $inPath)), 0, 1);
            $pdf->Ln(6);

            foreach ($signers as $signer) {
                $pdf->SetDrawColor(203, 213, 225);
                $pdf->SetLineWidth(0.2);
                $pdf->Line(10, $pdf->GetY(), 200, $pdf->GetY());
                $pdf->Ln(4);

                $shownName = $signer->display_name ?: $signer->name;
                $pdf->SetFont('Helvetica', 'B', 11);
                $pdf->SetTextColor(15, 23, 42);
                $pdf->Cell(0, 6, $this->toLatin1("{$shownName} ({$signer->role}) - {$signer->email}"), 0, 1);

                $placedPages = collect($signer->placements ?? [])
                    ->pluck('page')
                    ->unique()
                    ->sort()
                    ->implode(', ');
                $pagesLabel = $placedPages !== '' ? " | Stamped Page(s): {$placedPages}" : '';

                $pdf->SetFont('Helvetica', '', 9);
                $pdf->SetTextColor(100, 116, 139);
                $pdf->Cell(
                    0,
                    5,
                    'Signed At: '.(($signer->signed_at ?? now())->utc()->toIso8601String()).' | IP: '.($signer->ip_address ?? 'N/A').$pagesLabel,
                    0,
                    1
                );

                $certificateImage = $signerPngMap[$signer->id] ?? null;
                $certificateImageInfo = $certificateImage !== null ? @getimagesize($certificateImage['path']) : false;
                $certificateRatio = $certificateImageInfo ? min(48 / $certificateImageInfo[0], 16 / $certificateImageInfo[1]) : 0;
                if (
                    $certificateImage !== null
                    && $certificateRatio > 0
                    && $this->drawSignatureImage(
                        $pdf,
                        $certificateImage,
                        12,
                        $pdf->GetY() + 2,
                        $certificateImageInfo[0] * $certificateRatio,
                        $certificateImageInfo[1] * $certificateRatio
                    )
                ) {
                    $pdf->Ln(20);
                } else {
                    $pdf->SetFont('Times', 'I', 18);
                    $pdf->SetTextColor(15, 23, 42);
                    $typedText = $signer->signature_type === 'typed' ? (string) $signer->signature_data : '';
                    $pdf->Cell(0, 12, $this->toLatin1($typedText !== '' ? $typedText : $shownName), 0, 1);
                }
                $pdf->Ln(3);
            }

            $pdf->Output('F', $outPath);

            $signedName = 'Signed - '.pathinfo($sourceDoc->name, PATHINFO_FILENAME).'.pdf';
            $uploaded = new UploadedFile($outPath, $signedName, 'application/pdf', UPLOAD_ERR_OK, true);

            return $this->documentService->upload(
                organization: $sigRequest->organization,
                owner: $sigRequest->creator,
                file: $uploaded,
                folderId: $sourceDoc->folder_id,
                source: 'digital_signatures',
                sourceReferenceId: $sigRequest->id,
                description: "Signed PDF for envelope: {$sigRequest->title}"
            );
        } finally {
            if (file_exists($inPath)) {
                @unlink($inPath);
            }
            if (file_exists($outPath)) {
                @unlink($outPath);
            }
            foreach ($tempImages as $img) {
                if (file_exists($img)) {
                    @unlink($img);
                }
            }
        }
    }

    /**
     * Render a single placed signature stamp (signature ink/script + displayed name + optional timestamp)
     * onto the active Fpdi page at exact normalized coordinates.
     *
     * @param  array<string, mixed>  $placement
     * @param  array{path: string, type: string}|null  $sigImage
     */
    private function stampSignatureOnPage(
        Fpdi $pdf,
        SignatureSigner $signer,
        array $placement,
        float $pageW,
        float $pageH,
        ?array $sigImage
    ): void {
        $x = max(0.0, min(0.96, (float) ($placement['x'] ?? 0.1))) * $pageW;
        $y = max(0.0, min(0.96, (float) ($placement['y'] ?? 0.8))) * $pageH;
        $w = max(18.0, min($pageW - $x, (float) ($placement['width'] ?? 0.24) * $pageW));
        $h = max(10.0, min($pageH - $y, (float) ($placement['height'] ?? 0.09) * $pageH));

        $displayName = trim((string) ($placement['display_name'] ?? $signer->display_name ?? $signer->name));
        $showName = ($placement['show_name'] ?? true) !== false && $displayName !== '';
        $includeTimestamp = array_key_exists('include_timestamp', $placement)
            ? (bool) $placement['include_timestamp']
            : (bool) ($signer->include_timestamp ?? true);

        $metaLines = ($showName ? 1 : 0) + ($includeTimestamp ? 1 : 0);
        $metaFontPt = max(6.5, min(9.0, $h * 0.40));
        $metaLineMm = max(2.5, min(3.9, $metaFontPt * 0.40));
        $metaBlockH = $metaLines > 0 ? ($metaLines * $metaLineMm) + 1.0 : 0.0;
        $sigAreaH = max(5.0, $h - $metaBlockH);

        [$r, $g, $b] = $this->hexToRgb((string) ($signer->signature_color ?: '#0F172A'));

        // 1. Signature Graphic or Styled Typed Signature
        $imageDrawn = false;
        $imgInfo = $sigImage !== null ? @getimagesize($sigImage['path']) : false;
        if ($sigImage !== null && $imgInfo && $imgInfo[0] > 0 && $imgInfo[1] > 0) {
            $ratio = min($w / $imgInfo[0], $sigAreaH / $imgInfo[1]);
            $drawW = max(4.0, $imgInfo[0] * $ratio);
            $drawH = max(3.0, $imgInfo[1] * $ratio);
            $drawY = $y + max(0.0, ($sigAreaH - $drawH));
            $imageDrawn = $this->drawSignatureImage($pdf, $sigImage, $x, $drawY, $drawW, $drawH);
        }

        if (! $imageDrawn) {
            $typedSource = $signer->signature_type === 'typed' ? (string) $signer->signature_data : '';
            $typedText = $this->toLatin1($typedSource !== '' ? $typedSource : ($displayName ?: $signer->name));
            [$fontFamily, $fontStyle] = match ($signer->signature_font) {
                'modern' => ['Helvetica', 'BI'],
                'serif' => ['Times', 'I'],
                default => ['Times', 'BI'],
            };

            $sigFontPt = max(10.0, min(24.0, $sigAreaH * 1.85));
            $pdf->SetFont($fontFamily, $fontStyle, $sigFontPt);
            $strW = $pdf->GetStringWidth($typedText);
            if ($strW > ($w - 1.0) && $strW > 0) {
                $sigFontPt = max(7.0, $sigFontPt * (($w - 1.0) / $strW));
                $pdf->SetFont($fontFamily, $fontStyle, $sigFontPt);
            }

            $pdf->SetTextColor($r, $g, $b);
            $cellH = min($sigAreaH, max(4.0, $sigFontPt * 0.42));
            $pdf->SetXY($x, $y + max(0.0, $sigAreaH - $cellH - 0.3));
            $pdf->Cell($w, $cellH, $typedText, 0, 0, 'L');
        }

        // 2. Subtle Baseline + Displayed Name + Optional Timestamp
        if ($metaLines > 0) {
            $ruleY = $y + $sigAreaH + 0.2;
            $pdf->SetDrawColor(148, 163, 184);
            $pdf->SetLineWidth(0.16);
            $pdf->Line($x, $ruleY, $x + $w, $ruleY);

            $cursorY = $ruleY + 0.5;

            if ($showName) {
                $pdf->SetFont('Helvetica', 'B', $metaFontPt);
                $pdf->SetTextColor(15, 23, 42);
                $pdf->SetXY($x, $cursorY);
                $pdf->Cell($w, $metaLineMm, $this->toLatin1($displayName), 0, 0, 'L');
                $cursorY += $metaLineMm;
            }

            if ($includeTimestamp) {
                $ts = ($signer->signed_at ?? now())->utc()->format('Y-m-d H:i \U\T\C');
                $pdf->SetFont('Helvetica', '', max(6.0, $metaFontPt - 0.8));
                $pdf->SetTextColor(71, 85, 105);
                $pdf->SetXY($x, $cursorY);
                $pdf->Cell($w, $metaLineMm, $this->toLatin1($ts), 0, 0, 'L');
            }
        }
    }

    /**
     * @param  array<int, mixed>  $rawPlacements
     * @return array<int, array<string, mixed>>
     */
    private function normalizePlacements(array $rawPlacements, string $displayName, bool $includeTimestamp): array
    {
        $normalized = [];
        foreach ($rawPlacements as $p) {
            if (! is_array($p)) {
                continue;
            }
            $normalized[] = [
                'page' => max(1, (int) ($p['page'] ?? 1)),
                'x' => round(max(0.0, min(0.98, (float) ($p['x'] ?? 0.1))), 4),
                'y' => round(max(0.0, min(0.98, (float) ($p['y'] ?? 0.8))), 4),
                'width' => round(max(0.04, min(0.95, (float) ($p['width'] ?? 0.24))), 4),
                'height' => round(max(0.02, min(0.6, (float) ($p['height'] ?? 0.09))), 4),
                'show_name' => ($p['show_name'] ?? true) !== false,
                'display_name' => trim((string) ($p['display_name'] ?? $displayName)) ?: $displayName,
                'include_timestamp' => array_key_exists('include_timestamp', $p)
                    ? (bool) $p['include_timestamp']
                    : $includeTimestamp,
            ];
        }

        return $normalized;
    }

    /**
     * @param  array<int, mixed>  $rawBoxes
     * @return array<int, array<string, mixed>>
     */
    private function normalizeFieldBoxes(array $rawBoxes): array
    {
        $normalized = [];
        foreach ($rawBoxes as $b) {
            if (! is_array($b)) {
                continue;
            }
            $normalized[] = [
                'page' => max(1, (int) ($b['page'] ?? 1)),
                'x' => round(max(0.0, min(0.98, (float) ($b['x'] ?? 0.1))), 4),
                'y' => round(max(0.0, min(0.98, (float) ($b['y'] ?? 0.8))), 4),
                'width' => round(max(0.04, min(0.95, (float) ($b['width'] ?? 0.24))), 4),
                'height' => round(max(0.02, min(0.6, (float) ($b['height'] ?? 0.09))), 4),
                'label' => ! empty($b['label']) ? trim((string) $b['label']) : 'Required Signature',
            ];
        }

        return $normalized;
    }

    /**
     * Decode a drawn or uploaded signature image from a base64 data URI.
     * Returns null unless it is a real PNG or JPEG of sensible dimensions.
     *
     * @return array{bytes: string, type: 'PNG'|'JPG'}|null
     */
    public function decodeSignatureImage(string $dataUri): ?array
    {
        if (strlen($dataUri) > self::MAX_SIGNATURE_DATA_LENGTH) {
            return null;
        }

        if (! preg_match('/^data:image\/(png|jpe?g);base64,/i', $dataUri, $matches)) {
            return null;
        }

        $bytes = base64_decode(substr($dataUri, strlen($matches[0])), true);
        if ($bytes === false || $bytes === '') {
            return null;
        }

        $info = @getimagesizefromstring($bytes);
        if (! $info || $info[0] < 1 || $info[1] < 1 || $info[0] > 4000 || $info[1] > 4000) {
            return null;
        }

        return match ($info[2]) {
            IMAGETYPE_PNG => ['bytes' => $bytes, 'type' => 'PNG'],
            IMAGETYPE_JPEG => ['bytes' => $bytes, 'type' => 'JPG'],
            default => null,
        };
    }

    /**
     * Place a signature image on the current PDF page. Returns false when the PDF
     * library cannot embed it (for example an interlaced PNG), so the caller can fall back to text.
     *
     * @param  array{path: string, type: string}  $sigImage
     */
    private function drawSignatureImage(Fpdi $pdf, array $sigImage, float $x, float $y, float $w, float $h): bool
    {
        try {
            $pdf->Image($sigImage['path'], $x, $y, $w, $h, $sigImage['type']);

            return true;
        } catch (\Throwable $e) {
            report($e);

            return false;
        }
    }

    private function toLatin1(string $text): string
    {
        return @iconv('UTF-8', 'windows-1252//TRANSLIT//IGNORE', $text) ?: $text;
    }

    /**
     * @return array{0: int, 1: int, 2: int}
     */
    private function hexToRgb(string $hex): array
    {
        $clean = ltrim(trim($hex), '#');
        if (strlen($clean) === 3) {
            $clean = $clean[0].$clean[0].$clean[1].$clean[1].$clean[2].$clean[2];
        }
        if (strlen($clean) !== 6 || ! ctype_xdigit($clean)) {
            return [15, 23, 42];
        }

        return [
            hexdec(substr($clean, 0, 2)),
            hexdec(substr($clean, 2, 2)),
            hexdec(substr($clean, 4, 2)),
        ];
    }
}
