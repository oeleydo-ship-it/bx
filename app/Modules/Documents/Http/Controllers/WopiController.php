<?php

namespace App\Modules\Documents\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Services\CollaboraWopiService;
use App\Modules\Documents\Services\DocumentService;
use App\Shared\Storage\DocumentStorageService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

class WopiController extends Controller
{
    /**
     * WOPI CheckFileInfo: GET /wopi/files/{document}?access_token=...
     */
    public function checkFileInfo(
        Request $request,
        Document $document,
        CollaboraWopiService $wopi
    ): JsonResponse {
        $payload = $wopi->validateToken((string) $request->query('access_token', ''), $document);
        if (! $payload) {
            return response()->json(['error' => 'Invalid or expired WOPI access token.'], 401);
        }

        return response()->json([
            'BaseFileName' => $document->name,
            'Size' => $document->size_bytes,
            'OwnerId' => (string) ($document->owner_id ?? '0'),
            'UserId' => (string) $payload['user_id'],
            'UserFriendlyName' => $payload['user_name'],
            'Version' => (string) $document->current_version,
            'LastModifiedTime' => $document->updated_at?->toIso8601String() ?? now()->toIso8601String(),
            'UserCanWrite' => (bool) $payload['can_write'],
            'SupportsUpdate' => true,
            'UserCanNotWriteRelative' => true,
            'SupportsLocks' => false,
            'DisablePrint' => false,
            'DisableExport' => false,
            'DisableCopy' => false,
            'PostMessageOrigin' => rtrim((string) config('app.url'), '/'),
        ]);
    }

    /**
     * WOPI GetFile: GET /wopi/files/{document}/contents?access_token=...
     */
    public function getFile(
        Request $request,
        Document $document,
        CollaboraWopiService $wopi,
        DocumentStorageService $storage,
        DocumentService $documentService
    ): StreamedResponse|JsonResponse {
        $payload = $wopi->validateToken((string) $request->query('access_token', ''), $document);
        if (! $payload) {
            return response()->json(['error' => 'Invalid or expired WOPI access token.'], 401);
        }

        $user = User::find($payload['user_id']);
        $documentService->recordAccess($document, 'collabora_view', $user);

        return $storage->streamInline(
            $document->storage_disk,
            $document->storage_path,
            $document->name,
            $document->mime_type
        );
    }

    /**
     * WOPI PutFile: POST /wopi/files/{document}/contents?access_token=...
     * Saves edits from Collabora Online directly as a new DocumentVersion!
     */
    public function putFile(
        Request $request,
        Document $document,
        CollaboraWopiService $wopi,
        DocumentService $documentService
    ): JsonResponse {
        $payload = $wopi->validateToken((string) $request->query('access_token', ''), $document);
        if (! $payload) {
            return response()->json(['error' => 'Invalid or expired WOPI access token.'], 401);
        }

        if (! $payload['can_write']) {
            return response()->json(['error' => 'Write access is not permitted for this session.'], 403);
        }

        $user = User::find($payload['user_id']);
        if (! $user) {
            return response()->json(['error' => 'User not found.'], 401);
        }

        $rawContent = $request->getContent();
        if ($rawContent === '') {
            return response()->json(['error' => 'Empty file payload.'], 400);
        }

        $tmpDir = storage_path('app/private/tmp');
        File::ensureDirectoryExists($tmpDir);
        $tmpPath = $tmpDir.DIRECTORY_SEPARATOR.'wopi_put_'.Str::uuid().'.'.($document->extension ?: 'bin');

        file_put_contents($tmpPath, $rawContent);

        try {
            $uploaded = new UploadedFile(
                path: $tmpPath,
                originalName: $document->name,
                mimeType: $document->mime_type,
                error: UPLOAD_ERR_OK,
                test: true
            );

            $version = $documentService->uploadNewVersion(
                $document,
                $user,
                $uploaded,
                'Edited online via Collabora Online'
            );

            return response()->json([
                'LastModifiedTime' => $document->fresh()->updated_at?->toIso8601String() ?? now()->toIso8601String(),
                'Version' => (string) $version->version_number,
            ]);
        } catch (\Throwable $e) {
            return response()->json(['error' => $e->getMessage()], 500);
        } finally {
            @unlink($tmpPath);
        }
    }
}
