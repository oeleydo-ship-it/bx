<?php

namespace App\Modules\FormBuilder\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\ClientPortal\Notifications\PortalEventNotification;
use App\Modules\Documents\Services\DocumentService;
use App\Modules\FormBuilder\Models\PortalForm;
use App\Modules\FormBuilder\Models\PortalFormSubmission;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Notification;
use Inertia\Inertia;
use Inertia\Response;

class PublicFormController extends Controller
{
    public function show(string $token): Response
    {
        $form = PortalForm::query()
            ->where('public_token', $token)
            ->where('is_public_enabled', true)
            ->where('is_active', true)
            ->with([
                'organization:id,name,logo_path,settings',
                'fields',
            ])
            ->firstOrFail();

        $brandColor = $form->settings['accent_color']
            ?? $form->organization->settings['client_portal']['portal_brand_color']
            ?? '#4F46E5';

        return Inertia::render('Portal/PublicForm', [
            'token' => $token,
            'form' => $form,
            'organization' => $form->organization->only(['id', 'name', 'logo_path']),
            'brandColor' => $brandColor,
        ]);
    }

    public function submit(
        Request $request,
        string $token,
        DocumentService $documentService
    ): RedirectResponse {
        $form = PortalForm::query()
            ->where('public_token', $token)
            ->where('is_public_enabled', true)
            ->where('is_active', true)
            ->with(['organization', 'creator', 'fields'])
            ->firstOrFail();

        $submitter = $request->validate([
            'submitter_name' => ['nullable', 'string', 'max:255'],
            'submitter_email' => ['nullable', 'email', 'max:255'],
        ]);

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
                                organization: $form->organization,
                                owner: $form->creator,
                                file: $file,
                                folderId: null,
                                source: 'form_builder',
                                sourceReferenceId: $form->id,
                                allowedExtensions: ! empty($allowedExts) ? $allowedExts : null,
                                maxSizeBytes: $maxMb * 1024 * 1024,
                                description: "Submitted via public form \"{$form->name}\" ({$field->label})",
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

        $submission = PortalFormSubmission::create([
            'portal_form_id' => $form->id,
            'organization_id' => $form->organization_id,
            'document_request_id' => null,
            'client_id' => null,
            'submitted_by_name' => $submitter['submitter_name'] ?? ($rawValues['full_name'] ?? 'Public Respondent'),
            'submitted_by_email' => $submitter['submitter_email'] ?? ($rawValues['email_address'] ?? null),
            'responses' => $responses,
            'submitted_at' => now(),
        ]);

        $formSettings = $form->organization->settings['forms'] ?? [];
        if (($formSettings['notify_on_submission'] ?? true) && $form->creator) {
            $recipients = collect(explode(',', (string) ($formSettings['notification_emails'] ?? '')))
                ->map(fn ($e) => trim($e))
                ->filter(fn ($e) => filter_var($e, FILTER_VALIDATE_EMAIL))
                ->values();

            if ($recipients->isEmpty()) {
                $recipients = collect([$form->creator->email]);
            }

            foreach ($recipients as $email) {
                Notification::route('mail', $email)->notify(new PortalEventNotification(
                    eventType: 'forms.submitted',
                    title: "New Form Submission: {$form->name}",
                    body: "{$submission->submitted_by_name} submitted \"{$form->name}\".",
                    actionUrl: url("/app/forms/submissions/{$submission->id}")
                ));
            }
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
}
