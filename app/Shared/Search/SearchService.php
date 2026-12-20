<?php

namespace App\Shared\Search;

use App\Core\Models\Organization;
use App\Core\Services\EntitlementService;
use App\Models\User;
use App\Modules\ClientPortal\Models\Client;
use App\Modules\ClientPortal\Models\DocumentRequest;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Models\Folder;

class SearchService
{
    public function __construct(
        private readonly EntitlementService $entitlements
    ) {}

    /**
     * Scoped cross-application search across Documents, Folders, Clients, and Document Requests.
     * Designed for seamless upgrade to full-text search drivers (PostgreSQL FTS / Meilisearch).
     */
    public function search(Organization $organization, User $user, string $query): array
    {
        $term = trim($query);
        if ($term === '') {
            return [
                'documents' => [],
                'folders' => [],
                'clients' => [],
                'requests' => [],
            ];
        }

        $documents = [];
        $folders = [];
        if (
            $this->entitlements->hasEntitlement($organization, 'app.documents')
            && $user->hasPermissionIn($organization, 'documents.view')
        ) {
            $documents = Document::where('organization_id', $organization->id)
                ->with(['folder:id,name', 'tags:id,name'])
                ->where(function ($q) use ($term) {
                    $q->where('name', 'like', "%{$term}%")
                        ->orWhere('description', 'like', "%{$term}%")
                        ->orWhereHas('tags', fn ($t) => $t->where('name', 'like', "%{$term}%"));
                })
                ->latest('updated_at')
                ->limit(15)
                ->get(['id', 'name', 'extension', 'size_bytes', 'folder_id', 'source', 'updated_at']);

            $folders = Folder::where('organization_id', $organization->id)
                ->where('name', 'like', "%{$term}%")
                ->withCount('documents')
                ->orderBy('name')
                ->limit(10)
                ->get(['id', 'name', 'source']);
        }

        $clients = [];
        $requests = [];
        if (
            $this->entitlements->hasEntitlement($organization, 'app.client-portal')
            && $user->hasPermissionIn($organization, 'clients.view')
        ) {
            $clients = Client::where('organization_id', $organization->id)
                ->where(function ($q) use ($term) {
                    $q->where('name', 'like', "%{$term}%")
                        ->orWhere('email', 'like', "%{$term}%")
                        ->orWhere('company_name', 'like', "%{$term}%");
                })
                ->limit(10)
                ->get(['id', 'name', 'email', 'company_name', 'status']);

            $requests = DocumentRequest::where('organization_id', $organization->id)
                ->with('client:id,name')
                ->where(function ($q) use ($term) {
                    $q->where('title', 'like', "%{$term}%")
                        ->orWhere('description', 'like', "%{$term}%")
                        ->orWhereHas('client', fn ($c) => $c->where('name', 'like', "%{$term}%"));
                })
                ->latest()
                ->limit(10)
                ->get(['id', 'client_id', 'title', 'status', 'due_date']);
        }

        return [
            'documents' => $documents,
            'folders' => $folders,
            'clients' => $clients,
            'requests' => $requests,
        ];
    }
}
