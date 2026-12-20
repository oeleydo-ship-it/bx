<?php

namespace App\Modules\DigitalSignatures\Http\Controllers;

use App\Core\Models\Organization;
use App\Core\Services\EntitlementService;
use App\Http\Controllers\Controller;
use App\Modules\DigitalSignatures\Models\SignatureRequest;
use App\Modules\DigitalSignatures\Models\SignatureSigner;
use App\Modules\DigitalSignatures\Services\DigitalSignatureService;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Services\DocumentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class DigitalSignaturesController extends Controller
{
    public function index(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $requests = SignatureRequest::where('organization_id', $organization->id)
            ->with([
                'document:id,name',
                'signedDocument:id,name,folder_id',
                'signers:id,signature_request_id,name,email,role,signing_order,status,signature_type,display_name,include_timestamp,signed_at',
                'auditEvents' => fn ($q) => $q->limit(10),
            ])
            ->latest()
            ->get();

        return Inertia::render('DigitalSignatures/Workspace', [
            'requests' => $requests,
            'stats' => [
                'total' => $requests->count(),
                'pending' => $requests->whereIn('status', ['sent', 'partially_signed'])->count(),
                'completed' => $requests->where('status', 'completed')->count(),
                'declined' => $requests->where('status', 'declined')->count(),
                'voided' => $requests->where('status', 'voided')->count(),
            ],
        ]);
    }

    public function create(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        return Inertia::render('DigitalSignatures/Create', [
            'pdfDocuments' => Document::where('organization_id', $organization->id)
                ->where('extension', 'pdf')
                ->with('folder:id,name')
                ->latest('updated_at')
                ->limit(12)
                ->get(['id', 'name', 'extension', 'size_bytes', 'folder_id', 'updated_at']),
        ]);
    }

    public function searchDocuments(Request $request): JsonResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $queryText = trim((string) $request->query('q', ''));
        $limit = min(20, max(1, (int) $request->query('limit', $queryText === '' ? 6 : 12)));

        $docsQuery = Document::where('organization_id', $organization->id)
            ->where('extension', 'pdf')
            ->with('folder:id,name');

        if ($queryText !== '') {
            $lower = mb_strtolower($queryText);
            $escaped = str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $lower);
            $pattern = "%{$escaped}%";
            $docsQuery->where(function ($sub) use ($pattern) {
                $sub->whereRaw('LOWER(name) LIKE ?', [$pattern])
                    ->orWhereRaw('LOWER(original_filename) LIKE ?', [$pattern])
                    ->orWhereHas('folder', fn ($fq) => $fq->whereRaw('LOWER(name) LIKE ?', [$pattern]));
            });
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

    public function store(
        Request $request,
        DigitalSignatureService $service,
        DocumentService $documentService,
        EntitlementService $entitlements
    ): RedirectResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if ($quotaReason = $entitlements->quotaBlockReason($organization, 'app.digital-signatures')) {
            return back()->with('error', $quotaReason);
        }

        $validated = $request->validate([
            'document_id' => ['nullable', 'uuid'],
            'file' => ['nullable', 'file', 'mimes:pdf', 'max:51200'],
            'title' => ['required', 'string', 'max:255'],
            'message' => ['nullable', 'string', 'max:2000'],
            'expires_at' => ['nullable', 'date', 'after:now'],
            'signers' => ['required', 'array', 'min:1'],
            'signers.*.name' => ['required', 'string', 'max:255'],
            'signers.*.email' => ['required', 'email', 'max:255'],
            'signers.*.role' => ['nullable', 'string', 'max:64'],
            'signers.*.required_fields' => ['nullable', 'array', 'max:20'],
            'signers.*.required_fields.*.page' => ['required', 'integer', 'min:1'],
            'signers.*.required_fields.*.x' => ['required', 'numeric', 'min:0', 'max:0.98'],
            'signers.*.required_fields.*.y' => ['required', 'numeric', 'min:0', 'max:0.98'],
            'signers.*.required_fields.*.width' => ['required', 'numeric', 'min:0.04', 'max:0.95'],
            'signers.*.required_fields.*.height' => ['required', 'numeric', 'min:0.02', 'max:0.6'],
            'signers.*.required_fields.*.label' => ['nullable', 'string', 'max:120'],
            'required_fields_json' => ['nullable', 'string'],
        ]);

        if (! empty($validated['required_fields_json'])) {
            $bySignerIndex = json_decode($validated['required_fields_json'], true);
            if (is_array($bySignerIndex)) {
                foreach ($validated['signers'] as $idx => $sData) {
                    if (isset($bySignerIndex[$idx]) && is_array($bySignerIndex[$idx])) {
                        $validated['signers'][$idx]['required_fields'] = $bySignerIndex[$idx];
                    }
                }
            }
        }

        if (! empty($validated['document_id'])) {
            $document = Document::where('organization_id', $organization->id)->findOrFail($validated['document_id']);
        } elseif ($request->hasFile('file')) {
            $document = $documentService->upload($organization, $request->user(), $request->file('file'), null, 'digital_signatures');
        } else {
            return back()->with('error', 'Select a PDF from Documents or upload a PDF to send for signature.');
        }

        $result = $service->createRequest($organization, $request->user(), $document, $validated);
        $firstLink = $result['links'][0]['url'] ?? '';

        return redirect()->route('digital-signatures.index')->with('success', "Signature request sent! First signer link: {$firstLink}");
    }

    public function regenerateSignerLink(
        Request $request,
        SignatureRequest $signatureRequest,
        SignatureSigner $signer,
        DigitalSignatureService $service
    ): RedirectResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        if ($signatureRequest->organization_id !== $organization->id || $signer->signature_request_id !== $signatureRequest->id) {
            abort(403);
        }

        try {
            $url = $service->regenerateSignerLink($signatureRequest, $signer, $request->user());
        } catch (\RuntimeException $e) {
            return back()->with('error', $e->getMessage());
        }

        return back()->with('success', "Signing link for {$signer->name}: {$url}");
    }

    public function void(Request $request, SignatureRequest $signatureRequest, DigitalSignatureService $service): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        if ($signatureRequest->organization_id !== $organization->id) {
            abort(403);
        }

        if (in_array($signatureRequest->status, ['completed', 'declined', 'voided'], true)) {
            return back()->with('error', 'Only signature requests that are still awaiting signatures can be voided.');
        }

        $signatureRequest->update(['status' => 'voided']);
        $service->logEvent($signatureRequest, null, 'request.voided', $request->user()->name, $request->user()->email);

        return back()->with('success', 'Signature request voided.');
    }
}
