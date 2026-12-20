<?php

namespace App\Modules\PdfTools\Http\Controllers;

use App\Core\Models\Organization;
use App\Http\Controllers\Controller;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Models\Folder;
use App\Modules\PdfTools\Services\PdfToolsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;
use RuntimeException;

class PdfToolsController extends Controller
{
    public function index(Request $request, string $tool = 'overview'): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $pdfDocuments = Document::where('organization_id', $organization->id)
            ->where('extension', 'pdf')
            ->with('folder:id,name')
            ->latest('updated_at')
            ->limit(8)
            ->get(['id', 'name', 'extension', 'size_bytes', 'folder_id', 'updated_at']);

        $imageDocuments = Document::where('organization_id', $organization->id)
            ->whereIn('extension', ['jpg', 'jpeg', 'png', 'webp'])
            ->with('folder:id,name')
            ->latest('updated_at')
            ->limit(8)
            ->get(['id', 'name', 'extension', 'size_bytes', 'folder_id', 'updated_at']);

        $officeDocuments = Document::where('organization_id', $organization->id)
            ->whereIn('extension', ['docx', 'doc', 'odt', 'rtf', 'xlsx', 'xls', 'ods', 'csv', 'pptx', 'ppt', 'odp', 'txt'])
            ->with('folder:id,name')
            ->latest('updated_at')
            ->limit(8)
            ->get(['id', 'name', 'extension', 'size_bytes', 'folder_id', 'updated_at']);

        $recentOutputs = Document::where('organization_id', $organization->id)
            ->where('source', 'pdf_tools')
            ->with('owner:id,name')
            ->latest()
            ->limit(12)
            ->get(['id', 'name', 'extension', 'size_bytes', 'description', 'folder_id', 'owner_id', 'created_at']);

        $folders = Folder::where('organization_id', $organization->id)
            ->orderBy('name')
            ->get(['id', 'name']);

