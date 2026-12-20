<?php

namespace App\Modules\Documents\Services;

use App\Core\Models\Organization;
use App\Core\Services\AuditLogger;
use App\Models\User;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Models\DocumentAccessLog;
use App\Modules\Documents\Models\DocumentShare;
use App\Modules\Documents\Models\DocumentVersion;
use App\Modules\Documents\Models\Folder;
use App\Shared\Storage\DocumentStorageService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class DocumentService
{
    public function __construct(
        private readonly DocumentStorageService $storage,
        private readonly AuditLogger $auditLogger
    ) {}

    /**
     * Check quota again under a row lock after the remote transfer, before committing metadata.
     *
     * @param  array{disk: string, path: string}  $object
     */
    private function commitUpload(Organization $organization, array $object, int $bytes, callable $persist): Document|DocumentVersion
    {
        try {
            return DB::transaction(function () use ($organization, $bytes, $persist): Document|DocumentVersion {
                $locked = Organization::whereKey($organization->id)->lockForUpdate()->firstOrFail();
                if (! $locked->hasStorageFor($bytes)) {
                    throw new \RuntimeException('Organization storage quota exceeded. Please upgrade your plan.');
                }
                $locked->increment('storage_used_bytes', $bytes);
                $result = $persist();
                $organization->storage_used_bytes = $locked->storage_used_bytes;
                $organization->syncOriginalAttribute('storage_used_bytes');

                return $result;
            });
        } catch (\Throwable $error) {
            $this->storage->deleteObject($object['disk'], $object['path']);
            throw $error;
        }
    }

    public function upload(
        Organization $organization,
        ?User $owner,
        UploadedFile $file,
        ?string $folderId = null,
        string $source = 'documents',
        ?string $sourceReferenceId = null,
        ?array $allowedExtensions = null,
        ?int $maxSizeBytes = null,
        ?string $description = null
    ): Document {
        $stored = $this->storage->storeUploadedFile($organization, $file, $allowedExtensions, $maxSizeBytes);

        return $this->commitUpload($organization, $stored, $stored['size_bytes'], function () use (
            $organization,
            $owner,
            $stored,
            $folderId,
            $source,
            $sourceReferenceId,
            $description
        ) {
            $extension = strtolower(pathinfo($stored['original_filename'], PATHINFO_EXTENSION));

            $document = Document::create([
                'organization_id' => $organization->id,
                'folder_id' => $folderId,
                'owner_id' => $owner?->id,
                'name' => $stored['original_filename'],
                'original_filename' => $stored['original_filename'],
                'mime_type' => $stored['mime_type'],
                'extension' => $extension,
                'size_bytes' => $stored['size_bytes'],
                'storage_disk' => $stored['disk'],
                'storage_path' => $stored['path'],
                'checksum_sha256' => $stored['checksum_sha256'],
                'scan_status' => $stored['scan_status'],
                'description' => $description,
                'source' => $source,
                'source_reference_id' => $sourceReferenceId,
                'current_version' => 1,
                'last_accessed_at' => now(),
            ]);

            DocumentVersion::create([
                'document_id' => $document->id,
                'version_number' => 1,
                'uploaded_by' => $owner?->id,
                'storage_disk' => $stored['disk'],
                'storage_path' => $stored['path'],
                'mime_type' => $stored['mime_type'],
                'size_bytes' => $stored['size_bytes'],
                'checksum_sha256' => $stored['checksum_sha256'],
                'notes' => 'Initial upload',
                'created_at' => now(),
            ]);

            $this->auditLogger->log(
                action: 'document.uploaded',
                organization: $organization,
                user: $owner,
                auditable: $document,
                metadata: [
                    'name' => $document->name,
                    'size_bytes' => $document->size_bytes,
                    'source' => $source,
                ]
            );

            return $document;
        });
    }

    public function uploadNewVersion(
        Document $document,
        User $uploader,
        UploadedFile $file,
        ?string $notes = null
    ): DocumentVersion {
        $organization = $document->organization;
        $stored = $this->storage->storeUploadedFile($organization, $file);

        return $this->commitUpload($organization, $stored, $stored['size_bytes'], function () use ($document, $uploader, $stored, $notes, $organization) {
            $nextVersion = $document->current_version + 1;

            $version = DocumentVersion::create([
                'document_id' => $document->id,
                'version_number' => $nextVersion,
                'uploaded_by' => $uploader->id,
                'storage_disk' => $stored['disk'],
                'storage_path' => $stored['path'],
                'mime_type' => $stored['mime_type'],
                'size_bytes' => $stored['size_bytes'],
                'checksum_sha256' => $stored['checksum_sha256'],
                'notes' => $notes,
                'created_at' => now(),
            ]);

            $document->update([
                'mime_type' => $stored['mime_type'],
                'extension' => strtolower(pathinfo($stored['original_filename'], PATHINFO_EXTENSION)),
                'size_bytes' => $stored['size_bytes'],
                'storage_disk' => $stored['disk'],
                'storage_path' => $stored['path'],
                'checksum_sha256' => $stored['checksum_sha256'],
                'current_version' => $nextVersion,
            ]);

            $this->auditLogger->log(
                action: 'document.version_uploaded',
                organization: $organization,
                user: $uploader,
                auditable: $document,
                metadata: ['version' => $nextVersion, 'notes' => $notes]
            );

            return $version;
        });
    }

    public function restoreVersion(Document $document, DocumentVersion $version, User $actor): DocumentVersion
    {
        return DB::transaction(function () use ($document, $version, $actor) {
            $nextVersion = $document->current_version + 1;

            $restored = DocumentVersion::create([
                'document_id' => $document->id,
                'version_number' => $nextVersion,
                'uploaded_by' => $actor->id,
                'storage_disk' => $version->storage_disk,
                'storage_path' => $version->storage_path,
                'mime_type' => $version->mime_type,
                'size_bytes' => $version->size_bytes,
                'checksum_sha256' => $version->checksum_sha256,
                'notes' => "Restored from version {$version->version_number}",
                'created_at' => now(),
            ]);

            $document->update([
                'mime_type' => $version->mime_type,
                'size_bytes' => $version->size_bytes,
                'storage_disk' => $version->storage_disk,
                'storage_path' => $version->storage_path,
                'checksum_sha256' => $version->checksum_sha256,
                'current_version' => $nextVersion,
            ]);

            $this->auditLogger->log(
                action: 'document.version_restored',
                organization: $document->organization,
                user: $actor,
                auditable: $document,
                metadata: ['restored_from' => $version->version_number, 'new_version' => $nextVersion]
            );

            return $restored;
        });
    }

    public function duplicate(Document $document, User $actor): Document
    {
        $organization = $document->organization;
        if (! $organization->hasStorageFor($document->size_bytes)) {
            throw new \RuntimeException('Organization storage quota exceeded.');
        }

        $copy = $this->storage->duplicateStoredFile(
            $organization,
            $document->storage_disk,
            $document->storage_path,
            $document->extension
        );

        return $this->commitUpload($organization, $copy, $document->size_bytes, function () use ($document, $organization, $actor, $copy) {
            $baseName = pathinfo($document->name, PATHINFO_FILENAME);
            $newName = "{$baseName} (Copy).{$document->extension}";

            $clone = Document::create([
                'organization_id' => $organization->id,
                'folder_id' => $document->folder_id,
                'owner_id' => $actor->id,
                'name' => $newName,
                'original_filename' => $newName,
                'mime_type' => $document->mime_type,
                'extension' => $document->extension,
                'size_bytes' => $document->size_bytes,
                'storage_disk' => $copy['disk'],
                'storage_path' => $copy['path'],
                'checksum_sha256' => $document->checksum_sha256,
                'scan_status' => 'clean',
                'description' => $document->description,
                'source' => 'documents',
                'current_version' => 1,
                'last_accessed_at' => now(),
            ]);

            DocumentVersion::create([
                'document_id' => $clone->id,
                'version_number' => 1,
                'uploaded_by' => $actor->id,
                'storage_disk' => $copy['disk'],
                'storage_path' => $copy['path'],
                'mime_type' => $document->mime_type,
                'size_bytes' => $document->size_bytes,
                'checksum_sha256' => $document->checksum_sha256,
                'notes' => "Duplicated from {$document->name}",
                'created_at' => now(),
            ]);

            $this->auditLogger->log('document.duplicated', $organization, $actor, $clone, [
                'source_document_id' => $document->id,
            ]);

            return $clone;
        });
    }

    public function permanentlyDelete(Document $document, User $actor): void
    {
        $organization = $document->organization;

        DB::transaction(function () use ($document, $organization, $actor) {
            $organization = Organization::whereKey($organization->id)->lockForUpdate()->firstOrFail();
            $versions = $document->versions()->get();
            $uniquePaths = $versions->unique(fn (DocumentVersion $version): string => $version->storage_disk.'/'.$version->storage_path);
            $totalReclaimed = 0;

            foreach ($uniquePaths as $ver) {
                $this->storage->deleteObject($ver->storage_disk, $ver->storage_path);
                $totalReclaimed += $ver->size_bytes;
            }

            if ($uniquePaths->isEmpty()) {
                $this->storage->deleteObject($document->storage_disk, $document->storage_path);
                $totalReclaimed = $document->size_bytes;
            }

            $documentName = $document->name;
            $document->forceDelete();

            $newUsed = max(0, $organization->storage_used_bytes - $totalReclaimed);
            $organization->update(['storage_used_bytes' => $newUsed]);

            $this->auditLogger->log('document.permanently_deleted', $organization, $actor, null, [
                'name' => $documentName,
                'reclaimed_bytes' => $totalReclaimed,
            ]);
        });
    }

    public function createShare(Document $document, User $creator, array $data): array
    {
        $plainToken = null;
        $tokenHash = null;

        if (empty($data['shared_with_user_id'])) {
            $plainToken = Str::random(48);
            $tokenHash = hash('sha256', $plainToken);
        }

        $share = DocumentShare::create([
            'document_id' => $document->id,
            'organization_id' => $document->organization_id,
            'created_by' => $creator->id,
            'shared_with_user_id' => $data['shared_with_user_id'] ?? null,
            'token_hash' => $tokenHash,
            'password_hash' => ! empty($data['password']) ? Hash::make($data['password']) : null,
            'permission' => $data['permission'] ?? 'view',
            'allow_download' => $data['allow_download'] ?? true,
            'expires_at' => ! empty($data['expires_at']) ? $data['expires_at'] : null,
        ]);

        $this->auditLogger->log('document.shared', $document->organization, $creator, $document, [
            'share_id' => $share->id,
            'type' => $plainToken ? 'external_link' : 'internal_user',
            'shared_with_user_id' => $share->shared_with_user_id,
        ]);

        return [
            'share' => $share,
            'url' => $plainToken ? url("/s/{$plainToken}") : null,
        ];
    }

    public function recordAccess(Document $document, string $action, ?User $user = null, ?DocumentShare $share = null): void
    {
        DocumentAccessLog::create([
            'document_id' => $document->id,
            'user_id' => $user?->id,
            'share_id' => $share?->id,
            'action' => $action,
            'ip_address' => request()?->ip(),
            'created_at' => now(),
        ]);

        $document->update(['last_accessed_at' => now()]);
    }

    public function ensureClientFolder(Organization $organization, User $owner, string $clientId, string $clientName): Folder
    {
        $root = Folder::firstOrCreate(
            [
                'organization_id' => $organization->id,
                'parent_id' => null,
                'source' => 'client_portal_root',
            ],
            [
                'owner_id' => $owner->id,
                'name' => 'Client Portal Collections',
            ]
        );

        return Folder::firstOrCreate(
            [
                'organization_id' => $organization->id,
                'source' => 'client_portal',
                'source_reference_id' => $clientId,
            ],
            [
                'parent_id' => $root->id,
                'owner_id' => $owner->id,
                'name' => $clientName,
            ]
        );
    }
}
