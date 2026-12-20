<?php

namespace App\Modules\ClientPortal\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\ClientPortal\Models\ClientAccessToken;
use App\Modules\ClientPortal\Models\DocumentRequestItem;
use App\Modules\ClientPortal\Notifications\PortalEventNotification;
use App\Modules\ClientPortal\Services\DocumentRequestService;
use App\Modules\Documents\Services\DocumentService;
use App\Modules\FormBuilder\Models\PortalFormSubmission;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Inertia\Inertia;
use Inertia\Response;

class ExternalPortalController extends Controller
{
    public function show(string $token): Response
    {
        $access = $this->resolveValidToken($token);
        $access->update(['last_used_at' => now()]);

        $requiresOtp = $access->otp_required && ! session("portal_otp_verified_{$access->id}");

        $docRequest = $access->request->load([
            'organization:id,name,logo_path,settings',
            'client:id,name,email',
            'items.submissions' => fn ($q) => $q->with(['document:id,name,size_bytes,extension', 'reviews' => fn ($r) => $r->latest('created_at')->limit(1)]),
            'portalForm.fields',
            'formSubmissions' => fn ($q) => $q->latest('submitted_at')->limit(1),
        ]);

        $brandColor = $docRequest->organization->settings['client_portal']['portal_brand_color']
            ?? $docRequest->organization->settings['portal_brand_color']
            ?? '#7C3AED';

        $portalTheme = $docRequest->portal_theme
            ?? $docRequest->organization->settings['client_portal']['portal_theme']
            ?? 'step_by_step';

        return Inertia::render('Portal/Upload', [
            'token' => $token,
            'requiresOtp' => $requiresOtp,
            'brandColor' => $brandColor,
            'portalTheme' => $portalTheme,
            'organization' => $docRequest->organization->only(['id', 'name', 'logo_path']),
            'client' => $docRequest->client,
            'documentRequest' => $requiresOtp ? [
                'id' => $docRequest->id,
                'title' => $docRequest->title,
                'status' => $docRequest->status,
            ] : $docRequest,
        ]);
    }

    public function sendOtp(string $token): RedirectResponse
    {
        $access = $this->resolveValidToken($token);
        $code = (string) random_int(100000, 999999);

        $access->update([
            'otp_code_hash' => Hash::make($code),
            'otp_expires_at' => now()->addMinutes(15),
        ]);

        Notification::route('mail', $access->client->email)->notify(new PortalEventNotification(
            eventType: 'client_portal.otp',
            title: "Your Verification Code: {$code}",
            body: "Use verification code {$code} to access the document upload portal for {$access->organization->name}. This code expires in 15 minutes."
        ));

        return back()->with('success', 'A 6-digit verification code has been sent to your email.');
    }

    public function verifyOtp(Request $request, string $token): RedirectResponse
    {
        $access = $this->resolveValidToken($token);
        $request->validate(['code' => ['required', 'string', 'size:6']]);

        if (
            ! $access->otp_code_hash
            || ! $access->otp_expires_at
            || $access->otp_expires_at->isPast()
            || ! Hash::check($request->string('code'), $access->otp_code_hash)
        ) {
            return back()->withErrors(['code' => 'Invalid or expired verification code.']);
        }

        session(["portal_otp_verified_{$access->id}" => true]);

        return back()->with('success', 'Email verified.');
    }

    public function upload(
        Request $request,
        string $token,
        DocumentRequestItem $item,
        DocumentRequestService $service
    ): RedirectResponse {
        $access = $this->resolveValidToken($token);

        if ($access->otp_required && ! session("portal_otp_verified_{$access->id}")) {
            abort(403, 'OTP verification required.');
        }

        if ($item->document_request_id !== $access->document_request_id) {
            abort(403, 'Item does not belong to this request.');
        }

        $request->validate([
            'file' => ['required', 'file', 'max:102400'],
        ]);

        try {
            $service->handleClientUpload(
                request: $access->request,
                item: $item,
                file: $request->file('file'),
                uploaderName: $access->client->name,
                uploaderEmail: $access->client->email
            );
        } catch (\RuntimeException $e) {
            return back()->with('error', $e->getMessage());
        }

        return back()->with('success', "\"{$item->name}\" uploaded successfully.");
    }

