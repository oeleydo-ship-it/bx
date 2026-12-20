<?php

namespace App\Modules\PdfTools\Services;

use App\Core\Models\Organization;
use App\Core\Services\AuditLogger;
use App\Models\User;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Services\DocumentService;
use App\Shared\Storage\WorkspaceStorage;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use PhpOffice\PhpWord\Element\Section;
use PhpOffice\PhpWord\IOFactory;
use PhpOffice\PhpWord\PhpWord;
use PhpOffice\PhpWord\Settings as PhpWordSettings;
use RuntimeException;
use setasign\Fpdi\Fpdi;
use Smalot\PdfParser\Element\ElementArray;
use Smalot\PdfParser\Element\ElementXRef;
use Smalot\PdfParser\Page;
use Smalot\PdfParser\Parser as PdfParser;
use Smalot\PdfParser\PDFObject;

class PdfToolsService
{
    public function __construct(
        private readonly WorkspaceStorage $workspaceStorage,
        private readonly DocumentService $documentService,
        private readonly AuditLogger $auditLogger
    ) {}

    private function tempDirectory(): string
    {
        $dir = storage_path('app/private/tmp');
        if (! is_dir($dir)) {
            File::ensureDirectoryExists($dir);
        }

        return $dir;
    }

    /**
     * Copy a stored organization Document to a temporary local path for processing.
     */
    public function materializeDocument(Document $document): string
    {
        $disk = $this->workspaceStorage->disk($document->storage_disk);
        if (! $disk->exists($document->storage_path)) {
            throw new RuntimeException("Document \"{$document->name}\" could not be found in storage.");
        }

        $ext = $document->extension ?: 'pdf';
        $tmpPath = $this->tempDirectory().DIRECTORY_SEPARATOR.'in_'.Str::uuid().'.'.$ext;
        file_put_contents($tmpPath, $disk->get($document->storage_path));

        return $tmpPath;
    }

    public function createTempOutputPath(string $extension = 'pdf'): string
    {
        return $this->tempDirectory().DIRECTORY_SEPARATOR.'out_'.Str::uuid().'.'.$extension;
    }

    /**
     * Load a PDF into FPDI; if it uses compressed object streams unsupported by the free parser,
     * transparently normalize it via Collabora Online (/cool/convert-to/pdf) into a clean PDF 1.4 stream.
     *
     * @param  array<int, string>  $tempPathsToClean
     */
    private function openPdfWithFpdi(Fpdi $pdf, string $localPath, array &$tempPathsToClean = []): int
    {
        try {
            return $pdf->setSourceFile($localPath);
        } catch (\Throwable $e) {
            if (! (bool) config('services.collabora.enabled', true)) {
                throw $e;
            }

            $normalizedPath = $this->tempDirectory().DIRECTORY_SEPARATOR.'norm_'.Str::uuid().'.pdf';
            try {
                $this->convertViaCollabora($localPath, 'pdf', $normalizedPath);
                $tempPathsToClean[] = $normalizedPath;

                return $pdf->setSourceFile($normalizedPath);
            } catch (\Throwable) {
                if (file_exists($normalizedPath)) {
                    @unlink($normalizedPath);
                }
                throw $e;
            }
        }
    }

    /**
     * Convert a document (Word, Excel, PowerPoint, ODF, RTF, TXT, PDF) via Collabora Online's
     * built-in LibreOffice /cool/convert-to/{format} endpoint.
     */
    public function convertViaCollabora(string $inputPath, string $targetFormat, string $outputPath): void
    {
        if (! (bool) config('services.collabora.enabled', true) || empty(config('services.collabora.url'))) {
            throw new RuntimeException('Collabora Online conversion service is disabled.');
        }

        if (! file_exists($inputPath) || ! is_readable($inputPath)) {
            throw new RuntimeException('Source file is missing or unreadable for conversion.');
        }

        $baseUrl = rtrim((string) config('services.collabora.url', 'http://localhost:9980'), '/');
        $filename = basename($inputPath);
        $handle = fopen($inputPath, 'rb');
        if ($handle === false) {
            throw new RuntimeException('Unable to open source file for conversion.');
        }

        try {
            $response = Http::timeout(60)
                ->attach('data', $handle, $filename)
                ->post("{$baseUrl}/cool/convert-to/{$targetFormat}");
        } finally {
            if (is_resource($handle)) {
                fclose($handle);
            }
        }

        if (! $response->successful() || $response->body() === '') {
            throw new RuntimeException(
                "Collabora conversion service returned HTTP {$response->status()}. Ensure the Collabora container is running."
            );
        }

        $body = $response->body();
        if ($targetFormat === 'pdf' && (! str_starts_with($body, '%PDF-') || ! str_contains(substr($body, -1024), '%%EOF'))) {
            throw new RuntimeException('The conversion service did not return a PDF.');
        }
        if (file_put_contents($outputPath, $body) !== strlen($body)) {
            throw new RuntimeException('Could not write the converted document.');
        }
    }

    /**
     * Convert Office / Document files (DOCX, DOC, XLSX, XLS, PPTX, PPT, ODT, ODS, ODP, RTF, CSV, TXT)
     * into PDF using the integrated Collabora Online / LibreOffice service.
     */
    public function officeToPdf(string $localPath, string $outputPath): array
    {
        $this->convertViaCollabora($localPath, 'pdf', $outputPath);

        $pageCount = 1;
        try {
            $fpdi = new Fpdi;
            $pageCount = $fpdi->setSourceFile($outputPath);
        } catch (\Throwable) {
            $pageCount = 1;
        }

        return [
            'page_count' => $pageCount,
            'size_bytes' => (int) filesize($outputPath),
        ];
    }

    /**
     * Merge 2 or more PDFs in order.
     */
    public function merge(array $localPaths, string $outputPath): array
    {
        if (count($localPaths) < 2) {
            throw new RuntimeException('Select at least 2 PDF files to merge.');
        }

        $pdf = new Fpdi;
        $pdf->SetCompression(true);
        $totalPages = 0;
        $normalizedTemps = [];

        try {
            foreach ($localPaths as $path) {
                $pageCount = $this->openPdfWithFpdi($pdf, $path, $normalizedTemps);
                for ($pageNo = 1; $pageNo <= $pageCount; $pageNo++) {
                    $tplId = $pdf->importPage($pageNo);
                    $size = $pdf->getTemplateSize($tplId);
                    $orientation = $size['width'] > $size['height'] ? 'L' : 'P';
                    $pdf->AddPage($orientation, [$size['width'], $size['height']]);
                    $pdf->useTemplate($tplId, 0, 0, $size['width'], $size['height']);
                    $totalPages++;
                }
            }

            $pdf->Output('F', $outputPath);
        } finally {
            foreach ($normalizedTemps as $tmp) {
                if (file_exists($tmp)) {
                    @unlink($tmp);
                }
            }
        }

        return ['page_count' => $totalPages, 'size_bytes' => (int) filesize($outputPath)];
    }

    /**
     * Extract a page range (e.g., "1-3, 5") from a PDF.
     */
    public function split(string $localPath, string $pageRange, string $outputPath): array
    {
        $pdf = new Fpdi;
        $pdf->SetCompression(true);
        $normalizedTemps = [];

        try {
            $pageCount = $this->openPdfWithFpdi($pdf, $localPath, $normalizedTemps);

            $pages = $this->parsePageRange($pageRange, $pageCount);
            if (empty($pages)) {
                throw new RuntimeException("No valid pages found in range \"{$pageRange}\" (document has {$pageCount} page(s)).");
            }

            foreach ($pages as $pageNo) {
                $tplId = $pdf->importPage($pageNo);
                $size = $pdf->getTemplateSize($tplId);
                $orientation = $size['width'] > $size['height'] ? 'L' : 'P';
                $pdf->AddPage($orientation, [$size['width'], $size['height']]);
                $pdf->useTemplate($tplId, 0, 0, $size['width'], $size['height']);
            }

            $pdf->Output('F', $outputPath);
        } finally {
            foreach ($normalizedTemps as $tmp) {
                if (file_exists($tmp)) {
                    @unlink($tmp);
                }
            }
        }

        return ['page_count' => count($pages), 'size_bytes' => (int) filesize($outputPath)];
    }

    /**
     * Rotate every page of a PDF by 90, 180, or 270 degrees.
     */
    public function rotate(string $localPath, int $degrees, string $outputPath): array
    {
        if (! in_array($degrees, [90, 180, 270], true)) {
            throw new RuntimeException('Rotation angle must be 90, 180, or 270 degrees.');
        }

        $pdf = new Fpdi;
        $pdf->SetCompression(true);
        $normalizedTemps = [];

        try {
            $pageCount = $this->openPdfWithFpdi($pdf, $localPath, $normalizedTemps);

            for ($pageNo = 1; $pageNo <= $pageCount; $pageNo++) {
                $tplId = $pdf->importPage($pageNo);
                $size = $pdf->getTemplateSize($tplId);
                $orientation = $size['width'] > $size['height'] ? 'L' : 'P';
                $pdf->AddPage($orientation, [$size['width'], $size['height']], $degrees);
                $pdf->useTemplate($tplId, 0, 0, $size['width'], $size['height']);
            }

            $pdf->Output('F', $outputPath);
        } finally {
            foreach ($normalizedTemps as $tmp) {
                if (file_exists($tmp)) {
                    @unlink($tmp);
                }
            }
        }

        return ['page_count' => $pageCount, 'size_bytes' => (int) filesize($outputPath)];
    }

