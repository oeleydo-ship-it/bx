<?php

namespace App\Modules\Documents\Http\Controllers;

use App\Core\Models\Organization;
use App\Core\Services\EntitlementService;
use App\Http\Controllers\Controller;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Models\DocumentShare;
use App\Modules\Documents\Services\DocumentService;
use App\Shared\Storage\DocumentStorageService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class DocumentShareController extends Controller
{
    public function store(Request $request, Document $document, DocumentService $documentService, EntitlementService $entitlements): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        if ($document->organization_id !== $organization->id || ! $request->user()->hasPermissionIn($organization, 'documents.share')) {
            abort(403);
        }

        $validated = $request->validate([
            'shared_with_user_id' => ['nullable', 'exists:users,id'],
            'permission' => ['nullable', 'in:view,edit'],
            'allow_download' => ['nullable', 'boolean'],
            'password' => ['nullable', 'string', 'min:4', 'max:64'],
            'expires_at' => ['nullable', 'date', 'after:now'],
        ]);

        if (! empty($validated['shared_with_user_id'])) {
            $isMember = $organization->members()->where('user_id', $validated['shared_with_user_id'])->exists();
            if (! $isMember) {
                abort(403, 'Target user is not a member of this organization.');
            }
        } elseif ($quotaReason = $entitlements->quotaBlockReason($organization, 'sharing.external')) {
            return back()->with('error', $quotaReason);
        }

        $result = $documentService->createShare($document, $request->user(), $validated);

        $msg = $result['url']
            ? "Secure share link created: {$result['url']}"
            : 'Document shared with team member.';

        return back()->with('success', $msg);
    }

    public function revoke(Request $request, DocumentShare $share): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        if ($share->organization_id !== $organization->id || ! $request->user()->hasPermissionIn($organization, 'documents.share')) {
            abort(403);
        }

        $share->update(['revoked_at' => now()]);

        return back()->with('success', 'Share access revoked.');
    }

    public function showPublic(Request $request, string $token, DocumentService $documentService): Response
    {
        $share = $this->resolveActiveShare($token);
        $requiresPassword = $share->password_hash !== null && ! session("share_unlocked_{$share->id}");

        if (! $requiresPassword) {
            $documentService->recordAccess($share->document, 'public_view', null, $share);
        }

        return Inertia::render('Documents/PublicShare', [
            'token' => $token,
            'requiresPassword' => $requiresPassword,
            'organizationName' => $share->organization->name,
            'allowDownload' => $share->allow_download,
            'expiresAt' => $share->expires_at,
            'document' => $requiresPassword ? null : [
                'id' => $share->document->id,
                'name' => $share->document->name,
                'mime_type' => $share->document->mime_type,
                'extension' => $share->document->extension,
                'size_bytes' => $share->document->size_bytes,
                'is_previewable' => $share->document->isPreviewable(),
            ],
        ]);
    }

    public function unlockPublic(Request $request, string $token): RedirectResponse
    {
        $share = $this->resolveActiveShare($token);
        $request->validate(['password' => ['required', 'string']]);

        if (! Hash::check($request->string('password'), (string) $share->password_hash)) {
            return back()->withErrors(['password' => 'Incorrect share password.']);
        }

        session(["share_unlocked_{$share->id}" => true]);

        return back();
    }

    public function previewPublic(
        string $token,
        DocumentStorageService $storage,
        DocumentService $documentService
    ): StreamedResponse {
        $share = $this->resolveUnlockedShare($token);
        $documentService->recordAccess($share->document, 'public_preview', null, $share);

        return $storage->streamInline(
            $share->document->storage_disk,
            $share->document->storage_path,
            $share->document->name,
            $share->document->mime_type
        );
    }

    public function downloadPublic(
        string $token,
        DocumentStorageService $storage,
        DocumentService $documentService
    ): StreamedResponse {
        $share = $this->resolveUnlockedShare($token);
        if (! $share->allow_download) {
            abort(403, 'Downloads are disabled for this shared link.');
        }

        $documentService->recordAccess($share->document, 'public_download', null, $share);

        return $storage->streamDownload(
            $share->document->storage_disk,
            $share->document->storage_path,
            $share->document->name,
            $share->document->mime_type
        );
    }

    private function resolveActiveShare(string $token): DocumentShare
    {
        $share = DocumentShare::with(['document', 'organization'])
            ->where('token_hash', hash('sha256', $token))
            ->firstOrFail();

        if (! $share->isActive() || ! $share->document) {
            abort(410, 'This share link has expired or been revoked.');
        }

        return $share;
    }

    private function resolveUnlockedShare(string $token): DocumentShare
    {
        $share = $this->resolveActiveShare($token);
        if ($share->password_hash !== null && ! session("share_unlocked_{$share->id}")) {
            abort(403, 'Password verification required.');
        }

        return $share;
    }
}
