<?php

namespace App\Modules\FormBuilder\Http\Controllers;

use App\Core\Models\Organization;
use App\Core\Services\EntitlementService;
use App\Http\Controllers\Controller;
use App\Modules\FormBuilder\Models\PortalForm;
use App\Modules\FormBuilder\Models\PortalFormField;
use App\Modules\FormBuilder\Models\PortalFormSubmission;
use App\Modules\FormBuilder\Models\PortalFormTemplate;
use App\Modules\FormBuilder\Services\FormSubmissionExportService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;

class FormBuilderController extends Controller
{
    public function overview(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $totalForms = PortalForm::where('organization_id', $organization->id)->count();
        $publishedForms = PortalForm::where('organization_id', $organization->id)
            ->where('status', PortalForm::STATUS_PUBLISHED)
            ->count();
        $totalSubmissions = PortalFormSubmission::where('organization_id', $organization->id)->count();
        $publicForms = PortalForm::where('organization_id', $organization->id)
            ->where('is_public_enabled', true)
            ->count();

        $recentForms = PortalForm::where('organization_id', $organization->id)
            ->withCount(['fields', 'submissions'])
            ->latest('updated_at')
            ->limit(5)
            ->get();

        $recentSubmissions = PortalFormSubmission::where('organization_id', $organization->id)
            ->with(['form:id,name', 'documentRequest:id,title', 'client:id,name'])
            ->latest('submitted_at')
            ->limit(5)
            ->get();

        return Inertia::render('ClientPortal/FormBuilder/Overview', [
            'stats' => [
                'total_forms' => $totalForms,
                'published_forms' => $publishedForms,
                'total_submissions' => $totalSubmissions,
                'public_forms' => $publicForms,
            ],
            'recentForms' => $recentForms,
            'recentSubmissions' => $recentSubmissions,
        ]);
    }

    public function templates(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $customTemplates = PortalFormTemplate::query()
            ->where('organization_id', $organization->id)
            ->with('creator:id,name')
            ->latest()
            ->get();

        $existingForms = PortalForm::query()
            ->where('organization_id', $organization->id)
            ->withCount('fields')
            ->orderBy('name')
            ->get(['id', 'name', 'description']);

        return Inertia::render('ClientPortal/FormBuilder/Templates', [
            'customTemplates' => $customTemplates,
            'existingForms' => $existingForms,
        ]);
    }