    /**
     * Stamp a text watermark onto every page of a PDF.
     */
    public function watermark(string $localPath, string $text, string $position, string $outputPath): array
    {
        $cleanText = trim($text);
        if ($cleanText === '') {
            throw new RuntimeException('Watermark text cannot be empty.');
        }

        $pdf = new Fpdi;
        $pdf->SetCompression(true);
        $pdf->SetAutoPageBreak(false);
        $normalizedTemps = [];

        try {
            $pageCount = $this->openPdfWithFpdi($pdf, $localPath, $normalizedTemps);

            for ($pageNo = 1; $pageNo <= $pageCount; $pageNo++) {
                $tplId = $pdf->importPage($pageNo);
                $size = $pdf->getTemplateSize($tplId);
                $orientation = $size['width'] > $size['height'] ? 'L' : 'P';
                $pdf->AddPage($orientation, [$size['width'], $size['height']]);
                $pdf->useTemplate($tplId, 0, 0, $size['width'], $size['height']);

                $pdf->SetTextColor(180, 180, 190);

                $label = $this->toLatin1($position === 'center' ? mb_strtoupper($cleanText) : $cleanText);
                $fontSize = $position === 'center' ? 32 : 11;
                $pdf->SetFont('Helvetica', 'B', $fontSize);
                $width = max(1, $size['width'] - 22);
                $pdf->SetFontSize($fontSize * min(1, $width / max(1, $pdf->GetStringWidth($label))));
                $y = match ($position) {
                    'header' => 8,
                    'footer' => $size['height'] - 16,
                    default => $size['height'] / 2 - 4,
                };
                $pdf->SetXY(10, $y);
                $pdf->Cell($size['width'] - 20, 8, $label, 0, 0, 'C');
            }

            $pdf->Output('F', $outputPath);
        } finally {
            foreach ($normalizedTemps as $tmp) {
                if (file_exists($tmp)) {
                    @unlink($tmp);
                }
            }
        }

        return ['page_count' => $pageCount, 'size_bytes' => (int) filesize($outputPath)];
    }

    /**
     * Add clean "Page X of N" numbering to every page.
     */
    public function pageNumbers(string $localPath, string $outputPath): array
    {
        $pdf = new Fpdi;
        $pdf->SetCompression(true);
        $pdf->SetAutoPageBreak(false);
        $normalizedTemps = [];

        try {
            $pageCount = $this->openPdfWithFpdi($pdf, $localPath, $normalizedTemps);

            for ($pageNo = 1; $pageNo <= $pageCount; $pageNo++) {
                $tplId = $pdf->importPage($pageNo);
                $size = $pdf->getTemplateSize($tplId);
                $orientation = $size['width'] > $size['height'] ? 'L' : 'P';
                $pdf->AddPage($orientation, [$size['width'], $size['height']]);
                $pdf->useTemplate($tplId, 0, 0, $size['width'], $size['height']);

                $pdf->SetFont('Helvetica', '', 9);
                $pdf->SetTextColor(100, 116, 139);
                $pdf->SetXY(10, $size['height'] - 12);
                $pdf->Cell($size['width'] - 20, 8, "Page {$pageNo} of {$pageCount}", 0, 0, 'C');
            }

            $pdf->Output('F', $outputPath);
        } finally {
            foreach ($normalizedTemps as $tmp) {
                if (file_exists($tmp)) {
                    @unlink($tmp);
                }
            }
        }

        return ['page_count' => $pageCount, 'size_bytes' => (int) filesize($outputPath)];
    }

    /**
     * Convert one or more JPG/PNG images into a multi-page PDF.
     */
    public function imagesToPdf(array $imagePaths, string $outputPath): array
    {
        if (empty($imagePaths)) {
            throw new RuntimeException('Provide at least one image (JPG or PNG) to convert.');
        }

        $pdf = new Fpdi;
        $pdf->SetCompression(true);
        $pages = 0;
        $convertedTempImages = [];

        try {
            foreach ($imagePaths as $imgPath) {
                $info = @getimagesize($imgPath);
                if (! $info) {
                    throw new RuntimeException('One of the provided files is not a valid JPG, PNG, or WEBP image.');
                }
                [$pxW, $pxH] = $info;
                $orientation = $pxW > $pxH ? 'L' : 'P';
                $pdf->AddPage($orientation, 'A4');

                $pageW = $pdf->GetPageWidth() - 20;
                $pageH = $pdf->GetPageHeight() - 20;
                $ratio = min($pageW / $pxW, $pageH / $pxH);
                $renderW = $pxW * $ratio;
                $renderH = $pxH * $ratio;
                $x = ($pdf->GetPageWidth() - $renderW) / 2;
                $y = ($pdf->GetPageHeight() - $renderH) / 2;

                $renderPath = $imgPath;
                if ($info[2] === IMAGETYPE_PNG) {
                    $type = 'PNG';
                } elseif ($info[2] === IMAGETYPE_JPEG) {
                    $type = 'JPG';
                } elseif ($info[2] === IMAGETYPE_WEBP && function_exists('imagecreatefromwebp')) {
                    $gd = @imagecreatefromwebp($imgPath);
                    if (! $gd) {
                        throw new RuntimeException('Unable to decode WEBP image.');
                    }
                    $pngTmp = $this->tempDirectory().DIRECTORY_SEPARATOR.'webp_'.Str::uuid().'.png';
                    imagepng($gd, $pngTmp);
                    imagedestroy($gd);
                    $convertedTempImages[] = $pngTmp;
                    $renderPath = $pngTmp;
                    $type = 'PNG';
                } else {
                    throw new RuntimeException('Only JPG, PNG, and WEBP images are supported for PDF conversion.');
                }

                $pdf->Image($renderPath, $x, $y, $renderW, $renderH, $type);
                $pages++;
            }

            $pdf->Output('F', $outputPath);
        } finally {
            foreach ($convertedTempImages as $tmp) {
                if (file_exists($tmp)) {
                    @unlink($tmp);
                }
            }
        }

        return ['page_count' => $pages, 'size_bytes' => (int) filesize($outputPath)];
    }

    /**
     * Optimize & compress PDF streams via FPDI re-serialization with flate compression.
     */
    public function compress(string $localPath, string $outputPath): array
    {
        $originalSize = (int) filesize($localPath);

        $pdf = new Fpdi;
        $pdf->SetCompression(true);
        $normalizedTemps = [];

        try {
            $pageCount = $this->openPdfWithFpdi($pdf, $localPath, $normalizedTemps);

            for ($pageNo = 1; $pageNo <= $pageCount; $pageNo++) {
                $tplId = $pdf->importPage($pageNo);
                $size = $pdf->getTemplateSize($tplId);
                $orientation = $size['width'] > $size['height'] ? 'L' : 'P';
                $pdf->AddPage($orientation, [$size['width'], $size['height']]);
                $pdf->useTemplate($tplId, 0, 0, $size['width'], $size['height']);
            }

            $pdf->Output('F', $outputPath);
        } finally {
            foreach ($normalizedTemps as $tmp) {
                if (file_exists($tmp)) {
                    @unlink($tmp);
                }
            }
        }
        $newSize = (int) filesize($outputPath);
        if ($newSize >= $originalSize) {
            if (! copy($localPath, $outputPath)) {
                throw new RuntimeException('Could not preserve the original PDF.');
            }
            $newSize = $originalSize;
        }

        return [
            'page_count' => $pageCount,
            'original_size_bytes' => $originalSize,
            'size_bytes' => $newSize,
        ];
    }