    public function submitForm(
        Request $request,
        string $token,
        DocumentService $documentService
    ): RedirectResponse {
        $access = $this->resolveValidToken($token);

        if ($access->otp_required && ! session("portal_otp_verified_{$access->id}")) {
            abort(403, 'OTP verification required.');
        }

        $docRequest = $access->request->load(['organization', 'client', 'creator', 'portalForm.fields']);
        $form = $docRequest->portalForm;

        if (! $form) {
            abort(404, 'No form is attached to this collection request.');
        }

        $rawValues = $request->input('values', []);
        if (! is_array($rawValues)) {
            $rawValues = [];
        }

        $responses = [];
        $errors = [];

        foreach ($form->fields as $field) {
            if (in_array($field->type, ['heading', 'divider'], true)) {
                continue;
            }

            if (! $this->isFieldVisible($field->conditional_logic, $rawValues)) {
                continue;
            }

            $key = $field->field_key;

            if ($field->type === 'file_upload') {
                $uploaded = $request->file("files.{$key}");
                $files = is_array($uploaded) ? $uploaded : ($uploaded ? [$uploaded] : []);
                $config = $field->upload_config ?? [];
                $maxMb = (int) ($config['max_file_size_mb'] ?? 25);
                $allowedExts = array_values(array_filter(array_map('strtolower', (array) ($config['allowed_extensions'] ?? []))));
                $maxFiles = (int) ($config['max_files'] ?? 5);

                if ($field->is_required && count($files) === 0) {
                    $errors["files.{$key}"] = "{$field->label} requires at least one file.";

                    continue;
                }

                if (count($files) > $maxFiles && ($config['allow_multiple'] ?? false)) {
                    $errors["files.{$key}"] = "{$field->label} allows at most {$maxFiles} files.";

                    continue;
                }

                if (count($files) > 0) {
                    $folderId = $docRequest->client->documents_folder_id;
                    if (! $folderId && $docRequest->creator) {
                        $folder = $documentService->ensureClientFolder(
                            $docRequest->organization,
                            $docRequest->creator,
                            $docRequest->client->id,
                            $docRequest->client->name
                        );
                        $docRequest->client->update(['documents_folder_id' => $folder->id]);
                        $folderId = $folder->id;
                    }

                    $storedDocs = [];
                    foreach ($files as $file) {
                        $ext = strtolower($file->getClientOriginalExtension());
                        if (! empty($allowedExts) && ! in_array($ext, $allowedExts, true)) {
                            $errors["files.{$key}"] = "File type .{$ext} is not allowed for {$field->label}.";

                            continue 2;
                        }

                        if ($file->getSize() > $maxMb * 1024 * 1024) {
                            $errors["files.{$key}"] = "File exceeds the {$maxMb} MB limit for {$field->label}.";

                            continue 2;
                        }

                        try {
                            $doc = $documentService->upload(
                                organization: $docRequest->organization,
                                owner: $docRequest->creator,
                                file: $file,
                                folderId: ($config['save_to_client_folder'] ?? true) ? $folderId : null,
                                source: 'client_portal',
                                sourceReferenceId: $docRequest->id,
                                allowedExtensions: ! empty($allowedExts) ? $allowedExts : null,
                                maxSizeBytes: $maxMb * 1024 * 1024,
                                description: "Submitted via form \"{$form->name}\" ({$field->label}) by {$access->client->name}",
                            );
                        } catch (\RuntimeException $e) {
                            $errors["files.{$key}"] = $e->getMessage();

                            continue 2;
                        }

                        $storedDocs[] = [
                            'document_id' => $doc->id,
                            'name' => $doc->name,
                            'size_bytes' => $doc->size_bytes,
                            'extension' => $doc->extension,
                        ];
                    }

                    $responses[$key] = $storedDocs;
                } else {
                    $responses[$key] = [];
                }

                continue;
            }

            $value = $rawValues[$key] ?? null;
            $isEmpty = $value === null || $value === '' || (is_array($value) && count($value) === 0) || ($field->type === 'toggle' && $field->is_required && ! filter_var($value, FILTER_VALIDATE_BOOLEAN));

            if ($field->is_required && $isEmpty) {
                $errors["values.{$key}"] = $field->validation_rules['custom_error'] ?? "{$field->label} is required.";

                continue;
            }

            if (! $isEmpty && is_string($value)) {
                $rules = $field->validation_rules ?? [];
                if ($field->type === 'email' && ! filter_var($value, FILTER_VALIDATE_EMAIL)) {
                    $errors["values.{$key}"] = "{$field->label} must be a valid email address.";

                    continue;
                }
                if ($field->type === 'url' && ! filter_var($value, FILTER_VALIDATE_URL)) {
                    $errors["values.{$key}"] = "{$field->label} must be a valid URL.";

                    continue;
                }
                if (! empty($rules['min_length']) && mb_strlen($value) < (int) $rules['min_length']) {
                    $errors["values.{$key}"] = "{$field->label} must be at least {$rules['min_length']} characters.";

                    continue;
                }
                if (! empty($rules['max_length']) && mb_strlen($value) > (int) $rules['max_length']) {
                    $errors["values.{$key}"] = "{$field->label} must be at most {$rules['max_length']} characters.";

                    continue;
                }
                if (! empty($rules['pattern']) && @preg_match("/{$rules['pattern']}/", $value) !== 1) {
                    $errors["values.{$key}"] = $rules['custom_error'] ?? "{$field->label} format is invalid.";

                    continue;
                }
            }

            $responses[$key] = $value;
        }

        if (! empty($errors)) {
            return back()->withErrors($errors)->withInput();
        }

        PortalFormSubmission::create([
            'portal_form_id' => $form->id,
            'organization_id' => $docRequest->organization_id,
            'document_request_id' => $docRequest->id,
            'client_id' => $docRequest->client_id,
            'submitted_by_name' => $access->client->name,
            'submitted_by_email' => $access->client->email,
            'responses' => $responses,
            'submitted_at' => now(),
        ]);

        if (in_array($docRequest->status, ['draft', 'sent'], true)) {
            $docRequest->update(['status' => $docRequest->items()->count() > 0 ? 'in_progress' : 'submitted']);
        }

        return back()->with('success', $form->success_message ?: 'Form submitted successfully.');
    }

    private function isFieldVisible(?array $logic, array $values): bool
    {
        if (empty($logic) || empty($logic['enabled']) || empty($logic['field_key'])) {
            return true;
        }

        $targetVal = $values[$logic['field_key']] ?? null;
        $expected = $logic['value'] ?? '';
        $operator = $logic['operator'] ?? 'equals';

        return match ($operator) {
            'not_equals' => (string) $targetVal !== (string) $expected,
            'contains' => is_string($targetVal) && str_contains(strtolower($targetVal), strtolower((string) $expected)),
            'not_empty' => $targetVal !== null && $targetVal !== '' && (! is_array($targetVal) || count($targetVal) > 0),
            default => is_array($targetVal) ? in_array($expected, $targetVal, true) : (string) $targetVal === (string) $expected,
        };
    }

    private function resolveValidToken(string $token): ClientAccessToken
    {
        $access = ClientAccessToken::with(['organization', 'client', 'request'])
            ->where('token_hash', hash('sha256', $token))
            ->firstOrFail();

        if (! $access->isValid() || ! $access->request) {
            abort(410, 'This upload portal link has expired or been revoked.');
        }

        return $access;
    }
}