    public function storeTemplate(Request $request): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $request->user()->hasPermissionIn($organization, 'requests.manage')) {
            abort(403);
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:2000'],
            'category' => ['required', 'string', 'max:80'],
            'submit_button_label' => ['nullable', 'string', 'max:100'],
            'source_form_id' => ['nullable', 'uuid'],
            'fields' => ['nullable', 'array'],
            'fields.*.type' => ['required_with:fields', Rule::in(PortalFormField::VALID_TYPES)],
            'fields.*.label' => ['required_with:fields', 'string', 'max:255'],
            'fields.*.is_required' => ['nullable', 'boolean'],
            'fields.*.width' => ['nullable', Rule::in(['full', 'half'])],
            'fields.*.placeholder' => ['nullable', 'string', 'max:255'],
            'fields.*.options' => ['nullable', 'array'],
            'fields.*.upload_config' => ['nullable', 'array'],
        ]);

        $fieldsPayload = [];

        if (! empty($validated['source_form_id'])) {
            $sourceForm = PortalForm::query()
                ->where('organization_id', $organization->id)
                ->with('fields')
                ->findOrFail($validated['source_form_id']);

            foreach ($sourceForm->fields as $field) {
                $fieldsPayload[] = [
                    'field_key' => $field->field_key,
                    'type' => $field->type,
                    'label' => $field->label,
                    'placeholder' => $field->placeholder,
                    'help_text' => $field->help_text,
                    'is_required' => (bool) $field->is_required,
                    'width' => $field->width ?? 'full',
                    'options' => $field->options,
                    'upload_config' => $field->upload_config,
                ];
            }
        } else {
            foreach (($validated['fields'] ?? []) as $index => $fieldData) {
                $baseKey = Str::slug($fieldData['label'], '_');
                if ($baseKey === '') {
                    $baseKey = 'field_'.($index + 1);
                }

                $fieldItem = [
                    'field_key' => $baseKey.'_'.($index + 1),
                    'type' => $fieldData['type'],
                    'label' => $fieldData['label'],
                    'placeholder' => $fieldData['placeholder'] ?? null,
                    'is_required' => (bool) ($fieldData['is_required'] ?? false),
                    'width' => $fieldData['width'] ?? 'full',
                ];

                if (! empty($fieldData['options'])) {
                    $fieldItem['options'] = $fieldData['options'];
                }

                if ($fieldData['type'] === 'file_upload') {
                    $fieldItem['upload_config'] = $fieldData['upload_config'] ?? [
                        'allowed_extensions' => ['pdf', 'docx', 'jpg', 'png'],
                        'max_file_size_mb' => 25,
                        'allow_multiple' => true,
                        'max_files' => 5,
                        'dropzone_text' => 'Drag & drop files here or click to browse',
                        'save_to_client_folder' => true,
                    ];
                }

                $fieldsPayload[] = $fieldItem;
            }
        }

        if (count($fieldsPayload) === 0) {
            return back()->with('error', 'Add at least one field or select an existing form to create a template.');
        }

        PortalFormTemplate::create([
            'organization_id' => $organization->id,
            'created_by' => $request->user()->id,
            'name' => $validated['name'],
            'description' => $validated['description'] ?? null,
            'category' => $validated['category'],
            'submit_button_label' => ($validated['submit_button_label'] ?? null) ?: 'Submit Form',
            'fields' => $fieldsPayload,
        ]);

        return back()->with('success', 'Ready-made form template created.');
    }

    public function destroyTemplate(Request $request, PortalFormTemplate $template): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if ($template->organization_id !== $organization->id || ! $request->user()->hasPermissionIn($organization, 'requests.manage')) {
            abort(403);
        }

        $template->delete();

        return back()->with('success', 'Custom template deleted.');
    }

    public function analytics(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $forms = PortalForm::where('organization_id', $organization->id)
            ->withCount(['fields', 'submissions', 'documentRequests'])
            ->orderByDesc('submissions_count')
            ->get();

        return Inertia::render('ClientPortal/FormBuilder/Analytics', [
            'forms' => $forms,
            'totalSubmissions' => PortalFormSubmission::where('organization_id', $organization->id)->count(),
        ]);
    }

    public function integrations(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $connectedRequestsCount = PortalForm::where('organization_id', $organization->id)
            ->withCount('documentRequests')
            ->get()
            ->sum('document_requests_count');

        return Inertia::render('ClientPortal/FormBuilder/ManageSection', [
            'section' => 'integrations',
            'connectedRequestsCount' => $connectedRequestsCount,
            'formsSettings' => $this->getFormsSettings($organization),
        ]);
    }

    public function notifications(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        return Inertia::render('ClientPortal/FormBuilder/ManageSection', [
            'section' => 'notifications',
            'formsSettings' => $this->getFormsSettings($organization),
        ]);
    }

    public function settings(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        return Inertia::render('ClientPortal/FormBuilder/ManageSection', [
            'section' => 'settings',
            'formsSettings' => $this->getFormsSettings($organization),
        ]);
    }

    public function updateSettings(Request $request): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $request->user()->hasPermissionIn($organization, 'requests.manage')) {
            abort(403);
        }

        $validated = $request->validate([
            'notify_on_submission' => ['nullable', 'boolean'],
            'notification_emails' => ['nullable', 'string', 'max:500'],
            'default_max_file_size_mb' => ['nullable', 'integer', 'min:1', 'max:100'],
            'default_max_files_per_field' => ['nullable', 'integer', 'min:1', 'max:20'],
            'allowed_file_extensions' => ['nullable', 'string', 'max:255'],
            'default_template_design' => ['nullable', 'in:classic_card,split_header,minimal_flat,boxed_grid'],
            'default_accent_color' => ['nullable', 'string', 'max:16'],
            'default_submit_button_label' => ['nullable', 'string', 'max:100'],
            'default_success_message' => ['nullable', 'string', 'max:1000'],
            'show_organization_branding' => ['nullable', 'boolean'],
            'custom_footer_text' => ['nullable', 'string', 'max:500'],
            'auto_save_uploads_to_documents' => ['nullable', 'boolean'],
            'auto_organize_by_client_folder' => ['nullable', 'boolean'],
            'require_respondent_identity' => ['nullable', 'boolean'],
            'prevent_duplicate_submissions' => ['nullable', 'boolean'],
            'enable_spam_honeypot' => ['nullable', 'boolean'],
            'public_link_expiry_days' => ['nullable', 'integer', 'min:0', 'max:365'],
            'redirect_url_after_submit' => ['nullable', 'url', 'max:500'],
            'default_export_format' => ['nullable', 'in:xlsx,csv'],
            'include_metadata_in_exports' => ['nullable', 'boolean'],
            'submission_retention_days' => ['nullable', 'integer', 'min:0', 'max:3650'],
        ]);

        $orgSettings = $organization->settings ?? [];
        $orgSettings['forms'] = array_merge($this->getFormsSettings($organization), $validated);
        $organization->update(['settings' => $orgSettings]);

        return back()->with('success', 'Forms preferences saved.');
    }

    public function destroySubmission(Request $request, PortalFormSubmission $submission): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if ($submission->organization_id !== $organization->id) {
            abort(403);
        }

        if (! $request->user()->hasPermissionIn($organization, 'requests.manage')) {
            abort(403);
        }

        $submission->delete();

        return redirect()
            ->route('forms.submissions.index')
            ->with('success', 'Form submission deleted.');
    }

    private function getFormsSettings(Organization $organization): array
    {
        $saved = $organization->settings['forms'] ?? [];

        return [
            'notify_on_submission' => (bool) ($saved['notify_on_submission'] ?? true),
            'notification_emails' => (string) ($saved['notification_emails'] ?? ''),
            'default_max_file_size_mb' => (int) ($saved['default_max_file_size_mb'] ?? 25),
            'default_max_files_per_field' => (int) ($saved['default_max_files_per_field'] ?? 5),
            'allowed_file_extensions' => (string) ($saved['allowed_file_extensions'] ?? 'pdf,docx,xlsx,pptx,jpg,png,webp,zip'),
            'default_template_design' => (string) ($saved['default_template_design'] ?? 'classic_card'),
            'default_accent_color' => (string) ($saved['default_accent_color'] ?? '#4F46E5'),
            'default_submit_button_label' => (string) ($saved['default_submit_button_label'] ?? 'Submit Form'),
            'default_success_message' => (string) ($saved['default_success_message'] ?? 'Thank you! Your form response and documents have been received.'),
            'show_organization_branding' => (bool) ($saved['show_organization_branding'] ?? true),
            'custom_footer_text' => (string) ($saved['custom_footer_text'] ?? ''),
            'auto_save_uploads_to_documents' => (bool) ($saved['auto_save_uploads_to_documents'] ?? true),
            'auto_organize_by_client_folder' => (bool) ($saved['auto_organize_by_client_folder'] ?? true),
            'require_respondent_identity' => (bool) ($saved['require_respondent_identity'] ?? true),
            'prevent_duplicate_submissions' => (bool) ($saved['prevent_duplicate_submissions'] ?? false),
            'enable_spam_honeypot' => (bool) ($saved['enable_spam_honeypot'] ?? true),
            'public_link_expiry_days' => (int) ($saved['public_link_expiry_days'] ?? 0),
            'redirect_url_after_submit' => (string) ($saved['redirect_url_after_submit'] ?? ''),
            'default_export_format' => (string) ($saved['default_export_format'] ?? 'xlsx'),
            'include_metadata_in_exports' => (bool) ($saved['include_metadata_in_exports'] ?? true),
            'submission_retention_days' => (int) ($saved['submission_retention_days'] ?? 0),
        ];
    }

    public function index(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $forms = PortalForm::query()
            ->where('organization_id', $organization->id)
            ->with('creator:id,name')
            ->withCount(['fields', 'submissions', 'documentRequests'])
            ->latest('updated_at')
            ->get();

        return Inertia::render('ClientPortal/FormBuilder/Index', [
            'forms' => $forms,
        ]);
    }

    public function create(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $request->user()->hasPermissionIn($organization, 'requests.manage')) {
            abort(403);
        }

        return Inertia::render('ClientPortal/FormBuilder/Builder', [
            'form' => null,
        ]);
    }

    public function store(Request $request, EntitlementService $entitlements): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $request->user()->hasPermissionIn($organization, 'requests.manage')) {
            abort(403);
        }

        if ($quotaReason = $entitlements->quotaBlockReason($organization, 'app.forms')) {
            return back()->with('error', $quotaReason);
        }

        $validated = $this->validateFormPayload($request);

        $form = DB::transaction(function () use ($organization, $request, $validated) {
            $form = PortalForm::create([
                'organization_id' => $organization->id,
                'created_by' => $request->user()->id,
                'name' => $validated['name'],
                'description' => $validated['description'] ?? null,
                'status' => $validated['status'] ?? PortalForm::STATUS_PUBLISHED,
                'submit_button_label' => $validated['submit_button_label'] ?? 'Submit Form',
                'success_message' => $validated['success_message'] ?? 'Thank you! Your form and documents have been submitted.',
                'is_active' => $validated['is_active'] ?? true,
                'settings' => $validated['settings'] ?? [],
            ]);

            $this->syncFields($form, $validated['fields'] ?? []);

            return $form;
        });

        return redirect()
            ->route('forms.edit', $form->id)
            ->with('success', 'Form created successfully.');
    }

    public function edit(Request $request, PortalForm $form): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if ($form->organization_id !== $organization->id) {
            abort(403);
        }

        $form->load([
            'fields',
            'submissions' => fn ($q) => $q->with([
                'client:id,name,email',
                'documentRequest:id,title',
            ])->limit(25),
        ]);

        return Inertia::render('ClientPortal/FormBuilder/Builder', [
            'form' => $form,
        ]);
    }

    public function update(Request $request, PortalForm $form): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if ($form->organization_id !== $organization->id) {
            abort(403);
        }

        if (! $request->user()->hasPermissionIn($organization, 'requests.manage')) {
            abort(403);
        }

        $validated = $this->validateFormPayload($request);

        DB::transaction(function () use ($form, $validated) {
            $form->update([
                'name' => $validated['name'],
                'description' => $validated['description'] ?? null,
                'status' => $validated['status'] ?? $form->status,
                'submit_button_label' => $validated['submit_button_label'] ?? 'Submit Form',
                'success_message' => $validated['success_message'] ?? null,
                'is_active' => $validated['is_active'] ?? true,
                'settings' => $validated['settings'] ?? [],
            ]);

            $this->syncFields($form, $validated['fields'] ?? []);
        });

        return back()->with('success', 'Form saved.');
    }

    public function duplicate(Request $request, PortalForm $form, EntitlementService $entitlements): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if ($form->organization_id !== $organization->id) {
            abort(403);
        }

        if (! $request->user()->hasPermissionIn($organization, 'requests.manage')) {
            abort(403);
        }

        if ($quotaReason = $entitlements->quotaBlockReason($organization, 'app.forms')) {
            return back()->with('error', $quotaReason);
        }

        $copy = DB::transaction(function () use ($form, $request) {
            $form->load('fields');

            $copy = PortalForm::create([
                'organization_id' => $form->organization_id,
                'created_by' => $request->user()->id,
                'name' => "{$form->name} (Copy)",
                'description' => $form->description,
                'status' => PortalForm::STATUS_DRAFT,
                'submit_button_label' => $form->submit_button_label,
                'success_message' => $form->success_message,
                'is_active' => true,
                'settings' => $form->settings,
            ]);

            foreach ($form->fields as $field) {
                PortalFormField::create([
                    'portal_form_id' => $copy->id,
                    'field_key' => $field->field_key,
                    'type' => $field->type,
                    'label' => $field->label,
                    'placeholder' => $field->placeholder,
                    'help_text' => $field->help_text,
                    'default_value' => $field->default_value,
                    'is_required' => $field->is_required,
                    'width' => $field->width,
                    'sort_order' => $field->sort_order,
                    'options' => $field->options,
                    'validation_rules' => $field->validation_rules,
                    'upload_config' => $field->upload_config,
                    'conditional_logic' => $field->conditional_logic,
                ]);
            }

            return $copy;
        });

        return redirect()
            ->route('forms.edit', $copy->id)
            ->with('success', 'Form duplicated.');
    }

    public function destroy(Request $request, PortalForm $form): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if ($form->organization_id !== $organization->id) {
            abort(403);
        }

        if (! $request->user()->hasPermissionIn($organization, 'requests.manage')) {
            abort(403);
        }

        $form->delete();

        return redirect()
            ->route('forms.index')
            ->with('success', 'Form deleted.');
    }

    public function submissions(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $submissions = PortalFormSubmission::query()
            ->where('organization_id', $organization->id)
            ->with([
                'form:id,name,status',
                'documentRequest:id,title,status',
                'client:id,name,email',
            ])
            ->when($request->query('form'), fn ($q, $formId) => $q->where('portal_form_id', $formId))
            ->when($request->query('search'), fn ($q, $term) => $q->where(fn ($sub) => $sub
                ->where('submitted_by_name', 'like', "%{$term}%")
                ->orWhere('submitted_by_email', 'like', "%{$term}%")
                ->orWhereHas('form', fn ($f) => $f->where('name', 'like', "%{$term}%"))
                ->orWhereHas('documentRequest', fn ($r) => $r->where('title', 'like', "%{$term}%"))))
            ->latest('submitted_at')
            ->get();

        $forms = PortalForm::query()
            ->where('organization_id', $organization->id)
            ->orderBy('name')
            ->get(['id', 'name']);

        return Inertia::render('ClientPortal/FormBuilder/Submissions', [
            'submissions' => $submissions,
            'forms' => $forms,
            'filters' => [
                'form' => $request->query('form', ''),
                'search' => $request->query('search', ''),
            ],
        ]);
    }

    public function showSubmission(Request $request, PortalFormSubmission $submission): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if ($submission->organization_id !== $organization->id) {
            abort(403);
        }

        $submission->load([
            'form.fields',
            'documentRequest:id,title,status,due_date,created_at',
            'client:id,name,email,company_name',
        ]);

        return Inertia::render('ClientPortal/FormBuilder/SubmissionDetail', [
            'submission' => $submission,
        ]);
    }

    public function exportSubmissions(
        Request $request,
        FormSubmissionExportService $exporter
    ): StreamedResponse|BinaryFileResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $format = strtolower((string) $request->query('format', 'csv'));
        if (! in_array($format, ['csv', 'xlsx'], true)) {
            $format = 'csv';
        }

        $submissions = PortalFormSubmission::query()
            ->where('organization_id', $organization->id)
            ->with([
                'form.fields',
                'documentRequest:id,title',
                'client:id,name,email',
            ])
            ->when($request->query('form'), fn ($q, $formId) => $q->where('portal_form_id', $formId))
            ->when($request->query('search'), fn ($q, $term) => $q->where(fn ($sub) => $sub
                ->where('submitted_by_name', 'like', "%{$term}%")
                ->orWhere('submitted_by_email', 'like', "%{$term}%")
                ->orWhereHas('form', fn ($f) => $f->where('name', 'like', "%{$term}%"))
                ->orWhereHas('documentRequest', fn ($r) => $r->where('title', 'like', "%{$term}%"))))
            ->latest('submitted_at')
            ->get();

        return $exporter->exportMany($submissions, $format);
    }

    public function exportSubmission(
        Request $request,
        PortalFormSubmission $submission,
        FormSubmissionExportService $exporter
    ): StreamedResponse|BinaryFileResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if ($submission->organization_id !== $organization->id) {
            abort(403);
        }

        $format = strtolower((string) $request->query('format', 'csv'));
        if (! in_array($format, ['csv', 'xlsx'], true)) {
            $format = 'csv';
        }

        return $exporter->exportSingle($submission, $format);
    }

    public function generatePublicLink(Request $request, PortalForm $form): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if ($form->organization_id !== $organization->id) {
            abort(403);
        }

        if (! $request->user()->hasPermissionIn($organization, 'requests.manage')) {
            abort(403);
        }

        $form->update([
            'public_token' => Str::random(32),
            'is_public_enabled' => true,
        ]);

        return back()->with('success', 'Separate public form URL generated.');
    }

    public function revokePublicLink(Request $request, PortalForm $form): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if ($form->organization_id !== $organization->id) {
            abort(403);
        }

        if (! $request->user()->hasPermissionIn($organization, 'requests.manage')) {
            abort(403);
        }

        $form->update([
            'is_public_enabled' => false,
        ]);

        return back()->with('success', 'Public form URL disabled.');
    }

    private function validateFormPayload(Request $request): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:2000'],
            'status' => ['nullable', Rule::in([PortalForm::STATUS_DRAFT, PortalForm::STATUS_PUBLISHED, PortalForm::STATUS_ARCHIVED])],
            'submit_button_label' => ['nullable', 'string', 'max:100'],
            'success_message' => ['nullable', 'string', 'max:1000'],
            'is_active' => ['nullable', 'boolean'],
            'settings' => ['nullable', 'array'],
            'fields' => ['nullable', 'array'],
            'fields.*.field_key' => ['nullable', 'string', 'max:120'],
            'fields.*.type' => ['required', Rule::in(PortalFormField::VALID_TYPES)],
            'fields.*.label' => ['required', 'string', 'max:255'],
            'fields.*.placeholder' => ['nullable', 'string', 'max:255'],
            'fields.*.help_text' => ['nullable', 'string', 'max:1000'],
            'fields.*.default_value' => ['nullable', 'string', 'max:1000'],
            'fields.*.is_required' => ['nullable', 'boolean'],
            'fields.*.width' => ['nullable', Rule::in(['full', 'half'])],
            'fields.*.options' => ['nullable', 'array'],
            'fields.*.validation_rules' => ['nullable', 'array'],
            'fields.*.upload_config' => ['nullable', 'array'],
            'fields.*.conditional_logic' => ['nullable', 'array'],
        ]);
    }

    private function syncFields(PortalForm $form, array $fields): void
    {
        $form->fields()->delete();

        $usedKeys = [];

        foreach (array_values($fields) as $index => $fieldData) {
            $baseKey = Str::slug($fieldData['field_key'] ?? $fieldData['label'] ?? 'field', '_');
            if ($baseKey === '') {
                $baseKey = 'field';
            }

            $fieldKey = $baseKey;
            $suffix = 2;
            while (in_array($fieldKey, $usedKeys, true)) {
                $fieldKey = "{$baseKey}_{$suffix}";
                $suffix++;
            }
            $usedKeys[] = $fieldKey;

            PortalFormField::create([
                'portal_form_id' => $form->id,
                'field_key' => $fieldKey,
                'type' => $fieldData['type'],
                'label' => $fieldData['label'],
                'placeholder' => $fieldData['placeholder'] ?? null,
                'help_text' => $fieldData['help_text'] ?? null,
                'default_value' => $fieldData['default_value'] ?? null,
                'is_required' => (bool) ($fieldData['is_required'] ?? false),
                'width' => $fieldData['width'] ?? 'full',
                'sort_order' => $index + 1,
                'options' => $fieldData['options'] ?? null,
                'validation_rules' => $fieldData['validation_rules'] ?? null,
                'upload_config' => $fieldData['upload_config'] ?? null,
                'conditional_logic' => $fieldData['conditional_logic'] ?? null,
            ]);
        }
    }
}