    /**
     * Convert a PDF into an editable Microsoft Word (.docx) document while preserving
     * original page dimensions, visual design/graphics, embedded images, and positioned typography.
     *
     * @param  array<string, mixed>|null  $layoutPayload
     * @return array<string, mixed>
     */
    public function pdfToWord(
        string $pdfPath,
        string $outputDocxPath,
        ?array $layoutPayload = null,
        string $mode = 'exact_layout'
    ): array {
        $tmpDir = $this->tempDirectory();
        PhpWordSettings::setTempDir($tmpDir);
        PhpWordSettings::setOutputEscapingEnabled(true);

        $phpWord = new PhpWord;
        $phpWord->setDefaultFontName('Calibri');
        $phpWord->setDefaultFontSize(11);

        $parser = null;
        $parsedPdf = null;
        try {
            $parser = new PdfParser;
            $parsedPdf = $parser->parseFile($pdfPath);
            $details = $parsedPdf->getDetails();
        } catch (\Throwable) {
            $details = [];
        }

        $properties = $phpWord->getDocInfo();
        $properties->setCreator('BoxDocuments PDF Tools');
        if (! empty($details['Title']) && is_string($details['Title'])) {
            $properties->setTitle($this->sanitizeXmlText($details['Title']));
        }

        $pageSizesPt = $this->measurePdfPageDimensionsPt($pdfPath);
        $tempImageFiles = [];
        $paragraphCount = 0;
        $imageCount = 0;

        try {
            $sourcePageCount = max(count($pageSizesPt), count($parsedPdf?->getPages() ?? []));
            if (! empty($layoutPayload['pages']) && is_array($layoutPayload['pages'])
                && (! $sourcePageCount || count($layoutPayload['pages']) === $sourcePageCount)) {
                $pageCount = count($layoutPayload['pages']);

                foreach ($layoutPayload['pages'] as $idx => $clientPage) {
                    if (! is_array($clientPage)) {
                        continue;
                    }

                    $fallbackSize = $pageSizesPt[$idx + 1] ?? ['width' => 595.28, 'height' => 841.89];
                    $widthPt = $this->clampFloat((float) ($clientPage['widthPt'] ?? $fallbackSize['width']), 144.0, 3600.0);
                    $heightPt = $this->clampFloat((float) ($clientPage['heightPt'] ?? $fallbackSize['height']), 144.0, 3600.0);

                    if ($mode === 'flowing') {
                        $section = $this->createFlowingSection($phpWord, $widthPt, $heightPt);

                        if (! empty($clientPage['images']) && is_array($clientPage['images'])) {
                            foreach ($clientPage['images'] as $imgItem) {
                                $decodedPath = $this->decodeDataUriImage((string) ($imgItem['dataUrl'] ?? ''));
                                if ($decodedPath !== null) {
                                    $tempImageFiles[] = $decodedPath;
                                    $imgW = $this->clampFloat((float) ($imgItem['widthPt'] ?? 240.0), 24.0, max(72.0, $widthPt - 96.0));
                                    $imgH = $this->clampFloat((float) ($imgItem['heightPt'] ?? 160.0), 24.0, max(72.0, $heightPt - 96.0));
                                    $section->addImage($decodedPath, [
                                        'width' => $imgW,
                                        'height' => $imgH,
                                    ]);
                                    $imageCount++;
                                }
                            }
                        } elseif (! empty($clientPage['backgroundImage']) && empty($clientPage['blocks'])) {
                            $bgPath = $this->decodeDataUriImage((string) $clientPage['backgroundImage']);
                            if ($bgPath !== null) {
                                $tempImageFiles[] = $bgPath;
                                $maxW = max(72.0, $widthPt - 96.0);
                                $scale = min(1.0, $maxW / max(1.0, $widthPt));
                                $section->addImage($bgPath, [
                                    'width' => round($widthPt * $scale, 2),
                                    'height' => round($heightPt * $scale, 2),
                                ]);
                                $imageCount++;
                            }
                        }

                        $blocks = is_array($clientPage['blocks'] ?? null) ? $clientPage['blocks'] : [];
                        $paragraphCount += $this->writeFlowingPage($section, $blocks);
                    } else {
                        $section = $this->createExactLayoutSection($phpWord, $widthPt, $heightPt);

                        // 1. Visual design & background graphics/images layer (anchored behind editable text)
                        if (! empty($clientPage['backgroundImage']) && is_string($clientPage['backgroundImage'])) {
                            $bgPath = $this->decodeDataUriImage($clientPage['backgroundImage']);
                            if ($bgPath !== null) {
                                $tempImageFiles[] = $bgPath;
                                $section->addImage($bgPath, [
                                    'width' => round($widthPt, 2),
                                    'height' => round($heightPt, 2),
                                    'positioning' => 'absolute',
                                    'posHorizontal' => 'absolute',
                                    'posVertical' => 'absolute',
                                    'posHorizontalRel' => 'page',
                                    'posVerticalRel' => 'page',
                                    'marginLeft' => 0,
                                    'marginTop' => 0,
                                    'wrappingStyle' => 'behind',
                                ]);
                                $imageCount++;
                            }
                        } elseif (! empty($clientPage['images']) && is_array($clientPage['images'])) {
                            foreach ($clientPage['images'] as $imgItem) {
                                $decodedPath = $this->decodeDataUriImage((string) ($imgItem['dataUrl'] ?? ''));
                                if ($decodedPath === null) {
                                    continue;
                                }
                                $tempImageFiles[] = $decodedPath;
                                $this->addPositionedPageImage(
                                    $section,
                                    $decodedPath,
                                    (float) ($imgItem['xPt'] ?? 0.0),
                                    (float) ($imgItem['yPt'] ?? 0.0),
                                    (float) ($imgItem['widthPt'] ?? 160.0),
                                    (float) ($imgItem['heightPt'] ?? 120.0),
                                    $widthPt,
                                    $heightPt
                                );
                                $imageCount++;
                            }
                        }

                        // 2. Positioned editable text boxes matching exact PDF coordinates, fonts & colors
                        $blocks = is_array($clientPage['blocks'] ?? null) ? $clientPage['blocks'] : [];
                        foreach ($blocks as $block) {
                            if (! is_array($block)) {
                                continue;
                            }
                            $written = $this->writePositionedTextBox($section, $block, $widthPt, $heightPt);
                            $paragraphCount += $written;
                        }
                    }
                }
            } else {
                // Pure server-side PHP conversion: exact FPDI page dimensions + embedded XObject images + positioned text
                $pages = $parsedPdf ? $parsedPdf->getPages() : [];
                $pageCount = max(count($pages), count($pageSizesPt), 1);
                $docExtractedImages = $parsedPdf
                    ? $this->extractAllPdfImageObjects($parsedPdf)
                    : [];
                foreach ($docExtractedImages as $imgMeta) {
                    $tempImageFiles[] = $imgMeta['path'];
                }

                for ($pageIndex = 0; $pageIndex < $pageCount; $pageIndex++) {
                    $pageNo = $pageIndex + 1;
                    $dims = $pageSizesPt[$pageNo] ?? ['width' => 595.28, 'height' => 841.89];
                    $widthPt = $dims['width'];
                    $heightPt = $dims['height'];
                    $parserPage = $pages[$pageIndex] ?? null;

                    $placedImages = $parserPage
                        ? $this->resolvePageImagePlacements($parserPage, $docExtractedImages, $widthPt, $heightPt)
                        : [];

                    $positionedBlocks = $parserPage
                        ? $this->extractServerPositionedBlocks($parserPage, $widthPt, $heightPt)
                        : [];

                    if (empty($positionedBlocks) && $parserPage) {
                        $fallbackRawText = $this->sanitizeXmlText($parserPage->getText());
                        $fallbackLines = array_values(array_filter(
                            array_map('trim', preg_split('/\r\n|\r|\n/', $fallbackRawText) ?: []),
                            fn (string $l) => $l !== ''
                        ));
                        if (! empty($fallbackLines)) {
                            $cursorY = 36.0;
                            foreach ($fallbackLines as $fbLine) {
                                $positionedBlocks[] = [
                                    'xPt' => 36.0,
                                    'yPt' => min($heightPt - 24.0, $cursorY),
                                    'widthPt' => max(120.0, $widthPt - 72.0),
                                    'heightPt' => 18.0,
                                    'fontSizePt' => 11.0,
                                    'fontFamily' => 'Calibri',
                                    'bold' => false,
                                    'italic' => false,
                                    'color' => '111827',
                                    'lines' => [$fbLine],
                                ];
                                $cursorY += 18.0;
                            }
                        }
                    }

                    if ($mode !== 'flowing' && (! empty($positionedBlocks) || ! empty($placedImages))) {
                        $section = $this->createExactLayoutSection($phpWord, $widthPt, $heightPt);

                        foreach ($placedImages as $imgPlacement) {
                            $this->addPositionedPageImage(
                                $section,
                                $imgPlacement['path'],
                                $imgPlacement['xPt'],
                                $imgPlacement['yPt'],
                                $imgPlacement['widthPt'],
                                $imgPlacement['heightPt'],
                                $widthPt,
                                $heightPt
                            );
                            $imageCount++;
                        }

                        foreach ($positionedBlocks as $block) {
                            $paragraphCount += $this->writePositionedTextBox($section, $block, $widthPt, $heightPt);
                        }
                    } else {
                        $section = $this->createFlowingSection($phpWord, $widthPt, $heightPt);

                        foreach ($placedImages as $imgPlacement) {
                            $maxW = max(72.0, $widthPt - 96.0);
                            $scale = min(1.0, $maxW / max(1.0, $imgPlacement['widthPt']));
                            $section->addImage($imgPlacement['path'], [
                                'width' => round($imgPlacement['widthPt'] * $scale, 2),
                                'height' => round($imgPlacement['heightPt'] * $scale, 2),
                            ]);
                            $imageCount++;
                        }

                        if (! empty($positionedBlocks)) {
                            $paragraphCount += $this->writeFlowingPage($section, $positionedBlocks);

                            continue;
                        }

                        $rawText = $parserPage ? $this->sanitizeXmlText($parserPage->getText()) : '';
                        $lines = preg_split('/\r\n|\r|\n/', $rawText) ?: [];

                        foreach ($lines as $line) {
                            $trimmed = trim($line);
                            if ($trimmed === '') {
                                continue;
                            }
                            $section->addText($trimmed);
                            $paragraphCount++;
                        }
                    }
                }
            }

            if ($paragraphCount === 0 && $imageCount === 0) {
                $fallbackSection = count($phpWord->getSections()) > 0
                    ? $phpWord->getSections()[0]
                    : $phpWord->addSection();
                $fallbackSection->addText('(No selectable text or embedded images were found in this PDF.)');
            }

            $writer = IOFactory::createWriter($phpWord, 'Word2007');
            $writer->save($outputDocxPath);
            $this->polishTextBoxesForViewers($outputDocxPath);
        } finally {
            foreach (array_unique($tempImageFiles) as $tmpImg) {
                if (is_string($tmpImg) && file_exists($tmpImg)) {
                    @unlink($tmpImg);
                }
            }
        }

        return [
            'page_count' => $pageCount ?? 1,
            'paragraph_count' => $paragraphCount,
            'image_count' => $imageCount,
            'mode' => $mode,
            'size_bytes' => (int) filesize($outputDocxPath),
        ];
    }

    /**
     * Measure exact PDF page dimensions in points (1 mm = 2.83464567 pt) via FPDI.
     *
     * @return array<int, array{width: float, height: float}>
     */
    private function measurePdfPageDimensionsPt(string $pdfPath): array
    {
        $dimensions = [];
        try {
            $fpdi = new Fpdi;
            $count = $fpdi->setSourceFile($pdfPath);
            for ($pageNo = 1; $pageNo <= $count; $pageNo++) {
                $tplId = $fpdi->importPage($pageNo);
                $size = $fpdi->getTemplateSize($tplId);
                $wPt = round(((float) $size['width']) * 2.83464567, 2);
                $hPt = round(((float) $size['height']) * 2.83464567, 2);
                $dimensions[$pageNo] = [
                    'width' => $this->clampFloat($wPt, 144.0, 3600.0),
                    'height' => $this->clampFloat($hPt, 144.0, 3600.0),
                ];
            }
        } catch (\Throwable) {
            // Fall back to standard A4 dimensions if FPDI cannot parse compressed xref streams
        }

        return $dimensions;
    }

    private function createExactLayoutSection(PhpWord $phpWord, float $widthPt, float $heightPt): Section
    {
        return $phpWord->addSection([
            'orientation' => $widthPt > $heightPt ? 'landscape' : 'portrait',
            'pageSizeW' => (int) round($widthPt * 20),
            'pageSizeH' => (int) round($heightPt * 20),
            'marginTop' => 0,
            'marginBottom' => 0,
            'marginLeft' => 0,
            'marginRight' => 0,
            'headerHeight' => 0,
            'footerHeight' => 0,
        ]);
    }

    private function createFlowingSection(PhpWord $phpWord, float $widthPt, float $heightPt): Section
    {
        return $phpWord->addSection([
            'orientation' => $widthPt > $heightPt ? 'landscape' : 'portrait',
            'pageSizeW' => (int) round($widthPt * 20),
            'pageSizeH' => (int) round($heightPt * 20),
            'marginTop' => 720,
            'marginBottom' => 720,
            'marginLeft' => 960,
            'marginRight' => 960,
        ]);
    }

