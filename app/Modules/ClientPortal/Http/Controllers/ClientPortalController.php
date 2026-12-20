<?php

namespace App\Modules\ClientPortal\Http\Controllers;

use App\Core\Models\Organization;
use App\Core\Services\AuditLogger;
use App\Core\Services\EntitlementService;
use App\Http\Controllers\Controller;
use App\Modules\ClientPortal\Models\Client;
use App\Modules\ClientPortal\Models\ClientAccessToken;
use App\Modules\ClientPortal\Models\DocumentRequest;
use App\Modules\ClientPortal\Models\DocumentRequestTemplate;
use App\Modules\ClientPortal\Models\DocumentRequestTemplateItem;
use App\Modules\ClientPortal\Models\DocumentSubmission;
use App\Modules\ClientPortal\Models\ReminderLog;
use App\Modules\ClientPortal\Notifications\PortalEventNotification;
use App\Modules\ClientPortal\Services\DocumentRequestService;
use App\Modules\FormBuilder\Models\PortalForm;
use App\Shared\Storage\WorkspaceStorage;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class ClientPortalController extends Controller
{
    /**
     * Status tabs on the document requests list, each covering one or more request statuses.
     *
     * @var array<string, list<string>>
     */
    private const REQUEST_STATUS_GROUPS = [
        'open' => [DocumentRequest::STATUS_DRAFT, DocumentRequest::STATUS_SENT, DocumentRequest::STATUS_IN_PROGRESS],
        'review' => [DocumentRequest::STATUS_SUBMITTED, DocumentRequest::STATUS_UNDER_REVIEW, DocumentRequest::STATUS_PARTIALLY_APPROVED],
        'overdue' => [DocumentRequest::STATUS_OVERDUE],
        'completed' => [DocumentRequest::STATUS_COMPLETED],
        'cancelled' => [DocumentRequest::STATUS_CANCELLED],
    ];

    public function overview(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $requestsBase = DocumentRequest::where('organization_id', $organization->id);

        $stats = [
            'total_clients' => Client::where('organization_id', $organization->id)->count(),
            'active_requests' => (clone $requestsBase)->whereNotIn('status', ['draft', 'completed', 'cancelled'])->count(),
            'pending_submissions' => DocumentSubmission::whereHas('item.request', fn ($q) => $q->where('organization_id', $organization->id))
                ->whereIn('status', ['uploaded', 'under_review'])
                ->count(),
            'approved_documents' => DocumentSubmission::whereHas('item.request', fn ($q) => $q->where('organization_id', $organization->id))
                ->where('status', 'approved')
                ->count(),
            'rejected_documents' => DocumentSubmission::whereHas('item.request', fn ($q) => $q->where('organization_id', $organization->id))
                ->whereIn('status', ['rejected', 'resubmission_required'])
                ->count(),
            'overdue_requests' => (clone $requestsBase)
                ->whereNotIn('status', ['completed', 'cancelled', 'draft'])
                ->whereDate('due_date', '<', now()->toDateString())
                ->count(),
        ];

        $pendingReviews = DocumentSubmission::with(['document:id,name,size_bytes,extension', 'item.request.client:id,name'])
            ->whereHas('item.request', fn ($q) => $q->where('organization_id', $organization->id))
            ->whereIn('status', ['uploaded', 'under_review'])
            ->latest('submitted_at')
            ->limit(8)
            ->get();

        $upcomingDeadlines = DocumentRequest::where('organization_id', $organization->id)
            ->with('client:id,name')
            ->whereNotIn('status', ['completed', 'cancelled', 'draft'])
            ->whereNotNull('due_date')
            ->orderBy('due_date')
            ->limit(6)
            ->get();

        $recentActivity = $organization->auditLogs()
            ->with('user:id,name')
            ->where('action', 'like', 'client_portal.%')
            ->latest('created_at')
            ->limit(8)
            ->get();

        return Inertia::render('ClientPortal/Overview', [
            'stats' => $stats,
            'pendingReviews' => $pendingReviews,
            'upcomingDeadlines' => $upcomingDeadlines,
            'recentActivity' => $recentActivity,
        ]);
    }

    public function clients(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $search = $request->query('search');

        $clients = Client::where('organization_id', $organization->id)
            ->withCount('documentRequests')
            ->when($search, fn ($q) => $q->where(fn ($sub) => $sub
                ->where('name', 'like', "%{$search}%")
                ->orWhere('email', 'like', "%{$search}%")
                ->orWhere('company_name', 'like', "%{$search}%")))
            ->when($request->query('status'), fn ($q, $status) => $q->where('status', $status))
            ->latest()
            ->get();

        return Inertia::render('ClientPortal/Clients', [
            'clients' => $clients,
            'filters' => [
                'search' => $search ?? '',
                'status' => $request->query('status', ''),
            ],
        ]);
    }

    public function storeClient(Request $request, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $request->user()->hasPermissionIn($organization, 'clients.create')) {
            abort(403);
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'type' => ['required', 'in:individual,business'],
            'email' => ['required', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:50'],
            'company_name' => ['nullable', 'string', 'max:255'],
            'contact_person' => ['nullable', 'string', 'max:255'],
            'status' => ['nullable', 'in:active,inactive,archived'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $client = Client::create([
            ...$validated,
            'organization_id' => $organization->id,
            'status' => $validated['status'] ?? 'active',
        ]);

        $auditLogger->log('client_portal.client_created', $organization, $request->user(), $client, [
            'name' => $client->name,
        ]);

        return back()->with('success', "Client \"{$client->name}\" added.");
    }

    public function showClient(Request $request, Client $client): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        if ($client->organization_id !== $organization->id) {
            abort(403);
        }

        $client->load([
            'documentsFolder:id,name',
            'documentRequests' => fn ($q) => $q->withCount('items')->latest(),
        ]);

        $submissions = DocumentSubmission::with(['document:id,name,extension,size_bytes,folder_id', 'item.request:id,title'])
            ->whereHas('item.request', fn ($q) => $q->where('client_id', $client->id))
            ->latest('submitted_at')
            ->get();

        $activity = $organization->auditLogs()
            ->with('user:id,name')
            ->where('action', 'like', 'client_portal.%')
            ->latest('created_at')
            ->limit(20)
            ->get();

        return Inertia::render('ClientPortal/ClientDetail', [
            'client' => $client,
            'submissions' => $submissions,
            'activity' => $activity,
        ]);
    }

    public function updateClient(Request $request, Client $client): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        if ($client->organization_id !== $organization->id || ! $request->user()->hasPermissionIn($organization, 'clients.create')) {
            abort(403);
        }

        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'max:255'],
            'email' => ['sometimes', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:50'],
            'company_name' => ['nullable', 'string', 'max:255'],
            'contact_person' => ['nullable', 'string', 'max:255'],
            'status' => ['sometimes', 'in:active,inactive,archived'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $client->update($validated);

        return back()->with('success', 'Client updated.');
    }

    public function requests(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $statusGroups = self::REQUEST_STATUS_GROUPS;

        $requests = DocumentRequest::where('organization_id', $organization->id)
            ->with(['client:id,name,email', 'assignee:id,name', 'portalForm:id,name'])
            ->withCount([
                'items',
                'items as approved_items_count' => fn ($q) => $q->where('status', 'approved'),
                'formSubmissions',
            ])
            ->when($request->query('status'), fn ($q, $s) => isset($statusGroups[$s])
                ? $q->whereIn('status', $statusGroups[$s])
                : $q->where('status', $s))
            ->when($request->query('search'), fn ($q, $term) => $q->where(fn ($sub) => $sub
                ->where('title', 'like', "%{$term}%")
                ->orWhereHas('client', fn ($c) => $c->where('name', 'like', "%{$term}%"))))
            ->latest()
            ->get();

        $countsByStatus = DocumentRequest::where('organization_id', $organization->id)
            ->selectRaw('status, count(*) as aggregate')
            ->groupBy('status')
            ->pluck('aggregate', 'status')
            ->map(fn ($count) => (int) $count);

        $statusCounts = ['all' => $countsByStatus->sum()];
        foreach ($statusGroups as $group => $statuses) {
            $statusCounts[$group] = $countsByStatus->only($statuses)->sum();
        }

        return Inertia::render('ClientPortal/Requests', [
            'requests' => $requests,
            'statusCounts' => $statusCounts,
            'clients' => Client::where('organization_id', $organization->id)->where('status', 'active')->orderBy('name')->get(['id', 'name', 'email']),
            'templates' => DocumentRequestTemplate::with('items')
                ->where(fn ($q) => $q->where('organization_id', $organization->id)->orWhere('is_system', true))
                ->orderBy('name')
                ->get(),
            'forms' => PortalForm::where('organization_id', $organization->id)
                ->where('status', PortalForm::STATUS_PUBLISHED)
                ->where('is_active', true)
                ->withCount('fields')
                ->orderBy('name')
                ->get(['id', 'name', 'description']),
            'orgMembers' => $organization->users()->get(['users.id', 'users.name']),
            'filters' => [
                'status' => $request->query('status', ''),
                'search' => $request->query('search', ''),
                'template' => $request->query('template', ''),
                'client' => $request->query('client', ''),
            ],
        ]);
    }

    public function storeRequest(
        Request $request,
        DocumentRequestService $service,
        EntitlementService $entitlements
    ): RedirectResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $request->user()->hasPermissionIn($organization, 'requests.create')) {
            abort(403);
        }

        if (! $entitlements->canCreateActiveRequest($organization)) {
            return back()->with('error', 'Active document request limit reached for your plan. Please upgrade.');
        }

        $validated = $request->validate([
            'client_id' => ['required', 'uuid'],
            'title' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:2000'],
            'portal_theme' => ['nullable', 'in:step_by_step,split_sidebar,card_grid,classic_checklist'],
            'portal_form_id' => ['nullable', 'uuid'],
            'due_date' => ['nullable', 'date'],
            'assigned_to' => ['nullable', 'exists:users,id'],
            'reminder_enabled' => ['nullable', 'boolean'],
            'otp_required' => ['nullable', 'boolean'],
            'send_now' => ['nullable', 'boolean'],
            'internal_notes' => ['nullable', 'string', 'max:2000'],
            'items' => ['required_without:portal_form_id', 'array'],
            'items.*.name' => ['required', 'string', 'max:255'],
            'items.*.description' => ['nullable', 'string', 'max:500'],
            'items.*.is_required' => ['nullable', 'boolean'],
            'items.*.allow_multiple' => ['nullable', 'boolean'],
            'items.*.max_file_size_mb' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        if (! empty($validated['portal_form_id'])) {
            PortalForm::where('organization_id', $organization->id)->findOrFail($validated['portal_form_id']);
        }

        $client = Client::where('organization_id', $organization->id)->findOrFail($validated['client_id']);
        $result = $service->createRequest($organization, $request->user(), $client, $validated);

        return redirect()
            ->route('client-portal.requests.show', $result['request']->id)
            ->with('success', "Document request created. Client upload link: {$result['portal_url']}");
    }

    public function showRequest(Request $request, DocumentRequest $documentRequest): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        if ($documentRequest->organization_id !== $organization->id) {
            abort(403);
        }

        $documentRequest->load([
            'client:id,name,email,company_name,documents_folder_id',
            'assignee:id,name',
            'creator:id,name',
            'items.submissions.document:id,name,extension,size_bytes,mime_type,folder_id',
            'items.submissions.reviews.reviewer:id,name',
            'portalForm.fields',
            'formSubmissions' => fn ($q) => $q->with('client:id,name,email')->latest('submitted_at'),
            'accessTokens' => fn ($q) => $q->whereNull('revoked_at')->latest(),
            'reminderSchedules',
            'reminderLogs' => fn ($q) => $q->latest('sent_at')->limit(10),
        ]);

        return Inertia::render('ClientPortal/RequestDetail', [
            'documentRequest' => $documentRequest,
        ]);
    }

    public function regeneratePortalLink(
        Request $request,
        DocumentRequest $documentRequest,
        DocumentRequestService $service
    ): RedirectResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        if ($documentRequest->organization_id !== $organization->id || ! $request->user()->hasPermissionIn($organization, 'requests.create')) {
            abort(403);
        }

        $documentRequest->accessTokens()->whereNull('revoked_at')->update(['revoked_at' => now()]);
        $result = $service->generateAccessToken($documentRequest, $request->boolean('otp_required'));

        return back()->with('success', "New secure client portal link generated: {$result['url']}");
    }

    public function revokePortalLink(Request $request, ClientAccessToken $token): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        if ($token->organization_id !== $organization->id) {
            abort(403);
        }

        $token->update(['revoked_at' => now()]);

        return back()->with('success', 'Portal access link revoked.');
    }

    public function cancelRequest(
        Request $request,
        DocumentRequest $documentRequest,
        DocumentRequestService $service
    ): RedirectResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        if ($documentRequest->organization_id !== $organization->id || ! $request->user()->hasPermissionIn($organization, 'requests.create')) {
            abort(403);
        }

        try {
            $service->transitionStatus($documentRequest, DocumentRequest::STATUS_CANCELLED, $request->user());
        } catch (\RuntimeException $e) {
            return back()->with('error', $e->getMessage());
        }

        return back()->with('success', 'Document request cancelled and automated reminders stopped.');
    }

    public function sendReminderNow(Request $request, DocumentRequest $documentRequest, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        if ($documentRequest->organization_id !== $organization->id || ! $request->user()->hasPermissionIn($organization, 'requests.manage')) {
            abort(403);
        }

        if (in_array($documentRequest->status, [DocumentRequest::STATUS_COMPLETED, DocumentRequest::STATUS_CANCELLED], true)) {
            return back()->with('error', 'Cannot send reminders for a completed or cancelled request.');
        }

        $client = $documentRequest->client;
        if ($client?->email) {
            Notification::route('mail', $client->email)->notify(
                new PortalEventNotification(
                    eventType: 'client_portal.manual_reminder',
                    title: "Reminder: Documents Requested — {$documentRequest->title}",
                    body: "Please upload your pending documents for {$documentRequest->title}."
                )
            );

            ReminderLog::create([
                'document_request_id' => $documentRequest->id,
                'idempotency_key' => 'manual:'.$documentRequest->id.':'.Str::uuid(),
                'recipient_email' => $client->email,
                'status' => 'sent',
                'sent_at' => now(),
                'created_at' => now(),
            ]);

            $auditLogger->log('client_portal.manual_reminder_sent', $organization, $request->user(), $documentRequest);
        }

        return back()->with('success', "Reminder email queued for {$client?->email}.");
    }

    public function toggleReminders(Request $request, DocumentRequest $documentRequest): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        if ($documentRequest->organization_id !== $organization->id || ! $request->user()->hasPermissionIn($organization, 'requests.manage')) {
            abort(403);
        }

        $documentRequest->update(['reminder_enabled' => ! $documentRequest->reminder_enabled]);

        return back()->with('success', $documentRequest->reminder_enabled ? 'Automated reminders enabled.' : 'Automated reminders paused.');
    }

    public function destroyTemplate(Request $request, DocumentRequestTemplate $template): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        if ($template->is_system || $template->organization_id !== $organization->id || ! $request->user()->hasPermissionIn($organization, 'requests.manage')) {
            abort(403);
        }

        $template->delete();

        return back()->with('success', 'Custom template deleted.');
    }

    public function downloadZip(Request $request, DocumentRequest $documentRequest, WorkspaceStorage $storage): BinaryFileResponse|RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        if ($documentRequest->organization_id !== $organization->id || ! $request->user()->hasPermissionIn($organization, 'requests.view')) {
            abort(403);
        }

        $documentRequest->load(['items.submissions.document', 'client:id,name']);
        $submissions = $documentRequest->items
            ->flatMap(fn ($item) => $item->submissions)
            ->filter(fn ($sub) => $sub->document !== null && in_array($sub->status, ['approved', 'uploaded', 'under_review'], true));

        if ($submissions->isEmpty()) {
            return back()->with('error', 'No submitted documents available to download yet.');
        }

        $tmpDir = storage_path('app/private/tmp');
        if (! is_dir($tmpDir)) {
            @mkdir($tmpDir, 0775, true);
        }
        $tmpZip = $tmpDir.DIRECTORY_SEPARATOR.'zip_'.Str::uuid().'.zip';
        $zip = new \ZipArchive;
        if ($zip->open($tmpZip, \ZipArchive::CREATE | \ZipArchive::OVERWRITE) !== true) {
            return back()->with('error', 'Could not create ZIP archive.');
        }

        $added = 0;
        foreach ($submissions as $sub) {
            $doc = $sub->document;
            $disk = $storage->disk($doc->storage_disk);
            if ($disk->exists($doc->storage_path)) {
                $entryName = sprintf('%02d_%s_%s', $added + 1, Str::slug($sub->item->name), $doc->name);
                $zip->addFromString($entryName, $disk->get($doc->storage_path));
                $added++;
            }
        }
        $zip->close();

        if ($added === 0) {
            @unlink($tmpZip);

            return back()->with('error', 'Submitted files could not be located in storage.');
        }

        $downloadName = Str::slug($documentRequest->client->name.'-'.$documentRequest->title).'.zip';

        return response()->download($tmpZip, $downloadName)->deleteFileAfterSend(true);
    }

    public function reviewSubmission(
        Request $request,
        DocumentSubmission $submission,
        DocumentRequestService $service
    ): RedirectResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $docRequest = $submission->item->request;

        if ($docRequest->organization_id !== $organization->id || ! $request->user()->hasPermissionIn($organization, 'requests.review')) {
            abort(403);
        }

        $validated = $request->validate([
            'decision' => ['required', 'in:approved,rejected,resubmission_required'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $service->reviewSubmission($submission, $request->user(), $validated['decision'], $validated['notes'] ?? null);

        return back()->with('success', 'Review decision recorded.');
    }

    public function reviews(Request $request, string $filter = 'pending'): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $query = DocumentSubmission::with([
            'document:id,name,extension,size_bytes,mime_type',
            'item.request.client:id,name,email',
            'reviews.reviewer:id,name',
        ])->whereHas('item.request', fn ($q) => $q->where('organization_id', $organization->id));

        if ($filter === 'pending') {
            $query->whereIn('status', ['uploaded', 'under_review']);
        }

        return Inertia::render('ClientPortal/Reviews', [
            'filter' => $filter,
            'submissions' => $query->latest('submitted_at')->get(),
        ]);
    }

    public function templates(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        return Inertia::render('ClientPortal/Templates', [
            'templates' => DocumentRequestTemplate::with('items')
                ->where(fn ($q) => $q->where('organization_id', $organization->id)->orWhere('is_system', true))
                ->orderBy('is_system', 'desc')
                ->orderBy('name')
                ->get(),
        ]);
    }

    public function storeTemplate(Request $request, EntitlementService $entitlements): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $request->user()->hasPermissionIn($organization, 'requests.manage')) {
            abort(403);
        }

        if ($quotaReason = $entitlements->quotaBlockReason($organization, 'portal.templates')) {
            return back()->with('error', $quotaReason);
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:1000'],
            'default_due_days' => ['nullable', 'integer', 'min:1', 'max:90'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.name' => ['required', 'string', 'max:255'],
            'items.*.description' => ['nullable', 'string', 'max:500'],
            'items.*.is_required' => ['nullable', 'boolean'],
        ]);

        $template = DocumentRequestTemplate::create([
            'organization_id' => $organization->id,
            'name' => $validated['name'],
            'description' => $validated['description'] ?? null,
            'default_due_days' => $validated['default_due_days'] ?? 7,
            'reminder_enabled' => true,
            'is_system' => false,
        ]);

        foreach ($validated['items'] as $idx => $item) {
            DocumentRequestTemplateItem::create([
                'template_id' => $template->id,
                'name' => $item['name'],
                'description' => $item['description'] ?? null,
                'is_required' => $item['is_required'] ?? true,
                'sort_order' => $idx + 1,
            ]);
        }

        return back()->with('success', "Template \"{$template->name}\" created.");
    }

    public function reminders(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $logs = ReminderLog::with('request.client:id,name')
            ->whereHas('request', fn ($q) => $q->where('organization_id', $organization->id))
            ->latest('sent_at')
            ->limit(50)
            ->get();

        $activeRequests = DocumentRequest::where('organization_id', $organization->id)
            ->with(['client:id,name,email', 'reminderSchedules'])
            ->whereNotIn('status', ['completed', 'cancelled', 'draft'])
            ->orderBy('due_date')
            ->get();

        return Inertia::render('ClientPortal/Reminders', [
            'logs' => $logs,
            'activeRequests' => $activeRequests,
        ]);
    }

    public function activity(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        return Inertia::render('ClientPortal/Activity', [
            'logs' => $organization->auditLogs()
                ->with('user:id,name,email')
                ->where('action', 'like', 'client_portal.%')
                ->latest('created_at')
                ->limit(100)
                ->get(),
        ]);
    }

    /**
     * Document Collection settings: upload page look, request defaults and upload rules.
     */
    public function collectionSettings(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        return Inertia::render('ClientPortal/CollectionSettings', [
            'settings' => array_intersect_key(
                $this->clientPortalSettings($organization),
                array_flip(['portal_brand_color', 'portal_theme', 'default_due_days', 'max_upload_mb', 'allowed_extensions', 'require_otp_by_default'])
            ),
        ]);
    }

    public function updateCollectionSettings(Request $request, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $request->user()->hasPermissionIn($organization, 'requests.manage')) {
            abort(403);
        }

        $validated = $request->validate([
            'portal_brand_color' => ['sometimes', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'portal_theme' => ['sometimes', 'in:step_by_step,split_sidebar,card_grid,classic_checklist'],
            'default_due_days' => ['required', 'integer', 'min:1', 'max:90'],
            'max_upload_mb' => ['required', 'integer', 'min:1', 'max:100'],
            'require_otp_by_default' => ['required', 'boolean'],
            'allowed_extensions' => ['nullable', 'array'],
            'allowed_extensions.*' => ['string', 'in:pdf,docx,xlsx,pptx,txt,csv,jpg,png,webp,zip'],
        ]);

        $this->mergeClientPortalSettings($organization, $validated);
        $auditLogger->log('client_portal.collection_settings_updated', $organization, $request->user(), $organization);

        return back()->with('success', 'Document Collection settings updated.');
    }

    /**
     * Stored portal and collection settings with defaults filled in.
     *
     * @return array{portal_brand_color: string, portal_theme: string, default_due_days: int, default_reminder_days: list<int>, max_upload_mb: int, allowed_extensions: list<string>, require_otp_by_default: bool}
     */
    private function clientPortalSettings(Organization $organization): array
    {
        return array_merge([
            'portal_brand_color' => '#7C3AED',
            'portal_theme' => 'step_by_step',
            'default_due_days' => 7,
            'default_reminder_days' => [-3, 0, 3],
            'max_upload_mb' => 25,
            'allowed_extensions' => ['pdf', 'docx', 'xlsx', 'jpg', 'png'],
            'require_otp_by_default' => false,
        ], $organization->settings['client_portal'] ?? []);
    }

    /**
     * Saves some settings keys without touching the ones the other settings page owns.
     *
     * @param  array<string, mixed>  $values
     */
    private function mergeClientPortalSettings(Organization $organization, array $values): void
    {
        $settings = $organization->settings ?? [];
        $settings['client_portal'] = array_merge($settings['client_portal'] ?? [], $values);
        $organization->update(['settings' => $settings]);
    }
}
