<?php

namespace App\Modules\AiProcessing\Http\Controllers;

use App\Core\Models\Organization;
use App\Core\Services\EntitlementService;
use App\Http\Controllers\Controller;
use App\Modules\AiProcessing\Models\AiDocumentJob;
use App\Modules\AiProcessing\Services\AiProcessingService;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Services\DocumentService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class AiProcessingController extends Controller
{
    public function index(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        return Inertia::render('AiProcessing/Workspace', [
            'documents' => Document::where('organization_id', $organization->id)
                ->whereIn('extension', ['pdf', 'docx', 'txt', 'csv'])
                ->latest('updated_at')
                ->limit(100)
                ->get(['id', 'name', 'extension', 'size_bytes', 'updated_at']),
            'jobs' => AiDocumentJob::where('organization_id', $organization->id)
                ->with(['document:id,name,extension', 'user:id,name'])
                ->latest()
                ->limit(25)
                ->get(),
        ]);
    }

    public function analyze(
        Request $request,
        AiProcessingService $aiService,
        DocumentService $documentService,
        EntitlementService $entitlements
    ): RedirectResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if ($quotaReason = $entitlements->quotaBlockReason($organization, 'app.ai-processing')) {
            return back()->with('error', $quotaReason);
        }

        $validated = $request->validate([
            'document_id' => ['nullable', 'uuid'],
            'file' => ['nullable', 'file', 'mimes:pdf,docx,txt,csv', 'max:51200'],
            'job_type' => ['required', 'in:summarize,extract_invoice,analyze_contract,classify,ocr_extract'],
        ]);

        try {
            if (! empty($validated['document_id'])) {
                $document = Document::where('organization_id', $organization->id)->findOrFail($validated['document_id']);
            } elseif ($request->hasFile('file')) {
                $document = $documentService->upload($organization, $request->user(), $request->file('file'), null, 'ai_processing');
            } else {
                return back()->with('error', 'Select a document from Documents or upload a file to analyze.');
            }

            $job = $aiService->process($organization, $request->user(), $document, $validated['job_type']);

            return back()->with('success', "AI analysis complete for \"{$document->name}\" (Classified as: {$job->classification}).");
        } catch (\Throwable $e) {
            return back()->with('error', $e->getMessage());
        }
    }
}