    private function addPositionedPageImage(
        Section $section,
        string $imagePath,
        float $xPt,
        float $yPt,
        float $wPt,
        float $hPt,
        float $pageWidthPt,
        float $pageHeightPt
    ): void {
        $safeX = $this->clampFloat($xPt, 0.0, max(0.0, $pageWidthPt - 12.0));
        $safeY = $this->clampFloat($yPt, 0.0, max(0.0, $pageHeightPt - 12.0));
        $safeW = $this->clampFloat($wPt, 12.0, max(12.0, $pageWidthPt - $safeX));
        $safeH = $this->clampFloat($hPt, 12.0, max(12.0, $pageHeightPt - $safeY));

        $section->addImage($imagePath, [
            'width' => round($safeW, 2),
            'height' => round($safeH, 2),
            'positioning' => 'absolute',
            'posHorizontal' => 'absolute',
            'posVertical' => 'absolute',
            'posHorizontalRel' => 'page',
            'posVerticalRel' => 'page',
            'marginLeft' => round($safeX, 2),
            'marginTop' => round($safeY, 2),
            'wrappingStyle' => 'behind',
        ]);
    }

    /**
     * Render a positioned, borderless, transparent editable Word TextBox at exact PDF coordinates.
     *
     * @param  array<string, mixed>  $block
     */
    private function writePositionedTextBox(
        Section $section,
        array $block,
        float $pageWidthPt,
        float $pageHeightPt
    ): int {
        $rawLines = [];
        if (! empty($block['lines']) && is_array($block['lines'])) {
            foreach ($block['lines'] as $l) {
                if (is_string($l)) {
                    $clean = trim($this->sanitizeXmlText($l));
                    if ($clean !== '') {
                        $rawLines[] = $clean;
                    }
                }
            }
        } elseif (! empty($block['text']) && is_string($block['text'])) {
            foreach (preg_split('/\r\n|\r|\n/', $this->sanitizeXmlText($block['text'])) ?: [] as $l) {
                $clean = trim($l);
                if ($clean !== '') {
                    $rawLines[] = $clean;
                }
            }
        }

        if (empty($rawLines)) {
            return 0;
        }

        $fontSizePt = $this->clampFloat((float) ($block['fontSizePt'] ?? 11.0), 5.5, 96.0);
        $xPt = $this->clampFloat((float) ($block['xPt'] ?? 36.0), 0.0, max(0.0, $pageWidthPt - 24.0));
        $yPt = $this->clampFloat((float) ($block['yPt'] ?? 36.0), 0.0, max(0.0, $pageHeightPt - 14.0));

        // Add slight horizontal breathing room (+10pt) so Word font metrics never wrap single lines prematurely
        $requestedW = (float) ($block['widthPt'] ?? 200.0) + 10.0;
        $maxAvailW = max(24.0, $pageWidthPt - $xPt);
        $boxWidthPt = $this->clampFloat($requestedW, 24.0, $maxAvailW);

        $minHeight = max($fontSizePt * 1.35 * count($rawLines), (float) ($block['heightPt'] ?? ($fontSizePt * 1.4)) + 4.0);
        $boxHeightPt = $this->clampFloat($minHeight, 12.0, max(14.0, $pageHeightPt - $yPt));

        $fontName = $this->normalizeWordFontName((string) ($block['fontFamily'] ?? 'Calibri'));
        $hexColor = $this->normalizeHexColor((string) ($block['color'] ?? '111827'));
        $bold = ! empty($block['bold']);
        $italic = ! empty($block['italic']);
        $rawAlign = (string) ($block['align'] ?? 'left');
        $align = in_array($rawAlign, ['left', 'center', 'right', 'both'], true)
            ? $rawAlign
            : 'left';

        $textBox = $section->addTextBox([
            'width' => round($boxWidthPt, 2),
            'height' => round($boxHeightPt, 2),
            'positioning' => 'absolute',
            'posHorizontal' => 'absolute',
            'posVertical' => 'absolute',
            'posHorizontalRel' => 'page',
            'posVerticalRel' => 'page',
            'marginLeft' => round($xPt, 2),
            'marginTop' => round($yPt, 2),
            'innerMargin' => 0,
            'borderSize' => 0,
            'wrappingStyle' => 'infront',
        ]);

        $fontStyle = [
            'name' => $fontName,
            'size' => round($fontSizePt, 1),
            'bold' => $bold,
            'italic' => $italic,
            'color' => $hexColor,
        ];

        $lineHeightPt = isset($block['lineHeightPt']) && (float) $block['lineHeightPt'] > 0
            ? $this->clampFloat((float) $block['lineHeightPt'], $fontSizePt * 1.0, $fontSizePt * 2.4)
            : round($fontSizePt * 1.22, 1);

        $paragraphStyle = [
            'alignment' => $align,
            'spaceBefore' => 0,
            'spaceAfter' => 0,
            'lineHeight' => round($lineHeightPt / max(1.0, $fontSizePt), 2),
        ];

        // Join soft-wrapped paragraph lines with spaces if marked as paragraph, otherwise preserve distinct lines
        if (! empty($block['joinAsParagraph']) && count($rawLines) > 1) {
            $textBox->addText(implode(' ', $rawLines), $fontStyle, $paragraphStyle);

            return 1;
        }

        foreach ($rawLines as $lineText) {
            $textBox->addText($lineText, $fontStyle, $paragraphStyle);
        }

        return count($rawLines);
    }

    /**
     * Rebuild reading-order paragraphs from positioned PDF text blocks for flowing mode.
     *
     * Blocks that share a baseline (a bold lead-in and the text after it) become runs of one line, and
     * consecutive lines merge into one paragraph while they wrap at the same left edge, sit close together,
     * keep the same size and the line before runs to the right margin.
     *
     * @param  array<int, mixed>  $blocks
     */
    private function writeFlowingPage(Section $section, array $blocks): int
    {
        $rows = $this->groupFlowingRows($this->flowingPieces($blocks));
        if ($rows === []) {
            return 0;
        }

        $textRight = max(array_column($rows, 'right'));
        $paragraphs = [];

        foreach ($rows as $row) {
            $current = count($paragraphs) - 1;
            if ($current >= 0 && $this->continuesParagraph($paragraphs[$current], $row, $textRight)) {
                $paragraphs[$current][] = $row;
            } else {
                $paragraphs[] = [$row];
            }
        }

        foreach ($paragraphs as $paragraphRows) {
            $this->writeFlowingParagraph($section, $paragraphRows);
        }

        return count($paragraphs);
    }

    /**
     * @param  array<int, mixed>  $blocks
     * @return array<int, array{text: string, x: float, y: float, right: float, bottom: float, size: float, font: string, bold: bool, italic: bool, color: string, centered: bool}>
     */
    private function flowingPieces(array $blocks): array
    {
        $pieces = [];

        foreach ($blocks as $block) {
            if (! is_array($block)) {
                continue;
            }

            $lines = is_array($block['lines'] ?? null) ? $block['lines'] : [(string) ($block['text'] ?? '')];
            $text = trim((string) preg_replace('/\s+/u', ' ', implode(' ', array_map(
                fn ($line) => is_string($line) ? $this->sanitizeXmlText($line) : '',
                $lines
            ))));
            if ($text === '') {
                continue;
            }

            $size = $this->clampFloat((float) ($block['fontSizePt'] ?? 11.0), 6.0, 72.0);
            $x = (float) ($block['xPt'] ?? 0.0);
            $y = (float) ($block['yPt'] ?? 0.0);

            $pieces[] = [
                'text' => $text,
                'x' => $x,
                'y' => $y,
                'right' => $x + max(1.0, (float) ($block['widthPt'] ?? 0.0)),
                'bottom' => $y + max($size, (float) ($block['heightPt'] ?? $size * 1.2)),
                'size' => $size,
                'font' => $this->normalizeWordFontName((string) ($block['fontFamily'] ?? 'Calibri')),
                'bold' => ! empty($block['bold']),
                'italic' => ! empty($block['italic']),
                'color' => $this->normalizeHexColor((string) ($block['color'] ?? '111827')),
                'centered' => ($block['align'] ?? 'left') === 'center',
            ];
        }

        usort($pieces, fn (array $a, array $b) => [$a['y'], $a['x']] <=> [$b['y'], $b['x']]);

        return $pieces;
    }

    /**
     * Group pieces that share a baseline into visual rows, each sorted left to right.
     *
     * @param  array<int, array<string, mixed>>  $pieces
     * @return array<int, array{pieces: array<int, array<string, mixed>>, left: float, right: float, top: float, bottom: float, size: float, centered: bool}>
     */
    private function groupFlowingRows(array $pieces): array
    {
        $rows = [];

        foreach ($pieces as $piece) {
            $last = count($rows) - 1;
            $tolerance = max(3.0, min($piece['size'], $rows[$last]['size'] ?? $piece['size']) * 0.4);

            if ($last >= 0 && abs($piece['y'] - $rows[$last]['top']) <= $tolerance) {
                $rows[$last]['pieces'][] = $piece;
                $rows[$last]['left'] = min($rows[$last]['left'], $piece['x']);
                $rows[$last]['right'] = max($rows[$last]['right'], $piece['right']);
                $rows[$last]['bottom'] = max($rows[$last]['bottom'], $piece['bottom']);
                $rows[$last]['size'] = max($rows[$last]['size'], $piece['size']);
                $rows[$last]['centered'] = $rows[$last]['centered'] && $piece['centered'];

                continue;
            }

            $rows[] = [
                'pieces' => [$piece],
                'left' => $piece['x'],
                'right' => $piece['right'],
                'top' => $piece['y'],
                'bottom' => $piece['bottom'],
                'size' => $piece['size'],
                'centered' => $piece['centered'],
            ];
        }

        foreach ($rows as &$row) {
            usort($row['pieces'], fn (array $a, array $b) => $a['x'] <=> $b['x']);
        }

        return $rows;
    }

