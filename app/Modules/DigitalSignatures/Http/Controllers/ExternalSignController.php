<?php

namespace App\Modules\DigitalSignatures\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\DigitalSignatures\Models\SignatureSigner;
use App\Modules\DigitalSignatures\Services\DigitalSignatureService;
use App\Shared\Storage\DocumentStorageService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ExternalSignController extends Controller
{
    public function show(string $token, DigitalSignatureService $service): Response
    {
        $signer = $this->resolveSigner($token);
        $sigRequest = $signer->request->load([
            'organization:id,name',
            'document:id,name,size_bytes',
            'signedDocument:id,name,size_bytes',
            'signers:id,signature_request_id,name,role,status,display_name,include_timestamp,placements,signed_at',
        ]);

        if ($signer->status === 'pending') {
            $signer->update(['status' => 'viewed']);
            $service->logEvent($sigRequest, $signer, 'signer.viewed', $signer->name, $signer->email);
        }

        $coSignerPlacements = $sigRequest->signers
            ->filter(fn (SignatureSigner $s) => $s->id !== $signer->id && $s->status === 'signed' && ! empty($s->placements))
            ->flatMap(function (SignatureSigner $s): array {
                return collect($s->placements)->map(fn (array $p) => [
                    'page' => (int) ($p['page'] ?? 1),
                    'x' => (float) ($p['x'] ?? 0.1),
                    'y' => (float) ($p['y'] ?? 0.8),
                    'width' => (float) ($p['width'] ?? 0.24),
                    'height' => (float) ($p['height'] ?? 0.09),
                    'signer_name' => $s->display_name ?: $s->name,
                    'signed_at' => $s->signed_at?->toIso8601String(),
                ])->all();
            })
            ->values()
            ->all();

        return Inertia::render('DigitalSignatures/Sign', [
            'token' => $token,
            'signer' => [
                'id' => $signer->id,
                'name' => $signer->name,
                'email' => $signer->email,
                'role' => $signer->role,
                'status' => $signer->status,
                'signed_at' => $signer->signed_at?->toIso8601String(),
                'display_name' => $signer->display_name ?: $signer->name,
                'include_timestamp' => $signer->include_timestamp ?? true,
                'required_fields' => $signer->required_fields ?? [],
                'placements' => $signer->placements ?? [],
            ],
            'coSignerPlacements' => $coSignerPlacements,
            'signatureRequest' => [
                'id' => $sigRequest->id,
                'title' => $sigRequest->title,
                'message' => $sigRequest->message,
                'status' => $sigRequest->status,
                'organization_name' => $sigRequest->organization->name,
                'document_name' => $sigRequest->document->name,
                'is_completed' => $sigRequest->status === 'completed' && $sigRequest->signed_document_id !== null,
            ],
        ]);
    }

    public function previewPdf(string $token, DocumentStorageService $storage): StreamedResponse
    {
        $signer = $this->resolveSigner($token);
        $sigRequest = $signer->request->load(['document', 'signedDocument']);

        $doc = ($signer->status === 'signed' && $sigRequest->signedDocument)
            ? $sigRequest->signedDocument
            : $sigRequest->document;

        return $storage->streamInline($doc->storage_disk, $doc->storage_path, $doc->name, $doc->mime_type);
    }

    public function downloadSignedPdf(string $token, DocumentStorageService $storage): StreamedResponse
    {
        $signer = $this->resolveSigner($token);
        $sigRequest = $signer->request->load(['document', 'signedDocument']);

        if ($signer->status !== 'signed') {
            abort(403, 'Complete signing before downloading the signed document.');
        }

        $doc = $sigRequest->signedDocument ?? $sigRequest->document;

        return $storage->streamDownload($doc->storage_disk, $doc->storage_path, $doc->name, $doc->mime_type);
    }

    public function sign(Request $request, string $token, DigitalSignatureService $service): RedirectResponse
    {
        $signer = $this->resolveSigner($token);

        $validated = $request->validate([
            'signature_type' => ['required', 'in:drawn,typed,uploaded'],
            'signature_data' => [
                'required',
                'string',
                'max:'.DigitalSignatureService::MAX_SIGNATURE_DATA_LENGTH,
                function (string $attribute, mixed $value, \Closure $fail) use ($request, $service): void {
                    $type = $request->input('signature_type');
                    if ($type === 'typed' && mb_strlen((string) $value) > 255) {
                        $fail('The typed signature may not be longer than 255 characters.');
                    }
                    if (in_array($type, ['drawn', 'uploaded'], true) && $service->decodeSignatureImage((string) $value) === null) {
                        $fail('The signature image must be a valid PNG or JPEG image.');
                    }
                },
            ],
            'display_name' => ['nullable', 'string', 'max:255'],
            'signature_color' => ['nullable', 'string', 'max:16'],
            'signature_font' => ['nullable', 'in:script,serif,modern'],
            'include_timestamp' => ['nullable', 'boolean'],
            'placements' => ['nullable', 'array', 'max:30'],
            'placements.*.page' => ['required', 'integer', 'min:1', 'max:1000'],
            'placements.*.x' => ['required', 'numeric', 'min:0', 'max:0.98'],
            'placements.*.y' => ['required', 'numeric', 'min:0', 'max:0.98'],
            'placements.*.width' => ['required', 'numeric', 'min:0.04', 'max:0.95'],
            'placements.*.height' => ['required', 'numeric', 'min:0.02', 'max:0.6'],
            'placements.*.include_timestamp' => ['nullable', 'boolean'],
            'placements.*.show_name' => ['nullable', 'boolean'],
            'placements.*.display_name' => ['nullable', 'string', 'max:255'],
        ]);

        try {
            $service->recordSignature(
                signer: $signer,
                signatureType: $validated['signature_type'],
                signatureData: $validated['signature_data'],
                ipAddress: $request->ip(),
                userAgent: $request->userAgent(),
                options: [
                    'display_name' => $validated['display_name'] ?? $signer->name,
                    'signature_color' => $validated['signature_color'] ?? '#0F172A',
                    'signature_font' => $validated['signature_font'] ?? 'script',
                    'include_timestamp' => array_key_exists('include_timestamp', $validated)
                        ? (bool) $validated['include_timestamp']
                        : true,
                    'placements' => $validated['placements'] ?? [],
                ]
            );
        } catch (\RuntimeException $e) {
            return back()->with('error', $e->getMessage());
        } catch (\Throwable $e) {
            report($e);

            return back()->with('error', 'We could not record your signature. Please try again.');
        }

        return back()->with('success', 'Thank you! Your electronic signature has been recorded onto the document.');
    }

    public function decline(Request $request, string $token, DigitalSignatureService $service): RedirectResponse
    {
        $signer = $this->resolveSigner($token);
        $validated = $request->validate(['reason' => ['required', 'string', 'max:1000']]);

        try {
            $service->declineSignature($signer, $validated['reason'], $request->ip());
        } catch (\RuntimeException $e) {
            return back()->with('error', $e->getMessage());
        }

        return back()->with('success', 'You have declined to sign this document.');
    }

    private function resolveSigner(string $token): SignatureSigner
    {
        $signer = SignatureSigner::with(['request.document', 'request.organization'])
            ->where('token_hash', hash('sha256', $token))
            ->firstOrFail();

        $isExpired = $signer->request->expires_at && $signer->request->expires_at->isPast();

        // Signers who already signed keep access to their copy after the request expires.
        if ($signer->request->status === 'voided' || ($isExpired && $signer->status !== 'signed')) {
            abort(410, 'This signature request has expired or been voided.');
        }

        return $signer;
    }
}
