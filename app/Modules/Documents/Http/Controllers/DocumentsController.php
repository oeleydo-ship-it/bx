<?php

namespace App\Modules\Documents\Http\Controllers;

use App\Core\Models\Organization;
use App\Core\Services\AuditLogger;
use App\Core\Services\EntitlementService;
use App\Http\Controllers\Controller;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Models\DocumentShare;
use App\Modules\Documents\Models\DocumentVersion;
use App\Modules\Documents\Models\Folder;
use App\Modules\Documents\Models\Tag;
use App\Modules\Documents\Services\CollaboraWopiService;
use App\Modules\Documents\Services\DocumentService;
use App\Shared\Storage\DocumentStorageService;
use App\Shared\Storage\WorkspaceStorage;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class DocumentsController extends Controller
{
    public function overview(Request $request, EntitlementService $entitlements): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        return Inertia::render('Documents/Overview', [
            'stats' => [
                'total_documents' => Document::where('organization_id', $organization->id)->count(),
                'total_folders' => Folder::where('organization_id', $organization->id)->count(),
                'shared_documents' => DocumentShare::where('organization_id', $organization->id)
                    ->whereNull('revoked_at')
                    ->distinct('document_id')
                    ->count('document_id'),
                'storage' => $entitlements->usageSummary($organization),
            ],
            'recentlyUploaded' => Document::where('organization_id', $organization->id)
                ->with(['owner:id,name', 'folder:id,name'])
                ->withCount(['shares' => fn ($q) => $q->whereNull('revoked_at')])
                ->latest()
                ->limit(8)
                ->get(),
            'recentlyAccessed' => Document::where('organization_id', $organization->id)
                ->whereNotNull('last_accessed_at')
                ->with(['owner:id,name', 'folder:id,name'])
                ->withCount(['shares' => fn ($q) => $q->whereNull('revoked_at')])
                ->orderByDesc('last_accessed_at')
                ->limit(8)
                ->get(),
            'folders' => Folder::where('organization_id', $organization->id)
                ->whereNull('parent_id')
                ->withCount('documents')
                ->orderBy('name')
                ->limit(8)
                ->get(),
        ]);
    }

    public function index(Request $request, string $section = 'files'): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $user = $request->user();

        $folderId = $request->query('folder');
        $search = $request->query('search');
        $extension = $request->query('type');
        $tagId = $request->query('tag');
        $sort = $request->query('sort', 'updated_desc');

        $currentFolder = null;
        $breadcrumbs = [];
        if ($folderId) {
            $currentFolder = Folder::where('organization_id', $organization->id)->findOrFail($folderId);
            $breadcrumbs = $currentFolder->breadcrumbs();
        }

        $foldersQuery = Folder::where('organization_id', $organization->id)
            ->with('owner:id,name')
            ->withCount(['documents', 'children'])
            ->orderBy('name');

        if ($section === 'trash') {
            $foldersQuery->onlyTrashed();
        } elseif ($section === 'files' || $section === 'folders') {
            if (! $search) {
                $foldersQuery->where('parent_id', $folderId);
            } else {
                $foldersQuery->where('name', 'like', "%{$search}%");
            }
        } else {
            $foldersQuery->whereRaw('1 = 0');
        }

        $docsQuery = Document::where('organization_id', $organization->id)
            ->with([
                'owner:id,name,email',
                'folder:id,name',
                'tags:id,name,color',
                'versions.uploader:id,name',
                'shares' => fn ($q) => $q->whereNull('revoked_at')
                    ->with('recipient:id,name,email')
                    ->withCount([
                        'accessLogs as view_count' => fn ($logs) => $logs->where('action', 'public_view'),
                        'accessLogs as download_count' => fn ($logs) => $logs->where('action', 'public_download'),
                    ])
                    ->withMax(['accessLogs as last_viewed_at' => fn ($logs) => $logs->where('action', 'public_view')], 'created_at'),
                'accessLogs' => fn ($q) => $q->with('user:id,name')->latest('created_at')->limit(15),
            ]);

        if ($section === 'trash') {
            $docsQuery->onlyTrashed();
        } elseif ($section === 'starred') {
            $docsQuery->where('is_starred', true);
        } elseif ($section === 'recent') {
            $docsQuery->orderByDesc('last_accessed_at')->limit(50);
        } elseif ($section === 'shared-with-me') {
            $docsQuery->whereHas('shares', fn ($q) => $q->where('shared_with_user_id', $user->id)->whereNull('revoked_at'));
        } elseif ($section === 'shared-by-me') {
            $docsQuery->whereHas('shares', fn ($q) => $q->where('created_by', $user->id)->whereNull('revoked_at'));
        } elseif ($section === 'folders') {
            if ($folderId) {
                $docsQuery->where('folder_id', $folderId);
            } elseif (! $search && ! $extension && ! $tagId) {
                $docsQuery->whereRaw('1 = 0');
            }
        } elseif ($section === 'files' && $folderId && ! $search && ! $extension) {
            $docsQuery->where('folder_id', $folderId);
        }

        if ($search) {
            $docsQuery->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('description', 'like', "%{$search}%");
            });
        }

        if ($extension) {
            $docsQuery->where('extension', strtolower($extension));
        }

        if ($tagId) {
            $docsQuery->whereHas('tags', fn ($q) => $q->where('tags.id', $tagId));
        }

        match ($sort) {
            'name_asc' => $docsQuery->orderBy('name'),
            'name_desc' => $docsQuery->orderByDesc('name'),
            'size_desc' => $docsQuery->orderByDesc('size_bytes'),
            default => $docsQuery->orderByDesc('updated_at'),
        };

        return Inertia::render('Documents/Browser', [
            'section' => $section,
            'currentFolder' => $currentFolder,
            'breadcrumbs' => $breadcrumbs,
            'folders' => $foldersQuery->get(),
            'allFolders' => Folder::where('organization_id', $organization->id)->orderBy('name')->get(['id', 'name', 'parent_id']),
            'documents' => $docsQuery->get(),
            'tags' => Tag::where('organization_id', $organization->id)->orderBy('name')->get(['id', 'name', 'color']),
            'orgMembers' => $organization->users()->get(['users.id', 'users.name', 'users.email']),
            'filters' => [
                'search' => $search ?? '',
                'type' => $extension ?? '',
                'tag' => $tagId ?? '',
                'sort' => $sort,
                'folder' => $folderId,
            ],
        ]);
    }

    public function storage(Request $request, EntitlementService $entitlements, WorkspaceStorage $storage): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $byType = Document::where('organization_id', $organization->id)
            ->select('extension', DB::raw('COUNT(*) as count'), DB::raw('SUM(size_bytes) as total_bytes'))
            ->groupBy('extension')
            ->orderByDesc('total_bytes')
            ->get();

        $largest = Document::where('organization_id', $organization->id)
            ->with('owner:id,name')
            ->orderByDesc('size_bytes')
            ->limit(10)
            ->get();

        $objects = DB::table('document_versions as versions')
            ->join('documents', 'documents.id', '=', 'versions.document_id')
            ->where('documents.organization_id', $organization->id)
            ->select('versions.storage_disk', 'versions.storage_path', 'versions.size_bytes')
            ->distinct();
        $byDisk = DB::query()->fromSub($objects, 'objects')
            ->select('storage_disk', DB::raw('SUM(size_bytes) as bytes'))
            ->groupBy('storage_disk')->pluck('bytes', 'storage_disk');
        $localBytes = (int) $byDisk->get(WorkspaceStorage::LOCAL, 0);

        return Inertia::render('Documents/Storage', [
            'activeStorage' => $storage->destination($organization) === WorkspaceStorage::LOCAL ? 'Local' : 'External',
            'localBytes' => $localBytes,
            'externalBytes' => (int) $byDisk->sum() - $localBytes,
            'usage' => $entitlements->usageSummary($organization),
            'byType' => $byType,
            'largestDocuments' => $largest,
        ]);
    }

    public function upload(Request $request, DocumentService $documentService): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $request->user()->hasPermissionIn($organization, 'documents.upload')) {
            abort(403);
        }

        $validated = $request->validate([
            'files' => ['required', 'array', 'min:1'],
            'files.*' => ['required', 'file', 'max:102400'],
            'folder_id' => ['nullable', 'uuid'],
            'description' => ['nullable', 'string', 'max:1000'],
        ]);

        $folderId = null;
        if (! empty($validated['folder_id'])) {
            $folder = Folder::where('organization_id', $organization->id)->findOrFail($validated['folder_id']);
            $folderId = $folder->id;
        }

        $uploadedCount = 0;
        try {
            foreach ($request->file('files') as $file) {
                $documentService->upload(
                    organization: $organization,
                    owner: $request->user(),
                    file: $file,
                    folderId: $folderId,
                    description: $validated['description'] ?? null
                );
                $uploadedCount++;
            }
        } catch (\RuntimeException $e) {
            return back()->with('error', $e->getMessage());
        }

        return back()->with('success', $uploadedCount === 1 ? 'File uploaded successfully.' : "{$uploadedCount} files uploaded successfully.");
    }

    public function createFolder(Request $request, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $request->user()->hasPermissionIn($organization, 'documents.upload')) {
            abort(403);
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'parent_id' => ['nullable', 'uuid'],
        ]);

        $parentId = null;
        if (! empty($validated['parent_id'])) {
            $parent = Folder::where('organization_id', $organization->id)->findOrFail($validated['parent_id']);
            $parentId = $parent->id;
        }

        $folder = Folder::create([
            'organization_id' => $organization->id,
            'parent_id' => $parentId,
            'owner_id' => $request->user()->id,
            'name' => $validated['name'],
        ]);

        $auditLogger->log('folder.created', $organization, $request->user(), $folder, ['name' => $folder->name]);

        return back()->with('success', "Folder \"{$folder->name}\" created.");
    }

    public function updateDocument(Request $request, Document $document, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->ensureTenantDocument($organization, $document);

        if (! $request->user()->hasPermissionIn($organization, 'documents.edit')) {
            abort(403);
        }

        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'max:255'],
            'folder_id' => ['sometimes', 'nullable', 'uuid'],
            'description' => ['sometimes', 'nullable', 'string', 'max:1000'],
            'is_starred' => ['sometimes', 'boolean'],
        ]);

        if (array_key_exists('folder_id', $validated) && $validated['folder_id'] !== null) {
            Folder::where('organization_id', $organization->id)->findOrFail($validated['folder_id']);
        }

        $document->update($validated);
        $auditLogger->log('document.updated', $organization, $request->user(), $document, $validated);

        return back()->with('success', 'Document updated.');
    }

    public function duplicate(Request $request, Document $document, DocumentService $documentService): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->ensureTenantDocument($organization, $document);

        if (! $request->user()->hasPermissionIn($organization, 'documents.upload')) {
            abort(403);
        }

        try {
            $documentService->duplicate($document, $request->user());
        } catch (\RuntimeException $e) {
            return back()->with('error', $e->getMessage());
        }

        return back()->with('success', 'Document duplicated.');
    }

    public function destroy(Request $request, Document $document, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->ensureTenantDocument($organization, $document);

        if (! $request->user()->hasPermissionIn($organization, 'documents.delete')) {
            abort(403);
        }

        $document->delete();
        $auditLogger->log('document.trashed', $organization, $request->user(), $document);

        return back()->with('success', 'Document moved to trash.');
    }

    public function restore(Request $request, string $id, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $document = Document::onlyTrashed()->where('organization_id', $organization->id)->findOrFail($id);

        if (! $request->user()->hasPermissionIn($organization, 'documents.delete')) {
            abort(403);
        }

        $document->restore();
        $auditLogger->log('document.restored', $organization, $request->user(), $document);

        return back()->with('success', 'Document restored from trash.');
    }

    public function forceDestroy(Request $request, string $id, DocumentService $documentService): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $document = Document::withTrashed()->where('organization_id', $organization->id)->findOrFail($id);

        if (! $request->user()->hasPermissionIn($organization, 'documents.delete')) {
            abort(403);
        }

        $documentService->permanentlyDelete($document, $request->user());

        return back()->with('success', 'Document permanently deleted and storage reclaimed.');
    }

    public function emptyTrash(Request $request, DocumentService $documentService): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $request->user()->hasPermissionIn($organization, 'documents.delete')) {
            abort(403);
        }

        $trashedDocs = Document::onlyTrashed()->where('organization_id', $organization->id)->get();
        $count = $trashedDocs->count();

        foreach ($trashedDocs as $doc) {
            $documentService->permanentlyDelete($doc, $request->user());
        }

        Folder::onlyTrashed()->where('organization_id', $organization->id)->forceDelete();

        return back()->with('success', $count === 0 ? 'Trash is already empty.' : "Permanently deleted {$count} document(s) and reclaimed storage.");
    }

    public function settings(Request $request, WorkspaceStorage $storage): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        return Inertia::render('Documents/Settings', [
            'externalAvailable' => $storage->allowsExternal($organization) && $storage->policy()['profile'] !== null,
            'activeStorage' => $storage->destination($organization) === WorkspaceStorage::LOCAL ? 'Local' : 'External',
            'settings' => array_merge([
                'storage_mode' => 'default',
                'retention_days' => 30,
                'default_share_allow_download' => true,
                'require_share_password' => false,
                'default_share_expiry_days' => 14,
            ], $organization->settings['documents'] ?? []),
        ]);
    }

    public function updateSettings(Request $request, AuditLogger $auditLogger, WorkspaceStorage $storage): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $request->user()->hasPermissionIn($organization, 'organization.manage')) {
            abort(403);
        }

        $validated = $request->validate([
            'storage_mode' => ['sometimes', 'required', 'in:default,local,external'],
            'retention_days' => ['required', 'integer', 'min:1', 'max:365'],
            'default_share_allow_download' => ['required', 'boolean'],
            'require_share_password' => ['required', 'boolean'],
            'default_share_expiry_days' => ['nullable', 'integer', 'min:1', 'max:365'],
        ]);

        $settings = $organization->settings ?? [];
        if (($validated['storage_mode'] ?? '') === 'external' && (! $storage->allowsExternal($organization) || ! $storage->policy()['profile'])) {
            return back()->withErrors(['storage_mode' => 'External storage requires an eligible plan and an active connection.']);
        }
        $validated['storage_mode'] ??= $settings['documents']['storage_mode'] ?? 'default';
        $settings['documents'] = $validated;
        $organization->update(['settings' => $settings]);

        $auditLogger->log('documents.settings_updated', $organization, $request->user(), $organization);

        return back()->with('success', 'Documents settings saved.');
    }

    public function destroyFolder(Request $request, Folder $folder, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        if ($folder->organization_id !== $organization->id) {
            abort(403);
        }

        if (! $request->user()->hasPermissionIn($organization, 'documents.delete')) {
            abort(403);
        }

        $folder->delete();
        $auditLogger->log('folder.trashed', $organization, $request->user(), $folder);

        return back()->with('success', 'Folder moved to trash.');
    }

    public function updateFolder(Request $request, Folder $folder, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        if ($folder->organization_id !== $organization->id || ! $request->user()->hasPermissionIn($organization, 'documents.edit')) {
            abort(403);
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
        ]);

        $folder->update($validated);
        $auditLogger->log('folder.renamed', $organization, $request->user(), $folder, $validated);

        return back()->with('success', "Folder renamed to \"{$folder->name}\".");
    }

    public function restoreFolder(Request $request, string $id, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $folder = Folder::onlyTrashed()->where('organization_id', $organization->id)->findOrFail($id);

        if (! $request->user()->hasPermissionIn($organization, 'documents.delete')) {
            abort(403);
        }

        $folder->restore();
        $auditLogger->log('folder.restored', $organization, $request->user(), $folder);

        return back()->with('success', "Folder \"{$folder->name}\" restored.");
    }

    public function attachTag(Request $request, Document $document): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->ensureTenantDocument($organization, $document);

        if (! $request->user()->hasPermissionIn($organization, 'documents.edit')) {
            abort(403);
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:50'],
            'color' => ['nullable', 'in:blue,purple,green,amber,red,default'],
        ]);

        $tag = Tag::firstOrCreate(
            ['organization_id' => $organization->id, 'name' => trim($validated['name'])],
            ['color' => $validated['color'] ?? 'blue']
        );

        $document->tags()->syncWithoutDetaching([$tag->id]);

        return back()->with('success', "Tag \"{$tag->name}\" added.");
    }

    public function detachTag(Request $request, Document $document, Tag $tag): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->ensureTenantDocument($organization, $document);

        if ($tag->organization_id !== $organization->id || ! $request->user()->hasPermissionIn($organization, 'documents.edit')) {
            abort(403);
        }

        $document->tags()->detach($tag->id);

        return back()->with('success', "Tag \"{$tag->name}\" removed.");
    }

    public function bulkAction(Request $request, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $validated = $request->validate([
            'action' => ['required', 'in:trash,move,star'],
            'document_ids' => ['required', 'array', 'min:1'],
            'document_ids.*' => ['uuid'],
            'folder_id' => ['nullable', 'uuid'],
        ]);

        $docs = Document::where('organization_id', $organization->id)
            ->whereIn('id', $validated['document_ids'])
            ->get();

        if ($validated['action'] === 'trash') {
            if (! $request->user()->hasPermissionIn($organization, 'documents.delete')) {
                abort(403);
            }
            foreach ($docs as $doc) {
                $doc->delete();
            }
            $auditLogger->log('document.bulk_trashed', $organization, $request->user(), null, ['count' => $docs->count()]);

            return back()->with('success', "{$docs->count()} document(s) moved to trash.");
        }

        if (! $request->user()->hasPermissionIn($organization, 'documents.edit')) {
            abort(403);
        }

        if ($validated['action'] === 'move') {
            $targetFolderId = $validated['folder_id'] ?? null;
            if ($targetFolderId) {
                Folder::where('organization_id', $organization->id)->findOrFail($targetFolderId);
            }
            Document::where('organization_id', $organization->id)
                ->whereIn('id', $docs->pluck('id'))
                ->update(['folder_id' => $targetFolderId]);

            return back()->with('success', "{$docs->count()} document(s) moved.");
        }

        Document::where('organization_id', $organization->id)
            ->whereIn('id', $docs->pluck('id'))
            ->update(['is_starred' => true]);

        return back()->with('success', "{$docs->count()} document(s) starred.");
    }

    public function download(
        Request $request,
        Document $document,
        DocumentStorageService $storage,
        DocumentService $documentService
    ): StreamedResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->ensureTenantDocument($organization, $document);

        $documentService->recordAccess($document, 'download', $request->user());

        return $storage->streamDownload($document->storage_disk, $document->storage_path, $document->name, $document->mime_type);
    }

    public function show(Request $request, Document $document, CollaboraWopiService $wopi): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->ensureTenantDocument($organization, $document);

        $document->load([
            'owner:id,name,email',
            'folder:id,name',
            'tags:id,name,color',
            'versions.uploader:id,name',
        ]);

        $isOffice = $wopi->isOfficeDocument($document);
        $mode = $request->query('mode') === 'edit' ? 'edit' : 'view';

        return Inertia::render('Documents/Viewer', [
            'document' => [
                'id' => $document->id,
                'name' => $document->name,
                'original_filename' => $document->original_filename,
                'mime_type' => $document->mime_type,
                'extension' => $document->extension,
                'size_bytes' => $document->size_bytes,
                'description' => $document->description,
                'current_version' => $document->current_version,
                'is_previewable' => $document->isPreviewable(),
                'is_office' => $isOffice,
                'source' => $document->source,
                'created_at' => $document->created_at?->toIso8601String(),
                'updated_at' => $document->updated_at?->toIso8601String(),
                'owner' => $document->owner?->only(['id', 'name', 'email']),
                'folder' => $document->folder?->only(['id', 'name']),
                'tags' => $document->tags->map->only(['id', 'name', 'color'])->values(),
                'versions' => $document->versions->map(fn (DocumentVersion $v) => [
                    'id' => $v->id,
                    'version_number' => $v->version_number,
                    'size_bytes' => $v->size_bytes,
                    'notes' => $v->notes,
                    'created_at' => $v->created_at?->toIso8601String(),
                    'uploader' => $v->uploader?->only(['name']),
                ])->values(),
            ],
            'collabora' => $isOffice ? $wopi->buildLaunchConfig($document, $request->user(), $mode) : null,
            'canEdit' => $request->user()->hasPermissionIn($organization, 'documents.edit'),
        ]);
    }

    public function preview(
        Request $request,
        Document $document,
        DocumentStorageService $storage,
        DocumentService $documentService
    ): StreamedResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->ensureTenantDocument($organization, $document);

        $documentService->recordAccess($document, 'preview', $request->user());

        return $storage->streamInline($document->storage_disk, $document->storage_path, $document->name, $document->mime_type);
    }

    public function officeViewer(
        Request $request,
        Document $document,
        CollaboraWopiService $wopi
    ): Response {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->ensureTenantDocument($organization, $document);

        if (! $wopi->isOfficeDocument($document)) {
            abort(400, 'Collabora Online only supports Word, Excel, PowerPoint, and OpenDocument files.');
        }

        $mode = $request->query('mode') === 'edit' ? 'edit' : 'view';
        $launch = $wopi->buildLaunchConfig($document, $request->user(), $mode);

        return Inertia::render('Documents/OfficeViewer', [
            'document' => $document->only([
                'id', 'name', 'extension', 'size_bytes', 'current_version', 'folder_id', 'updated_at',
            ]),
            'collabora' => $launch,
            'canEdit' => $request->user()->hasPermissionIn($organization, 'documents.edit'),
        ]);
    }

    public function uploadVersion(Request $request, Document $document, DocumentService $documentService): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->ensureTenantDocument($organization, $document);

        if (! $request->user()->hasPermissionIn($organization, 'documents.upload')) {
            abort(403);
        }

        $validated = $request->validate([
            'file' => ['required', 'file', 'max:102400'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        try {
            $documentService->uploadNewVersion($document, $request->user(), $request->file('file'), $validated['notes'] ?? null);
        } catch (\RuntimeException $e) {
            return back()->with('error', $e->getMessage());
        }

        return back()->with('success', 'New document version uploaded.');
    }

    public function restoreVersion(
        Request $request,
        Document $document,
        DocumentVersion $version,
        DocumentService $documentService
    ): RedirectResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->ensureTenantDocument($organization, $document);

        if ($version->document_id !== $document->id || ! $request->user()->hasPermissionIn($organization, 'documents.edit')) {
            abort(403);
        }

        $documentService->restoreVersion($document, $version, $request->user());

        return back()->with('success', "Restored version {$version->version_number}.");
    }

    private function ensureTenantDocument(Organization $organization, Document $document): void
    {
        if ($document->organization_id !== $organization->id) {
            abort(403, 'Document does not belong to the active organization.');
        }
    }
}