    /**
     * @param  array<int, array<string, mixed>>  $paragraphRows
     * @param  array<string, mixed>  $row
     */
    private function continuesParagraph(array $paragraphRows, array $row, float $textRight): bool
    {
        $previous = $paragraphRows[count($paragraphRows) - 1];
        $firstPiece = $row['pieces'][0];
        $previousPiece = $previous['pieces'][count($previous['pieces']) - 1];
        $gap = $row['top'] - $previous['bottom'];

        $tightlySpaced = $gap >= -$previous['size'] * 0.5 && $gap <= max($previous['size'], $row['size']) * 0.75;
        $sameSize = abs($row['size'] - $previous['size']) <= 1.2;
        $sameEdge = abs($row['left'] - $paragraphRows[0]['left']) <= 6.0 || ($row['centered'] && $previous['centered']);
        $previousRanToMargin = $previous['right'] >= $textRight - max($row['size'] * 4.0, 36.0) || $previous['centered'];
        $startsList = (bool) preg_match('/^([•·▪◦\-–—*]|\d+[.)])\s/u', $firstPiece['text']);
        $startsBoldLeadIn = $firstPiece['bold'] && ! $previousPiece['bold'];

        return $tightlySpaced && $sameSize && $sameEdge && $previousRanToMargin && ! $startsList && ! $startsBoldLeadIn;
    }

    /**
     * @param  array<int, array<string, mixed>>  $rows
     */
    private function writeFlowingParagraph(Section $section, array $rows): void
    {
        $size = max(array_column($rows, 'size'));
        $centered = array_reduce($rows, fn (bool $carry, array $row) => $carry && $row['centered'], true);

        $textRun = $section->addTextRun([
            'alignment' => $centered ? 'center' : 'left',
            'spaceBefore' => $size >= 15 ? 160 : 0,
            'spaceAfter' => $size >= 15 ? 120 : 140,
        ]);

        $previousText = null;
        foreach ($rows as $row) {
            foreach ($row['pieces'] as $piece) {
                $text = $piece['text'];
                if ($previousText !== null && ! str_ends_with($previousText, '-') && ! str_ends_with($previousText, '/')) {
                    $text = ' '.$text;
                }

                $textRun->addText($text, [
                    'name' => $piece['font'],
                    'size' => round($piece['size'], 1),
                    'bold' => $piece['bold'],
                    'italic' => $piece['italic'],
                    'color' => $piece['color'],
                ]);
                $previousText = $piece['text'];
            }
        }
    }

    /**
     * PhpWord always writes a <v:stroke> on text boxes, which LibreOffice/Collabora draws as a visible outline, and
     * fixed-height boxes clip text when the viewer's font metrics run slightly taller. Remove the stroke and let each
     * box grow to fit its text.
     */
    private function polishTextBoxesForViewers(string $docxPath): void
    {
        $zip = new \ZipArchive;
        if ($zip->open($docxPath) !== true) {
            return;
        }

        $xml = $zip->getFromName('word/document.xml');
        if (is_string($xml) && str_contains($xml, '<v:textbox')) {
            $xml = preg_replace('#<v:stroke\b[^>]*/>#', '', $xml) ?? $xml;
            $xml = preg_replace('#<v:textbox(?![^>]*\bstyle=)#', '<v:textbox style="mso-fit-shape-to-text:t"', $xml) ?? $xml;
            $zip->addFromString('word/document.xml', $xml);
        }

        $zip->close();
    }

    private function decodeDataUriImage(string $dataUri): ?string
    {
        if (! preg_match('/^data:image\/(png|jpeg|jpg);base64,(.+)$/is', trim($dataUri), $m)) {
            return null;
        }

        $ext = strtolower($m[1]) === 'png' ? 'png' : 'jpg';
        $bytes = base64_decode($m[2], true);
        if ($bytes === false || strlen($bytes) < 16) {
            return null;
        }

        $tmpFile = $this->tempDirectory().DIRECTORY_SEPARATOR.'docx_img_'.Str::uuid().'.'.$ext;
        file_put_contents($tmpFile, $bytes);

        if (! @getimagesize($tmpFile)) {
            @unlink($tmpFile);

            return null;
        }

        return $tmpFile;
    }

    /**
     * Extract embedded raster images (/Subtype /Image XObjects: JPEG/DCTDecode and PNG/FlateDecode)
     * directly from a parsed PDF in pure PHP using GD.
     *
     * @return array<string, array{path: string, pxWidth: int, pxHeight: int}>
     */
    private function extractAllPdfImageObjects(\Smalot\PdfParser\Document $pdf): array
    {
        $extracted = [];

        try {
            $xobjects = $pdf->getObjectsByType('XObject');
        } catch (\Throwable) {
            return [];
        }

        foreach ($xobjects as $objId => $xobj) {
            try {
                $header = $xobj->getHeader();
                $subtype = (string) ($header->get('Subtype')?->getContent() ?? '');
                if ($subtype !== 'Image') {
                    continue;
                }

                $width = (int) ($header->get('Width')?->getContent() ?? 0);
                $height = (int) ($header->get('Height')?->getContent() ?? 0);
                if ($width <= 0 || $height <= 0 || $width > 6000 || $height > 6000) {
                    continue;
                }

                $filterElem = $header->get('Filter')?->getContent();
                $filters = is_array($filterElem)
                    ? array_map(fn ($f) => (string) (is_object($f) && method_exists($f, 'getContent') ? $f->getContent() : $f), $filterElem)
                    : [(string) $filterElem];

                $rawBytes = (string) $xobj->getContent();
                if ($rawBytes === '') {
                    continue;
                }

                $savedPath = null;

                // Case 1: DCTDecode (JPEG)
                if (in_array('DCTDecode', $filters, true) || str_starts_with($rawBytes, "\xFF\xD8")) {
                    $jpegPos = strpos($rawBytes, "\xFF\xD8");
                    $jpegBytes = $jpegPos !== false ? substr($rawBytes, $jpegPos) : $rawBytes;
                    $candidate = $this->tempDirectory().DIRECTORY_SEPARATOR.'pdf_ximg_'.Str::uuid().'.jpg';
                    file_put_contents($candidate, $jpegBytes);
                    if (@getimagesize($candidate)) {
                        $savedPath = $candidate;
                    } else {
                        @unlink($candidate);
                    }
                } elseif (function_exists('imagecreatetruecolor')) {
                    // Case 2: FlateDecode raw or PNG-predicted pixel stream -> reconstruct PNG via GD
                    $savedPath = $this->reconstructPngFromPdfImageStream($xobj, $rawBytes, $width, $height);
                }

                if ($savedPath !== null) {
                    $extracted[(string) $objId] = [
                        'path' => $savedPath,
                        'pxWidth' => $width,
                        'pxHeight' => $height,
                    ];
                }
            } catch (\Throwable) {
                continue;
            }
        }

        return $extracted;
    }

    /**
     * Reconstruct a PNG file from a decompressed PDF /Image stream (DeviceRGB / DeviceGray + PNG row predictors + optional SMask).
     */
    private function reconstructPngFromPdfImageStream(
        PDFObject $xobj,
        string $streamBytes,
        int $width,
        int $height
    ): ?string {
        $header = $xobj->getHeader();
        $bpc = (int) ($header->get('BitsPerComponent')?->getContent() ?? 8);
        if ($bpc !== 8) {
            return null;
        }

        $csElem = $header->get('ColorSpace');
        $csName = is_object($csElem) ? (string) ($csElem->getContent() ?? '') : (string) $csElem;
        if (is_array($csElem?->getContent())) {
            $arr = $csElem->getContent();
            $first = $arr[0] ?? null;
            $csName = is_object($first) && method_exists($first, 'getContent') ? (string) $first->getContent() : '';
        }

        $channels = match ($csName) {
            'DeviceGray', 'CalGray' => 1,
            'DeviceCMYK' => 4,
            default => 3, // DeviceRGB / CalRGB / sRGB
        };

        $pixels = $this->decodePdfImageScanlines($streamBytes, $width, $height, $channels);
        if ($pixels === null) {
            $inflated = @zlib_decode($streamBytes);
            if (is_string($inflated) && $inflated !== '') {
                $pixels = $this->decodePdfImageScanlines($inflated, $width, $height, $channels);
            }
        }

        if ($pixels === null) {
            return null;
        }

        // Optional alpha mask (/SMask)
        $alphaBytes = null;
        try {
            $smask = $header->get('SMask');
            if ($smask instanceof ElementXRef) {
                $smaskObj = $smask->getObject();
            } elseif ($smask instanceof PDFObject) {
                $smaskObj = $smask;
            } else {
                $smaskObj = null;
            }

            if ($smaskObj instanceof PDFObject) {
                $smaskRaw = (string) $smaskObj->getContent();
                $alphaBytes = $this->decodePdfImageScanlines($smaskRaw, $width, $height, 1);
                if ($alphaBytes === null) {
                    $inflatedMask = @zlib_decode($smaskRaw);
                    if (is_string($inflatedMask)) {
                        $alphaBytes = $this->decodePdfImageScanlines($inflatedMask, $width, $height, 1);
                    }
                }
            }
        } catch (\Throwable) {
            $alphaBytes = null;
        }

        $im = @imagecreatetruecolor($width, $height);
        if (! $im) {
            return null;
        }

        if ($alphaBytes !== null) {
            imagealphablending($im, false);
            imagesavealpha($im, true);
        }

        $offset = 0;
        $alphaIdx = 0;
        $totalLen = strlen($pixels);

        for ($y = 0; $y < $height; $y++) {
            for ($x = 0; $x < $width; $x++) {
                if ($offset + $channels > $totalLen) {
                    break 2;
                }

                if ($channels === 1) {
                    $r = $g = $b = ord($pixels[$offset]);
                } elseif ($channels === 4) {
                    $c = ord($pixels[$offset]);
                    $m = ord($pixels[$offset + 1]);
                    $yk = ord($pixels[$offset + 2]);
                    $k = ord($pixels[$offset + 3]);
                    $r = (int) round((255 - $c) * (255 - $k) / 255);
                    $g = (int) round((255 - $m) * (255 - $k) / 255);
                    $b = (int) round((255 - $yk) * (255 - $k) / 255);
                } else {
                    $r = ord($pixels[$offset]);
                    $g = ord($pixels[$offset + 1]);
                    $b = ord($pixels[$offset + 2]);
                }
                $offset += $channels;

                if ($alphaBytes !== null && isset($alphaBytes[$alphaIdx])) {
                    // GD alpha is 0 (opaque) .. 127 (transparent)
                    $a255 = ord($alphaBytes[$alphaIdx]);
                    $gdAlpha = 127 - (int) round(($a255 / 255) * 127);
                    $color = imagecolorallocatealpha($im, $r, $g, $b, max(0, min(127, $gdAlpha)));
                    $alphaIdx++;
                } else {
                    $color = ($r << 16) | ($g << 8) | $b;
                }

                imagesetpixel($im, $x, $y, $color);
            }
        }

        $outPng = $this->tempDirectory().DIRECTORY_SEPARATOR.'pdf_ximg_'.Str::uuid().'.png';
        $ok = @imagepng($im, $outPng, 6);
        imagedestroy($im);

        if (! $ok || ! @getimagesize($outPng)) {
            @unlink($outPng);

            return null;
        }

        return $outPng;
    }

