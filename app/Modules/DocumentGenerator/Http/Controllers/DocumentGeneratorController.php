<?php

namespace App\Modules\DocumentGenerator\Http\Controllers;

use App\Core\Models\Organization;
use App\Core\Services\EntitlementService;
use App\Http\Controllers\Controller;
use App\Modules\ClientPortal\Models\Client;
use App\Modules\DocumentGenerator\Models\GeneratedDocument;
use App\Modules\DocumentGenerator\Models\GeneratorTemplate;
use App\Modules\DocumentGenerator\Services\DocumentGeneratorService;
use App\Modules\Documents\Models\Folder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class DocumentGeneratorController extends Controller
{
    public function index(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        return Inertia::render('DocumentGenerator/Workspace', [
            'templates' => GeneratorTemplate::where(fn ($q) => $q
                ->where('organization_id', $organization->id)
                ->orWhere('is_system', true))
                ->orderBy('is_system', 'desc')
                ->orderBy('name')
                ->get(),
            'generated' => GeneratedDocument::where('organization_id', $organization->id)
                ->with(['document:id,name,extension,size_bytes,folder_id', 'template:id,name', 'creator:id,name'])
                ->latest()
                ->limit(25)
                ->get(),
            'clients' => Client::where('organization_id', $organization->id)
                ->where('status', 'active')
                ->orderBy('name')
                ->get(['id', 'name', 'email', 'company_name']),
            'folders' => Folder::where('organization_id', $organization->id)->orderBy('name')->get(['id', 'name']),
        ]);
    }

    public function generate(Request $request, DocumentGeneratorService $service, EntitlementService $entitlements): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if ($quotaReason = $entitlements->quotaBlockReason($organization, 'app.document-generator')) {
            return back()->with('error', $quotaReason);
        }

        $validated = $request->validate([
            'template_id' => ['required', 'uuid'],
            'title' => ['required', 'string', 'max:255'],
            'format' => ['required', 'in:pdf,docx'],
            'folder_id' => ['nullable', 'uuid'],
            'client_id' => ['nullable', 'uuid'],
            'field_values' => ['required', 'array'],
        ]);

        $template = GeneratorTemplate::where(fn ($q) => $q
            ->where('organization_id', $organization->id)
            ->orWhere('is_system', true))
            ->findOrFail($validated['template_id']);

        $folderId = ! empty($validated['folder_id'])
            ? Folder::where('organization_id', $organization->id)->findOrFail($validated['folder_id'])->id
            : null;

        $clientId = ! empty($validated['client_id'])
            ? Client::where('organization_id', $organization->id)->findOrFail($validated['client_id'])->id
            : null;

        $generated = $service->generate(
            organization: $organization,
            user: $request->user(),
            template: $template,
            fieldValues: $validated['field_values'],
            title: $validated['title'],
            format: $validated['format'],
            folderId: $folderId,
            clientId: $clientId
        );

        return back()->with('success', "Generated \"{$generated->document->name}\" and saved to Documents.");
    }

    public function storeTemplate(Request $request): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'category' => ['required', 'string', 'max:64'],
            'description' => ['nullable', 'string', 'max:500'],
            'body_content' => ['required', 'string'],
        ]);

        preg_match_all('/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/', $validated['body_content'], $matches);
        $variables = array_values(array_unique($matches[1] ?? []));

        GeneratorTemplate::create([
            'organization_id' => $organization->id,
            'name' => $validated['name'],
            'category' => $validated['category'],
            'description' => $validated['description'] ?? null,
            'body_content' => $validated['body_content'],
            'variables' => $variables,
            'is_system' => false,
        ]);

        return back()->with('success', "Custom template \"{$validated['name']}\" created.");
    }
}