        return Inertia::render('PdfTools/Workspace', [
            'activeTool' => $tool,
            'pdfDocuments' => $pdfDocuments,
            'imageDocuments' => $imageDocuments,
            'officeDocuments' => $officeDocuments,
            'recentOutputs' => $recentOutputs,
            'folders' => $folders,
        ]);
    }

    public function searchDocuments(Request $request): JsonResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $validated = $request->validate([
            'q' => ['nullable', 'string', 'max:150'],
            'type' => ['nullable', 'in:pdf,image,office'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:25'],
        ]);

        $queryText = trim((string) ($validated['q'] ?? ''));
        $type = $validated['type'] ?? 'pdf';
        $limit = (int) ($validated['limit'] ?? ($queryText === '' ? 6 : 12));

        $docsQuery = Document::where('organization_id', $organization->id)
            ->with('folder:id,name');

        if ($type === 'image') {
            $docsQuery->whereIn('extension', ['jpg', 'jpeg', 'png', 'webp']);
        } elseif ($type === 'office') {
            $docsQuery->whereIn('extension', ['docx', 'doc', 'odt', 'rtf', 'xlsx', 'xls', 'ods', 'csv', 'pptx', 'ppt', 'odp', 'txt']);
        } else {
            $docsQuery->where('extension', 'pdf');
        }

        if ($queryText !== '') {
            $lower = mb_strtolower($queryText);
            $escaped = str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $lower);
            $containsPattern = "%{$escaped}%";
            $prefixPattern = "{$escaped}%";

            $docsQuery->where(function ($sub) use ($containsPattern) {
                $sub->whereRaw('LOWER(name) LIKE ?', [$containsPattern])
                    ->orWhereRaw('LOWER(original_filename) LIKE ?', [$containsPattern])
                    ->orWhereRaw('LOWER(COALESCE(description, \'\')) LIKE ?', [$containsPattern])
                    ->orWhereHas('folder', fn ($fq) => $fq->whereRaw('LOWER(name) LIKE ?', [$containsPattern]));
            });

            $docsQuery->orderByRaw('CASE WHEN LOWER(name) LIKE ? THEN 0 ELSE 1 END', [$prefixPattern]);
        }

        $documents = $docsQuery
            ->orderByDesc('updated_at')
            ->limit($limit)
            ->get(['id', 'name', 'extension', 'size_bytes', 'folder_id', 'updated_at'])
            ->map(fn (Document $doc) => [
                'id' => $doc->id,
                'name' => $doc->name,
                'extension' => $doc->extension,
                'size_bytes' => $doc->size_bytes,
                'folder_id' => $doc->folder_id,
                'folder_name' => $doc->folder?->name,
                'updated_at' => $doc->updated_at?->toIso8601String(),
            ])
            ->values();

        return response()->json([
            'documents' => $documents,
            'is_suggestion' => $queryText === '',
        ]);
    }

    public function merge(Request $request, PdfToolsService $service): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $validated = $request->validate([
            'document_ids' => ['nullable', 'array'],
            'document_ids.*' => ['uuid'],
            'files' => ['nullable', 'array'],
            'files.*' => ['file', 'mimes:pdf', 'max:51200'],
            'output_name' => ['required', 'string', 'max:200'],
            'folder_id' => ['nullable', 'uuid'],
        ]);

        $tempInputs = [];
        $outPath = $service->createTempOutputPath();

        try {
            foreach (($validated['document_ids'] ?? []) as $docId) {
                $doc = Document::where('organization_id', $organization->id)->findOrFail($docId);
                $tempInputs[] = $service->materializeDocument($doc);
            }
            foreach (($request->file('files') ?? []) as $file) {
                $tempInputs[] = $file->getRealPath();
            }

            $meta = $service->merge($tempInputs, $outPath);
            $folderId = $this->resolveFolder($organization, $validated['folder_id'] ?? null);
            $saved = $service->saveToDocuments($organization, $request->user(), $outPath, $validated['output_name'], $folderId, 'merge', $meta);

            return back()->with('success', "Merged {$meta['page_count']} pages into \"{$saved->name}\" and saved to Documents.");
        } catch (\Throwable $e) {
            return back()->with('error', $e->getMessage());
        } finally {
            $this->cleanupTemps($tempInputs, $outPath, $request->file('files') ?? []);
        }
    }

    public function split(Request $request, PdfToolsService $service): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $validated = $request->validate([
            'document_id' => ['nullable', 'uuid'],
            'file' => ['nullable', 'file', 'mimes:pdf', 'max:51200'],
            'page_range' => ['required', 'string', 'max:100'],
            'output_name' => ['required', 'string', 'max:200'],
            'folder_id' => ['nullable', 'uuid'],
        ]);

        return $this->runSinglePdfOperation($request, $organization, $validated, $service, 'split', function (string $inPath, string $outPath) use ($service, $validated) {
            return $service->split($inPath, $validated['page_range'], $outPath);
        });
    }

    public function rotate(Request $request, PdfToolsService $service): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $validated = $request->validate([
            'document_id' => ['nullable', 'uuid'],
            'file' => ['nullable', 'file', 'mimes:pdf', 'max:51200'],
            'degrees' => ['required', 'integer', 'in:90,180,270'],
            'output_name' => ['required', 'string', 'max:200'],
            'folder_id' => ['nullable', 'uuid'],
        ]);

        return $this->runSinglePdfOperation($request, $organization, $validated, $service, 'rotate', function (string $inPath, string $outPath) use ($service, $validated) {
            return $service->rotate($inPath, (int) $validated['degrees'], $outPath);
        });
    }

    public function watermark(Request $request, PdfToolsService $service): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $validated = $request->validate([
            'document_id' => ['nullable', 'uuid'],
            'file' => ['nullable', 'file', 'mimes:pdf', 'max:51200'],
            'watermark_text' => ['required', 'string', 'max:80'],
            'position' => ['required', 'in:center,header,footer'],
            'output_name' => ['required', 'string', 'max:200'],
            'folder_id' => ['nullable', 'uuid'],
        ]);

        return $this->runSinglePdfOperation($request, $organization, $validated, $service, 'watermark', function (string $inPath, string $outPath) use ($service, $validated) {
            return $service->watermark($inPath, $validated['watermark_text'], $validated['position'], $outPath);
        });
    }

    public function pageNumbers(Request $request, PdfToolsService $service): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $validated = $request->validate([
            'document_id' => ['nullable', 'uuid'],
            'file' => ['nullable', 'file', 'mimes:pdf', 'max:51200'],
            'output_name' => ['required', 'string', 'max:200'],
            'folder_id' => ['nullable', 'uuid'],
        ]);

        return $this->runSinglePdfOperation($request, $organization, $validated, $service, 'page_numbers', function (string $inPath, string $outPath) use ($service) {
            return $service->pageNumbers($inPath, $outPath);
        });
    }

    public function compress(Request $request, PdfToolsService $service): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $validated = $request->validate([
            'document_id' => ['nullable', 'uuid'],
            'file' => ['nullable', 'file', 'mimes:pdf', 'max:51200'],
            'output_name' => ['required', 'string', 'max:200'],
            'folder_id' => ['nullable', 'uuid'],
        ]);

        return $this->runSinglePdfOperation($request, $organization, $validated, $service, 'compress', function (string $inPath, string $outPath) use ($service) {
            return $service->compress($inPath, $outPath);
        });
    }

    public function imagesToPdf(Request $request, PdfToolsService $service): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $validated = $request->validate([
            'document_ids' => ['nullable', 'array'],
            'document_ids.*' => ['uuid'],
            'files' => ['nullable', 'array'],
            'files.*' => ['file', 'mimes:jpg,jpeg,png,webp', 'max:25600'],
            'output_name' => ['required', 'string', 'max:200'],
            'folder_id' => ['nullable', 'uuid'],
        ]);

        $tempInputs = [];
        $outPath = $service->createTempOutputPath();

        try {
            foreach (($validated['document_ids'] ?? []) as $docId) {
                $doc = Document::where('organization_id', $organization->id)->findOrFail($docId);
                $tempInputs[] = $service->materializeDocument($doc);
            }
            foreach (($request->file('files') ?? []) as $file) {
                $tempInputs[] = $file->getRealPath();
            }

            $meta = $service->imagesToPdf($tempInputs, $outPath);
            $folderId = $this->resolveFolder($organization, $validated['folder_id'] ?? null);
            $saved = $service->saveToDocuments($organization, $request->user(), $outPath, $validated['output_name'], $folderId, 'images_to_pdf', $meta);

            return back()->with('success', "Converted {$meta['page_count']} image(s) into \"{$saved->name}\" and saved to Documents.");
        } catch (\Throwable $e) {
            return back()->with('error', $e->getMessage());
        } finally {
            $this->cleanupTemps($tempInputs, $outPath, $request->file('files') ?? []);
        }
    }

    public function officeToPdf(Request $request, PdfToolsService $service): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $validated = $request->validate([
            'document_id' => ['nullable', 'uuid'],
            'file' => ['nullable', 'file', 'mimes:docx,doc,odt,rtf,xlsx,xls,ods,csv,pptx,ppt,odp,txt', 'max:51200'],
            'output_name' => ['required', 'string', 'max:200'],
            'folder_id' => ['nullable', 'uuid'],
        ]);

        $inPath = null;
        $shouldUnlinkInput = false;
        $outPath = $service->createTempOutputPath('pdf');

        try {
            if (! empty($validated['document_id'])) {
                $doc = Document::where('organization_id', $organization->id)->findOrFail($validated['document_id']);
                $inPath = $service->materializeDocument($doc);
                $shouldUnlinkInput = true;
            } elseif ($request->hasFile('file')) {
                $uploaded = $request->file('file');
                $ext = strtolower($uploaded->getClientOriginalExtension() ?: 'docx');
                $tmpDir = storage_path('app/private/tmp');
                File::ensureDirectoryExists($tmpDir);
                $inPath = $tmpDir.DIRECTORY_SEPARATOR.'office_'.Str::uuid().'.'.$ext;
                copy($uploaded->getRealPath(), $inPath);
                $shouldUnlinkInput = true;
            } else {
                throw new RuntimeException('Please select an Office document from Documents or upload a file.');
            }

            $meta = $service->officeToPdf($inPath, $outPath);
            $folderId = $this->resolveFolder($organization, $validated['folder_id'] ?? null);
            $saved = $service->saveToDocuments($organization, $request->user(), $outPath, $validated['output_name'], $folderId, 'office_to_pdf', $meta);

            return back()->with('success', "Converted Office document ({$meta['page_count']} page(s)) to PDF \"{$saved->name}\" and saved to Documents.");
        } catch (\Throwable $e) {
            return back()->with('error', $e->getMessage());
        } finally {
            if ($shouldUnlinkInput && $inPath && file_exists($inPath)) {
                @unlink($inPath);
            }
            if (file_exists($outPath)) {
                @unlink($outPath);
            }
        }
    }

    public function pdfToWord(Request $request, PdfToolsService $service): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $validated = $request->validate([
            'document_id' => ['nullable', 'uuid'],
            'file' => ['nullable', 'file', 'mimes:pdf', 'max:51200'],
            'output_name' => ['required', 'string', 'max:200'],
            'folder_id' => ['nullable', 'uuid'],
            'conversion_mode' => ['nullable', 'in:exact_layout,flowing'],
            'layout_payload' => ['nullable', 'string'],
        ]);

        $inPath = null;
        $shouldUnlinkInput = false;
        $outPath = $service->createTempOutputPath('docx');

        try {
            if (! empty($validated['document_id'])) {
                $doc = Document::where('organization_id', $organization->id)->findOrFail($validated['document_id']);
                $inPath = $service->materializeDocument($doc);
                $shouldUnlinkInput = true;
            } elseif ($request->hasFile('file')) {
                $inPath = $request->file('file')->getRealPath();
            } else {
                throw new RuntimeException('Please select a PDF from Documents or upload a PDF file.');
            }

            $layoutPayload = null;
            if (! empty($validated['layout_payload'])) {
                $decoded = json_decode($validated['layout_payload'], true);
                if (is_array($decoded)) {
                    $layoutPayload = $decoded;
                }
            }

            $mode = $validated['conversion_mode'] ?? 'flowing';
            $meta = $service->pdfToWord($inPath, $outPath, $layoutPayload, $mode);
            $folderId = $this->resolveFolder($organization, $validated['folder_id'] ?? null);
            $saved = $service->saveDocxToDocuments($organization, $request->user(), $outPath, $validated['output_name'], $folderId, $meta);

            $imgNote = ! empty($meta['image_count']) ? ", {$meta['image_count']} visual/image asset(s)" : '';

            return back()->with(
                'success',
                "Converted PDF ({$meta['page_count']} page(s){$imgNote}) to Word \"{$saved->name}\" and saved to Documents."
            );
        } catch (\Throwable $e) {
            return back()->with('error', $e->getMessage());
        } finally {
            if ($shouldUnlinkInput && $inPath && file_exists($inPath)) {
                @unlink($inPath);
            }
            if (file_exists($outPath)) {
                @unlink($outPath);
            }
        }
    }

    public function editPdf(Request $request, PdfToolsService $service): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $validated = $request->validate([
            'document_id' => ['nullable', 'uuid'],
            'file' => ['nullable', 'file', 'mimes:pdf', 'max:51200'],
            'annotations' => ['required', 'string'], // JSON array of annotations
            'page_order' => ['nullable', 'string'], // optional JSON array of 1-based page numbers
            'output_name' => ['required', 'string', 'max:200'],
            'folder_id' => ['nullable', 'uuid'],
        ]);

        $annotations = json_decode($validated['annotations'], true);
        if (! is_array($annotations) || ! array_is_list($annotations) || array_filter($annotations, fn (mixed $item): bool => ! is_array($item))) {
            return back()->with('error', 'Invalid annotations payload.');
        }

        $pageOrder = isset($validated['page_order']) ? json_decode($validated['page_order'], true) : null;
        if (isset($validated['page_order']) && (! is_array($pageOrder) || ! array_is_list($pageOrder))) {
            return back()->with('error', 'Invalid page order.');
        }

        return $this->runSinglePdfOperation($request, $organization, $validated, $service, 'editor', function (string $inPath, string $outPath) use ($service, $annotations, $pageOrder) {
            return $service->editPdf($inPath, $annotations, is_array($pageOrder) ? $pageOrder : null, $outPath);
        });
    }

    private function runSinglePdfOperation(
        Request $request,
        Organization $organization,
        array $validated,
        PdfToolsService $service,
        string $operation,
        callable $callback
    ): RedirectResponse {
        $inPath = null;
        $shouldUnlinkInput = false;
        $outPath = $service->createTempOutputPath();

        try {
            if (! empty($validated['document_id'])) {
                $doc = Document::where('organization_id', $organization->id)->findOrFail($validated['document_id']);
                $inPath = $service->materializeDocument($doc);
                $shouldUnlinkInput = true;
            } elseif ($request->hasFile('file')) {
                $inPath = $request->file('file')->getRealPath();
            } else {
                throw new RuntimeException('Please select a PDF from Documents or upload a PDF file.');
            }

            $meta = $callback($inPath, $outPath);
            $folderId = $this->resolveFolder($organization, $validated['folder_id'] ?? null);
            $saved = $service->saveToDocuments($organization, $request->user(), $outPath, $validated['output_name'], $folderId, $operation, $meta);

            return back()->with('success', "Processed \"{$saved->name}\" ({$meta['page_count']} page(s)) and saved to Documents.");
        } catch (\Throwable $e) {
            return back()->with('error', $e->getMessage());
        } finally {
            if ($shouldUnlinkInput && $inPath && file_exists($inPath)) {
                @unlink($inPath);
            }
            if (file_exists($outPath)) {
                @unlink($outPath);
            }
        }
    }

    private function resolveFolder(Organization $organization, ?string $folderId): ?string
    {
        if (! $folderId) {
            return null;
        }

        return Folder::where('organization_id', $organization->id)->findOrFail($folderId)->id;
    }

    private function cleanupTemps(array $tempInputs, string $outPath, array $uploadedFiles): void
    {
        $uploadedRealPaths = array_map(fn ($f) => $f->getRealPath(), $uploadedFiles);
        foreach ($tempInputs as $p) {
            if (! in_array($p, $uploadedRealPaths, true) && file_exists($p)) {
                @unlink($p);
            }
        }
        if (file_exists($outPath)) {
            @unlink($outPath);
        }
    }
}