    /**
     * Unfilter raw or PNG-predicted (Predictor 10-15) scanlines into tightly packed channel bytes.
     */
    private function decodePdfImageScanlines(string $data, int $width, int $height, int $channels): ?string
    {
        $rowBytes = $width * $channels;
        $expectedRaw = $rowBytes * $height;
        $expectedPredicted = ($rowBytes + 1) * $height;
        $len = strlen($data);

        if ($len === $expectedRaw) {
            return $data;
        }

        if ($len < $expectedPredicted) {
            if ($len > $expectedRaw && $len < $expectedPredicted) {
                return substr($data, 0, $expectedRaw);
            }

            return null;
        }

        // Unfilter PNG row predictors (0=None, 1=Sub, 2=Up, 3=Average, 4=Paeth)
        $out = '';
        $prevRow = str_repeat("\x00", $rowBytes);
        $pos = 0;

        for ($y = 0; $y < $height; $y++) {
            $filter = ord($data[$pos]);
            $pos++;
            $curRow = substr($data, $pos, $rowBytes);
            $pos += $rowBytes;

            if ($filter === 1) {
                for ($i = $channels; $i < $rowBytes; $i++) {
                    $curRow[$i] = chr((ord($curRow[$i]) + ord($curRow[$i - $channels])) & 0xFF);
                }
            } elseif ($filter === 2) {
                for ($i = 0; $i < $rowBytes; $i++) {
                    $curRow[$i] = chr((ord($curRow[$i]) + ord($prevRow[$i])) & 0xFF);
                }
            } elseif ($filter === 3) {
                for ($i = 0; $i < $rowBytes; $i++) {
                    $left = $i >= $channels ? ord($curRow[$i - $channels]) : 0;
                    $up = ord($prevRow[$i]);
                    $curRow[$i] = chr((ord($curRow[$i]) + (($left + $up) >> 1)) & 0xFF);
                }
            } elseif ($filter === 4) {
                for ($i = 0; $i < $rowBytes; $i++) {
                    $a = $i >= $channels ? ord($curRow[$i - $channels]) : 0;
                    $b = ord($prevRow[$i]);
                    $c = $i >= $channels ? ord($prevRow[$i - $channels]) : 0;
                    $p = $a + $b - $c;
                    $pa = abs($p - $a);
                    $pb = abs($p - $b);
                    $pc = abs($p - $c);
                    $pr = ($pa <= $pb && $pa <= $pc) ? $a : (($pb <= $pc) ? $b : $c);
                    $curRow[$i] = chr((ord($curRow[$i]) + $pr) & 0xFF);
                }
            }

            $out .= $curRow;
            $prevRow = $curRow;
        }

        return $out;
    }

    /**
     * Resolve which extracted XObject images appear on a specific PDF page and their placement coordinates.
     *
     * @param  array<string, array{path: string, pxWidth: int, pxHeight: int}>  $docExtractedImages
     * @return array<int, array{path: string, xPt: float, yPt: float, widthPt: float, heightPt: float}>
     */
    private function resolvePageImagePlacements(
        Page $page,
        array $docExtractedImages,
        float $pageWidthPt,
        float $pageHeightPt
    ): array {
        if (empty($docExtractedImages)) {
            return [];
        }

        // Map page XObject resource names (e.g. "I1", "Im0") to their decoded image metadata
        $nameToImage = [];
        try {
            $pageXObjects = $page->getXObjects();
            foreach ($pageXObjects as $resName => $xobj) {
                foreach ($docExtractedImages as $imgMeta) {
                    // Match by object identity or resource header width/height
                    $w = (int) ($xobj->getHeader()->get('Width')?->getContent() ?? 0);
                    $h = (int) ($xobj->getHeader()->get('Height')?->getContent() ?? 0);
                    $subtype = (string) ($xobj->getHeader()->get('Subtype')?->getContent() ?? '');
                    if ($subtype === 'Image' && $w === $imgMeta['pxWidth'] && $h === $imgMeta['pxHeight']) {
                        $cleanKey = ltrim((string) $resName, '/');
                        $nameToImage[$cleanKey] = $imgMeta;
                        break;
                    }
                }
            }
        } catch (\Throwable) {
            return [];
        }

        if (empty($nameToImage)) {
            return [];
        }

        // Inspect raw content stream for `a b c d e f cm ... /Name Do` matrix placements
        $rawStream = '';
        try {
            $contents = $page->get('Contents');
            if ($contents instanceof PDFObject) {
                $rawStream = (string) $contents->getContent();
            } elseif ($contents instanceof ElementArray) {
                foreach ($contents->getContent() as $part) {
                    if (is_object($part) && method_exists($part, 'getContent')) {
                        $rawStream .= "\n".$part->getContent();
                    }
                }
            }
        } catch (\Throwable) {
            $rawStream = '';
        }

        $placements = [];
        if ($rawStream !== '' && preg_match_all(
            '/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+cm(?:[^Q]{0,120}?)\/([A-Za-z0-9_.-]+)\s+Do\b/s',
            $rawStream,
            $matches,
            PREG_SET_ORDER
        )) {
            foreach ($matches as $m) {
                $resKey = $m[7];
                $numOnly = preg_replace('/[^0-9._-]/', '', $resKey) ?: '';
                $imgMeta = $nameToImage[$resKey] ?? ($numOnly !== '' ? ($nameToImage[$numOnly] ?? null) : null);
                if (! $imgMeta) {
                    continue;
                }

                $wPt = abs((float) $m[1]) ?: hypot((float) $m[1], (float) $m[2]);
                $hPt = abs((float) $m[4]) ?: hypot((float) $m[3], (float) $m[4]);
                $xPt = (float) $m[5];
                $bottomYPt = (float) $m[6];
                $topYPt = $pageHeightPt - $bottomYPt - $hPt;

                if ($wPt > 4 && $hPt > 4) {
                    $placements[] = [
                        'path' => $imgMeta['path'],
                        'xPt' => max(0.0, $xPt),
                        'yPt' => max(0.0, $topYPt),
                        'widthPt' => min($pageWidthPt, $wPt),
                        'heightPt' => min($pageHeightPt, $hPt),
                    ];
                }
            }
        }

        if (empty($placements) && $rawStream !== '' && preg_match_all('/\/([A-Za-z0-9_.-]+)\s+Do\b/', $rawStream, $doMatches)) {
            $cursorY = 36.0;
            foreach (array_unique($doMatches[1]) as $resKey) {
                $numOnly = preg_replace('/[^0-9._-]/', '', $resKey) ?: '';
                $imgMeta = $nameToImage[$resKey] ?? ($numOnly !== '' ? ($nameToImage[$numOnly] ?? null) : null);
                if (! $imgMeta) {
                    continue;
                }
                $maxW = max(72.0, $pageWidthPt - 72.0);
                $natW = $imgMeta['pxWidth'] * 0.75;
                $natH = $imgMeta['pxHeight'] * 0.75;
                $scale = min(1.0, $maxW / max(1.0, $natW));
                $wPt = round($natW * $scale, 2);
                $hPt = round($natH * $scale, 2);
                $placements[] = [
                    'path' => $imgMeta['path'],
                    'xPt' => 36.0,
                    'yPt' => min($pageHeightPt - 36.0, $cursorY),
                    'widthPt' => $wPt,
                    'heightPt' => $hPt,
                ];
                $cursorY += $hPt + 16.0;
            }
        }

        return $placements;
    }

    /**
     * Extract positioned text lines with font family, weight, and size from Smalot PdfParser's getDataTm().
     *
     * @return array<int, array<string, mixed>>
     */
    private function extractServerPositionedBlocks(
        Page $page,
        float $pageWidthPt,
        float $pageHeightPt
    ): array {
        try {
            $dataTm = $page->getDataTm();
        } catch (\Throwable) {
            $dataTm = [];
        }

        if (empty($dataTm)) {
            return $this->extractBlocksFromRawContentStream($page, $pageWidthPt, $pageHeightPt);
        }

        $spans = [];
        foreach ($dataTm as $entry) {
            if (! is_array($entry) || count($entry) < 2) {
                continue;
            }
            $tm = $entry[0] ?? null;
            $rawStr = (string) ($entry[1] ?? '');
            $cleanStr = $this->sanitizeXmlText($rawStr);
            if (! is_array($tm) || count($tm) < 6 || trim($cleanStr) === '') {
                continue;
            }

            $scaleY = hypot((float) $tm[2], (float) $tm[3]) ?: hypot((float) $tm[0], (float) $tm[1]);
            $baseFontSize = isset($entry[3]) && (float) $entry[3] > 0 ? (float) $entry[3] : 1.0;
            $fontSizePt = $scaleY > 2.0 ? $scaleY : ($baseFontSize * max(1.0, $scaleY));
            if ($fontSizePt < 4.5 || $fontSizePt > 120.0) {
                $fontSizePt = 11.0;
            }

            $xPt = (float) $tm[4];
            $pdfYPt = (float) $tm[5];
            if ($xPt < -20 || $xPt > $pageWidthPt + 20 || $pdfYPt < -20 || $pdfYPt > $pageHeightPt + 20) {
                continue;
            }

            $topYPt = max(0.0, $pageHeightPt - $pdfYPt - ($fontSizePt * 0.88));
            $fontName = 'Calibri';
            $bold = false;
            $italic = false;

            if (isset($entry[2])) {
                try {
                    $fontObj = $page->getFont((string) $entry[2]);
                    if ($fontObj) {
                        $rawFont = strtolower((string) $fontObj->getName());
                        $bold = str_contains($rawFont, 'bold') || str_contains($rawFont, 'black') || str_contains($rawFont, 'heavy');
                        $italic = str_contains($rawFont, 'italic') || str_contains($rawFont, 'oblique');
                        if (str_contains($rawFont, 'times') || str_contains($rawFont, 'georgia') || (str_contains($rawFont, 'serif') && ! str_contains($rawFont, 'sans'))) {
                            $fontName = 'Times New Roman';
                        } elseif (str_contains($rawFont, 'courier') || str_contains($rawFont, 'mono')) {
                            $fontName = 'Courier New';
                        } elseif (str_contains($rawFont, 'arial') || str_contains($rawFont, 'helvetica')) {
                            $fontName = 'Arial';
                        }
                    }
                } catch (\Throwable) {
                    // Keep default Calibri
                }
            }

            $estWidth = max(24.0, mb_strlen($cleanStr) * $fontSizePt * 0.56);
            $spans[] = [
                'text' => $cleanStr,
                'xPt' => $xPt,
                'yPt' => $topYPt,
                'widthPt' => min($pageWidthPt - max(0.0, $xPt), $estWidth),
                'heightPt' => $fontSizePt * 1.3,
                'fontSizePt' => round($fontSizePt, 1),
                'fontFamily' => $fontName,
                'bold' => $bold,
                'italic' => $italic,
                'color' => '111827',
            ];
        }

        if (empty($spans)) {
            return [];
        }

        // Sort top-to-bottom, left-to-right and merge spans sitting on the same baseline
        usort($spans, fn (array $a, array $b) => abs($a['yPt'] - $b['yPt']) < 3.0
            ? ($a['xPt'] <=> $b['xPt'])
            : ($a['yPt'] <=> $b['yPt']));

        $lines = [];
        foreach ($spans as $sp) {
            $lastIdx = count($lines) - 1;
            if ($lastIdx >= 0) {
                $last = $lines[$lastIdx];
                $sameBaseline = abs($last['yPt'] - $sp['yPt']) <= max(3.5, $last['fontSizePt'] * 0.35);
                $sameStyle = $last['fontFamily'] === $sp['fontFamily']
                    && abs($last['fontSizePt'] - $sp['fontSizePt']) <= 1.2
                    && $last['bold'] === $sp['bold'];
                $gapX = $sp['xPt'] - ($last['xPt'] + $last['widthPt']);

                if ($sameBaseline && $sameStyle && $gapX >= -8.0 && $gapX <= 24.0) {
                    $needsSpace = ! str_ends_with($last['text'], ' ') && ! str_starts_with($sp['text'], ' ') && $gapX > 1.5;
                    $lines[$lastIdx]['text'] .= ($needsSpace ? ' ' : '').$sp['text'];
                    $rightEdge = max($last['xPt'] + $last['widthPt'], $sp['xPt'] + $sp['widthPt']);
                    $lines[$lastIdx]['widthPt'] = $rightEdge - $last['xPt'];

                    continue;
                }
            }

            $lines[] = $sp;
        }

        return array_map(fn (array $line) => [
            ...$line,
            'lines' => [$line['text']],
        ], $lines);
    }

    /**
     * Fallback parser for raw PDF `BT ... ET` blocks when Smalot's FPDF helper throws on mixed XObject dicts.
     *
     * @return array<int, array<string, mixed>>
     */
    private function extractBlocksFromRawContentStream(
        Page $page,
        float $pageWidthPt,
        float $pageHeightPt
    ): array {
        $rawStream = '';
        try {
            $contents = $page->get('Contents');
            if ($contents instanceof PDFObject) {
                $rawStream = (string) $contents->getContent();
            } elseif ($contents instanceof ElementArray) {
                foreach ($contents->getContent() as $part) {
                    if (is_object($part) && method_exists($part, 'getContent')) {
                        $rawStream .= "\n".$part->getContent();
                    }
                }
            }
        } catch (\Throwable) {
            return [];
        }

        if ($rawStream === '' || ! preg_match_all('/\bBT\b(.*?)\bET\b/s', $rawStream, $btMatches)) {
            return [];
        }

        $blocks = [];
        foreach ($btMatches[1] as $btBody) {
            $fontSizePt = 11.0;
            $bold = false;
            $fontName = 'Calibri';

            if (preg_match('/\/([A-Za-z0-9_.-]+)\s+(\d+(?:\.\d+)?)\s+Tf\b/', $btBody, $tfMatch)) {
                $fontSizePt = $this->clampFloat((float) $tfMatch[2], 5.5, 96.0);
                try {
                    $fontObj = $page->getFont($tfMatch[1]);
                    if ($fontObj) {
                        $fName = strtolower((string) $fontObj->getName());
                        $bold = str_contains($fName, 'bold') || str_contains($fName, 'black');
                        if (str_contains($fName, 'times') || str_contains($fName, 'serif')) {
                            $fontName = 'Times New Roman';
                        } elseif (str_contains($fName, 'courier') || str_contains($fName, 'mono')) {
                            $fontName = 'Courier New';
                        } elseif (str_contains($fName, 'helvetica') || str_contains($fName, 'arial')) {
                            $fontName = 'Arial';
                        }
                    }
                } catch (\Throwable) {
                    // Keep default
                }
            }

            $xPt = 36.0;
            $pdfYPt = $pageHeightPt - 48.0;
            if (preg_match('/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+T[dD]\b/', $btBody, $tdMatch)) {
                $xPt = (float) $tdMatch[1];
                $pdfYPt = (float) $tdMatch[2];
            } elseif (preg_match('/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+Tm\b/', $btBody, $tmMatch)) {
                $scaleY = hypot((float) $tmMatch[2], (float) $tmMatch[3]);
                if ($scaleY > 2.0 && $fontSizePt <= 1.5) {
                    $fontSizePt = $this->clampFloat($scaleY, 5.5, 96.0);
                }
                $xPt = (float) $tmMatch[5];
                $pdfYPt = (float) $tmMatch[6];
            }

            $pieces = [];
            if (preg_match_all('/\(((?:\\\\.|[^\\\\()])*)\)\s*Tj\b/s', $btBody, $tjMatches)) {
                foreach ($tjMatches[1] as $lit) {
                    $unescaped = strtr($lit, [
                        '\\(' => '(',
                        '\\)' => ')',
                        '\\\\' => '\\',
                        '\\n' => "\n",
                        '\\r' => "\r",
                        '\\t' => ' ',
                    ]);
                    $clean = trim($this->sanitizeXmlText($unescaped));
                    if ($clean !== '') {
                        $pieces[] = $clean;
                    }
                }
            }

            if (empty($pieces)) {
                continue;
            }

            $joined = implode(' ', $pieces);
            $topYPt = max(0.0, $pageHeightPt - $pdfYPt - ($fontSizePt * 0.88));
            $estW = max(36.0, mb_strlen($joined) * $fontSizePt * 0.58);

            $blocks[] = [
                'xPt' => max(0.0, $xPt),
                'yPt' => $topYPt,
                'widthPt' => min($pageWidthPt - max(0.0, $xPt), $estW),
                'heightPt' => $fontSizePt * 1.35,
                'fontSizePt' => round($fontSizePt, 1),
                'fontFamily' => $fontName,
                'bold' => $bold,
                'italic' => false,
                'color' => '111827',
                'lines' => [$joined],
            ];
        }

        return $blocks;
    }

    private function normalizeWordFontName(string $family): string
    {
        $lower = strtolower(trim($family));
        if (str_contains($lower, 'times')) {
            return 'Times New Roman';
        }
        if (str_contains($lower, 'georgia')) {
            return 'Georgia';
        }
        if (str_contains($lower, 'cambria')) {
            return 'Cambria';
        }
        if (str_contains($lower, 'courier') || str_contains($lower, 'consolas') || str_contains($lower, 'mono')) {
            return 'Courier New';
        }
        if (str_contains($lower, 'segoe')) {
            return 'Segoe UI';
        }
        if (str_contains($lower, 'arial') || str_contains($lower, 'helvetica')) {
            return 'Arial';
        }

        return 'Calibri';
    }

    private function normalizeHexColor(string $color): string
    {
        $clean = strtoupper(ltrim(trim($color), '#'));
        if (strlen($clean) === 3 && ctype_xdigit($clean)) {
            $clean = $clean[0].$clean[0].$clean[1].$clean[1].$clean[2].$clean[2];
        }

        return (strlen($clean) === 6 && ctype_xdigit($clean)) ? $clean : '111827';
    }

    private function clampFloat(float $value, float $min, float $max): float
    {
        return max($min, min($max, $value));
    }

    /**
     * Apply visual editor annotations (text, redaction/cover boxes, highlights, drawn signatures)
     * and optional page reordering/deletion onto a PDF.
     *
     * @param  array<int, array<string, mixed>>  $annotations
     * @param  array<int, int>|null  $pageOrder
     */
    public function editPdf(string $localPath, array $annotations, ?array $pageOrder, string $outputPath): array
    {
        $pdf = new EditablePdf;
        $pdf->SetCompression(true);
        $pdf->SetAutoPageBreak(false);

        $tempSignatureFiles = [];
        try {
            $totalSourcePages = $this->openPdfWithFpdi($pdf, $localPath, $tempSignatureFiles);
            $sourcePath = $tempSignatureFiles[0] ?? $localPath;
            $orderedPages = $pageOrder ?? range(1, $totalSourcePages);
            if (! $orderedPages || ! array_is_list($orderedPages)) {
                throw new RuntimeException('At least one page must remain in the edited PDF.');
            }
            $seen = [];
            foreach ($orderedPages as $page) {
                if (! is_int($page) || $page < 1 || $page > $totalSourcePages || isset($seen[$page])) {
                    throw new RuntimeException('Invalid or duplicate page in the edited PDF.');
                }
                $seen[$page] = true;
            }

            foreach ($orderedPages as $sourcePageNo) {
                $tplId = $pdf->importPage($sourcePageNo);
                $size = $pdf->getTemplateSize($tplId);
                $w = (float) $size['width'];
                $h = (float) $size['height'];
                $orientation = $w > $h ? 'L' : 'P';

                $pdf->AddPage($orientation, [$w, $h]);
                $pdf->useTemplate($tplId, 0, 0, $w, $h);

                // Apply annotations belonging to this source page
                foreach ($annotations as $ann) {
                    if ((int) ($ann['page'] ?? 1) !== $sourcePageNo) {
                        continue;
                    }

                    $type = (string) ($ann['type'] ?? 'text');
                    $x = max(0, min(1, (float) ($ann['x'] ?? 0.1))) * $w;
                    $y = max(0, min(1, (float) ($ann['y'] ?? 0.1))) * $h;

                    if ($type === 'edit_text') {
                        // Cover original PDF text bounding box cleanly with white, then draw replacement text
                        $bw = max(0.01, min(1, (float) ($ann['width'] ?? 0.25))) * $w;
                        $bh = max(0.01, min(1, (float) ($ann['height'] ?? 0.03))) * $h;
                        $padX = 0.4;
                        $padY = 0.2;
                        $pdf->SetFillColor(255, 255, 255);
                        $pdf->Rect(max(0, $x - $padX), max(0, $y - $padY), $bw + ($padX * 2), $bh + ($padY * 2), 'F');

                        $text = (string) ($ann['text'] ?? '');
                        if ($text !== '') {
                            [$r, $g, $b] = $this->hexToRgb((string) ($ann['color'] ?? '#111827'));
                            $fontSize = max(1.0, min(512.0, (float) ($ann['fontSize'] ?? 11)));
                            $fontFamily = $this->resolvePdfFontFamily((string) ($ann['fontFamily'] ?? 'Helvetica'));
                            $style = (! empty($ann['bold']) ? 'B' : '').(! empty($ann['italic']) ? 'I' : '');

                            $pdf->SetTextColor($r, $g, $b);
                            $baseline = isset($ann['baseline']) ? (float) $ann['baseline'] * $h : $y + $fontSize * 0.86 * 25.4 / 72;
                            if (($ann['fontFamily'] ?? '') === 'Original') {
                                $pdf->originalText($sourcePath, $sourcePageNo, (string) ($ann['sourceFont'] ?? ''), $text, $fontSize, $x, $baseline);
                            } else {
                                $pdf->SetFont($fontFamily, $style, $fontSize);
                                $pdf->Text($x, $baseline, $this->toLatin1($text));
                            }
                        }
                    } elseif ($type === 'text') {
                        $text = (string) ($ann['text'] ?? '');
                        if ($text === '') {
                            continue;
                        }
                        [$r, $g, $b] = $this->hexToRgb((string) ($ann['color'] ?? '#111827'));
                        $fontSize = max(5.0, min(72.0, (float) ($ann['fontSize'] ?? 12)));
                        $fontFamily = $this->resolvePdfFontFamily((string) ($ann['fontFamily'] ?? 'Helvetica'));
                        $style = (! empty($ann['bold']) ? 'B' : '').(! empty($ann['italic']) ? 'I' : '');

                        $pdf->SetFont($fontFamily, $style, $fontSize);
                        $pdf->SetTextColor($r, $g, $b);
                        $pdf->SetXY($x, $y);
                        $pdf->Write($fontSize * 0.38, $this->toLatin1($text));
                    } elseif ($type === 'redact' || $type === 'highlight' || $type === 'whiteout') {
                        $bw = max(0.02, min(1, (float) ($ann['width'] ?? 0.25))) * $w;
                        $bh = max(0.015, min(1, (float) ($ann['height'] ?? 0.05))) * $h;

                        $defaultHex = match ($type) {
                            'whiteout' => '#FFFFFF',
                            'highlight' => '#FEF08A',
                            default => '#0F172A',
                        };
                        [$r, $g, $b] = $this->hexToRgb((string) ($ann['color'] ?? $defaultHex));
                        $pdf->SetFillColor($r, $g, $b);
                        if ($type === 'highlight') {
                            $pdf->highlight($x, $y, $bw, $bh);
                        } else {
                            $pdf->Rect($x, $y, $bw, $bh, 'F');
                        }
                    } elseif ($type === 'signature' && ! empty($ann['imageData'])) {
                        $dataUrl = (string) $ann['imageData'];
                        if (str_starts_with($dataUrl, 'data:image/png;base64,')) {
                            $raw = base64_decode(substr($dataUrl, 22), true);
                            if ($raw !== false) {
                                $sigTmp = $this->tempDirectory().DIRECTORY_SEPARATOR.'sig_'.Str::uuid().'.png';
                                file_put_contents($sigTmp, $raw);
                                $tempSignatureFiles[] = $sigTmp;

                                $bw = max(0.05, min(0.8, (float) ($ann['width'] ?? 0.25))) * $w;
                                $bh = max(0.03, min(0.5, (float) ($ann['height'] ?? 0.1))) * $h;
                                $pdf->Image($sigTmp, $x, $y, $bw, $bh, 'PNG');
                            }
                        }
                    }
                }
            }

            $pdf->Output('F', $outputPath);
        } finally {
            foreach ($tempSignatureFiles as $tmp) {
                if (file_exists($tmp)) {
                    @unlink($tmp);
                }
            }
        }

        return [
            'page_count' => count($orderedPages),
            'annotations_count' => count($annotations),
            'size_bytes' => (int) filesize($outputPath),
        ];
    }

    /**
     * Save a generated DOCX into the shared Documents infrastructure with source = 'pdf_tools'.
     */
    public function saveDocxToDocuments(
        Organization $organization,
        User $user,
        string $tempDocxPath,
        string $outputFilename,
        ?string $folderId,
        array $meta = []
    ): Document {
        $safeName = trim($outputFilename);
        if (! str_ends_with(strtolower($safeName), '.docx')) {
            $safeName = preg_replace('/\.pdf$/i', '', $safeName).'.docx';
        }

        $uploadedFile = new UploadedFile(
            path: $tempDocxPath,
            originalName: $safeName,
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            error: UPLOAD_ERR_OK,
            test: true
        );

        $document = $this->documentService->upload(
            organization: $organization,
            owner: $user,
            file: $uploadedFile,
            folderId: $folderId,
            source: 'pdf_tools',
            description: 'Converted from PDF to Word (.docx) via PDF Tools'
        );

        $this->auditLogger->log('pdf_tools.pdf_to_word', $organization, $user, $document, $meta);

        return $document;
    }

    /**
     * Save the generated PDF into the shared Documents infrastructure with source = 'pdf_tools'.
     */
    public function saveToDocuments(
        Organization $organization,
        User $user,
        string $tempPdfPath,
        string $outputFilename,
        ?string $folderId,
        string $operation,
        array $meta = []
    ): Document {
        $safeName = trim($outputFilename);
        if (! str_ends_with(strtolower($safeName), '.pdf')) {
            $safeName .= '.pdf';
        }

        $uploadedFile = new UploadedFile(
            path: $tempPdfPath,
            originalName: $safeName,
            mimeType: 'application/pdf',
            error: UPLOAD_ERR_OK,
            test: true
        );

        $document = $this->documentService->upload(
            organization: $organization,
            owner: $user,
            file: $uploadedFile,
            folderId: $folderId,
            source: 'pdf_tools',
            description: "Generated via PDF Tools ({$operation})"
        );

        $this->auditLogger->log("pdf_tools.{$operation}", $organization, $user, $document, $meta);

        return $document;
    }

    /**
     * Parse strings like "1-3, 5, 7-8" into ordered unique valid page numbers.
     *
     * @return array<int, int>
     */
    private function parsePageRange(string $range, int $maxPage): array
    {
        $pages = [];
        foreach (explode(',', $range) as $part) {
            $part = trim($part);
            if (! preg_match('/^([0-9]+)(?: *- *([0-9]+))?$/D', $part, $match)) {
                throw new RuntimeException('Use page numbers or ranges such as 1-3, 5.');
            }
            $start = (int) $match[1];
            $end = (int) ($match[2] ?? $start);
            if ($start < 1 || $end < $start || $end > $maxPage) {
                throw new RuntimeException("Select pages between 1 and {$maxPage} in ascending ranges.");
            }
            for ($page = $start; $page <= $end; $page++) {
                $pages[$page] = $page;
            }
        }

        return array_values($pages);
    }

    private function sanitizeXmlText(string $text): string
    {
        // Strip invalid UTF-8 byte sequences first so the /u regex never fails
        $utf8 = @iconv('UTF-8', 'UTF-8//IGNORE', $text);
        if ($utf8 === false) {
            $utf8 = mb_convert_encoding($text, 'UTF-8', 'UTF-8');
        }

        // Remove characters forbidden in XML 1.0 (control chars, surrogates, FFFE/FFFF)
        return preg_replace('/[^\x09\x0A\x0D\x20-\x{D7FF}\x{E000}-\x{FFFD}]/u', '', $utf8) ?? '';
    }

    private function toLatin1(string $text): string
    {
        $encoded = @iconv('UTF-8', 'Windows-1252', $text);
        if ($encoded === false) {
            throw new RuntimeException('The selected font does not support all characters in this text.');
        }

        return $encoded;
    }

    private function resolvePdfFontFamily(string $family): string
    {
        return match (strtolower(trim($family))) {
            'times', 'serif', 'georgia' => 'Times',
            'courier', 'mono', 'monospace' => 'Courier',
            default => 'Helvetica',
        };
    }

    /**
     * @return array{0: int, 1: int, 2: int}
     */
    private function hexToRgb(string $hex): array
    {
        $hex = ltrim(trim($hex), '#');
        if (strlen($hex) === 3) {
            $hex = $hex[0].$hex[0].$hex[1].$hex[1].$hex[2].$hex[2];
        }
        if (strlen($hex) !== 6 || ! ctype_xdigit($hex)) {
            return [17, 24, 39];
        }

        return [
            hexdec(substr($hex, 0, 2)),
            hexdec(substr($hex, 2, 2)),
            hexdec(substr($hex, 4, 2)),
        ];
    }
}
