<?php

namespace App\Modules\RenewalReminders\Http\Controllers;

use App\Core\Models\Organization;
use App\Core\Services\AuditLogger;
use App\Core\Services\EntitlementService;
use App\Http\Controllers\Controller;
use App\Modules\ClientPortal\Models\Client;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Models\ExpiryReminder;
use App\Modules\Documents\Models\ExpiryReminderAttachment;
use App\Modules\Documents\Models\ExpiryReminderNote;
use App\Modules\Documents\Models\Folder;
use App\Modules\Documents\Services\DocumentService;
use App\Modules\Documents\Services\ExpiryReminderService;
use App\Shared\Storage\DocumentStorageService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use RuntimeException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class RenewalReminderController extends Controller
{
    public const VALID_CATEGORIES = [
        'document_expiry',
        'license_renewal',
        'contract_renewal',
        'subscription_renewal',
        'saas_software',
        'cloud_infrastructure',
        'domain_ssl',
        'insurance_renewal',
        'visa_id_expiry',
        'compliance_certificate',
    ];

    private const STATUS_LABELS = [
        'active' => 'Active',
        'in_progress' => 'In Progress',
        'pending_approval' => 'Pending Approval',
        'on_hold' => 'On Hold',
        'renewed' => 'Renewed',
        'dismissed' => 'Cancelled / Dismissed',
    ];

    public function index(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $typeFilter = (string) $request->query('type', '');
        $categoryFilter = (string) $request->query('category', '');
        $statusFilter = (string) $request->query('status', '');
        $searchFilter = trim((string) $request->query('search', ''));

        $allReminders = ExpiryReminder::where('organization_id', $organization->id)
            ->with([
                'document:id,name,folder_id,extension,size_bytes,mime_type',
                'client:id,name',
                'assignee:id,name,email',
                'logs' => fn ($q) => $q->latest('sent_at')->limit(5),
            ])
            ->withCount(['noteEntries', 'attachments'])
            ->orderBy('expires_on')
            ->get();

        $mappedAll = $allReminders->map(fn (ExpiryReminder $r) => $this->serializeReminder($r));

        // Compute organization-wide KPIs and cost analytics across open reminders
        $activeItems = $allReminders->filter(fn (ExpiryReminder $r) => $r->isOpen());
        $activeDocumentItems = $activeItems->filter(fn (ExpiryReminder $r) => ! $r->isSaasSubscription());
        $activeSaasItems = $activeItems->filter(fn (ExpiryReminder $r) => $r->isSaasSubscription());

        $monthlyRecurringCents = $activeItems->sum(fn (ExpiryReminder $r) => $r->monthlyCostCents());
        $annualizedTotalCents = $activeItems->sum(fn (ExpiryReminder $r) => $r->annualCostCents());
        $saasMonthlyCents = $activeSaasItems->sum(fn (ExpiryReminder $r) => $r->monthlyCostCents());
        $saasAnnualCents = $activeSaasItems->sum(fn (ExpiryReminder $r) => $r->annualCostCents());
        $documentsAnnualCents = $activeDocumentItems->sum(fn (ExpiryReminder $r) => $r->annualCostCents());
        $documentsMonthlyCents = $activeDocumentItems->sum(fn (ExpiryReminder $r) => $r->monthlyCostCents());

        $overdueCostCents = $activeItems
            ->filter(fn (ExpiryReminder $r) => $r->daysRemaining() < 0)
            ->sum(fn (ExpiryReminder $r) => (int) ($r->amount_cents ?? 0));

        $due30DaysCostCents = $activeItems
            ->filter(fn (ExpiryReminder $r) => $r->daysRemaining() >= 0 && $r->daysRemaining() <= 30)
            ->sum(fn (ExpiryReminder $r) => (int) ($r->amount_cents ?? 0));

        $due90DaysCostCents = $activeItems
            ->filter(fn (ExpiryReminder $r) => $r->daysRemaining() >= 0 && $r->daysRemaining() <= 90)
            ->sum(fn (ExpiryReminder $r) => (int) ($r->amount_cents ?? 0));

        $categoryBreakdown = $activeItems
            ->groupBy('category')
            ->map(function ($group, $category) {
                return [
                    'category' => $category,
                    'count' => $group->count(),
                    'monthly_cents' => $group->sum(fn (ExpiryReminder $r) => $r->monthlyCostCents()),
                    'annual_cents' => $group->sum(fn (ExpiryReminder $r) => $r->annualCostCents()),
                ];
            })
            ->sortByDesc('annual_cents')
            ->values()
            ->all();

        // Apply filters for the table
        $filtered = $mappedAll->filter(function (array $row) use ($typeFilter, $categoryFilter, $statusFilter, $searchFilter) {
            if ($typeFilter !== '' && $row['reminder_type'] !== $typeFilter) {
                return false;
            }
            if ($categoryFilter !== '' && $row['category'] !== $categoryFilter) {
                return false;
            }
            if ($statusFilter !== '') {
                $matchesComputed = $row['computed_status'] === $statusFilter;
                $matchesStatus = $row['status'] === $statusFilter;
                $matchesUrgency = $row['urgency_state'] === $statusFilter;
                if (! $matchesComputed && ! $matchesStatus && ! $matchesUrgency) {
                    return false;
                }
            }
            if ($searchFilter !== '') {
                $needle = mb_strtolower($searchFilter);
                $haystack = mb_strtolower(implode(' ', array_filter([
                    $row['title'],
                    $row['vendor_name'] ?? '',
                    $row['department'] ?? '',
                    $row['reference_number'] ?? '',
                    $row['recipient_email'] ?? '',
                    $row['notes'] ?? '',
                    $row['document']['name'] ?? '',
                    $row['client']['name'] ?? '',
                    $row['assignee']['name'] ?? '',
                ])));
                if (! str_contains($haystack, $needle)) {
                    return false;
                }
            }

            return true;
        })->values();

        return Inertia::render('RenewalReminders/Workspace', [
            'reminders' => $filtered,
            'stats' => [
                'total' => $mappedAll->count(),
                'expired' => $allReminders->filter(fn (ExpiryReminder $r) => $r->urgencyState() === 'expired')->count(),
                'expiring_soon' => $allReminders->filter(fn (ExpiryReminder $r) => $r->urgencyState() === 'expiring_soon')->count(),
                'active' => $activeItems->count(),
                'in_progress' => $mappedAll->whereIn('status', ['in_progress', 'pending_approval', 'on_hold'])->count(),
                'renewed' => $mappedAll->where('status', 'renewed')->count(),
                'dismissed' => $mappedAll->where('status', 'dismissed')->count(),
                'document_count' => $mappedAll->where('reminder_type', ExpiryReminder::TYPE_DOCUMENT)->count(),
                'saas_count' => $mappedAll->where('reminder_type', ExpiryReminder::TYPE_SAAS)->count(),
                'auto_renew_count' => $activeItems->where('auto_renew', true)->count(),
            ],
            'costSummary' => [
                'monthly_recurring_cents' => $monthlyRecurringCents,
                'annualized_total_cents' => $annualizedTotalCents,
                'saas_monthly_cents' => $saasMonthlyCents,
                'saas_annual_cents' => $saasAnnualCents,
                'documents_monthly_cents' => $documentsMonthlyCents,
                'documents_annual_cents' => $documentsAnnualCents,
                'overdue_cost_cents' => $overdueCostCents,
                'due_30_days_cents' => $due30DaysCostCents,
                'due_90_days_cents' => $due90DaysCostCents,
                'by_category' => $categoryBreakdown,
            ],
            'filters' => [
                'type' => $typeFilter,
                'category' => $categoryFilter,
                'status' => $statusFilter,
                'search' => $searchFilter,
            ],
        ]);
    }

    public function create(Request $request): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        $initialType = $request->query('type') === ExpiryReminder::TYPE_SAAS
            ? ExpiryReminder::TYPE_SAAS
            : ExpiryReminder::TYPE_DOCUMENT;

        return Inertia::render('RenewalReminders/Create', [
            'initialType' => $initialType,
            'documents' => Document::where('organization_id', $organization->id)
                ->latest()
                ->limit(150)
                ->get(['id', 'name', 'extension', 'size_bytes']),
            'clients' => Client::where('organization_id', $organization->id)
                ->orderBy('name')
                ->get(['id', 'name']),
            'members' => $organization->users()
                ->orderBy('users.name')
                ->get(['users.id', 'users.name', 'users.email']),
        ]);
    }

    public function show(Request $request, ExpiryReminder $reminder): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->authorizeReminder($organization, $reminder);

        $reminder->load([
            'document:id,name,original_filename,extension,mime_type,size_bytes,current_version,folder_id,created_at,updated_at',
            'client:id,name,email',
            'creator:id,name,email',
            'assignee:id,name,email',
            'attachments' => fn ($q) => $q->with([
                'document:id,name,original_filename,extension,mime_type,size_bytes,current_version,folder_id,created_at,updated_at',
                'uploader:id,name,email',
            ])->latest(),
            'noteEntries' => fn ($q) => $q->with('author:id,name,email')->latest(),
            'logs' => fn ($q) => $q->latest('sent_at')->limit(25),
        ]);

        return Inertia::render('RenewalReminders/Show', [
            'reminder' => $this->serializeReminderDetail($reminder),
            'documents' => Document::where('organization_id', $organization->id)
                ->latest()
                ->limit(150)
                ->get(['id', 'name', 'extension', 'size_bytes', 'mime_type']),
            'clients' => Client::where('organization_id', $organization->id)
                ->orderBy('name')
                ->get(['id', 'name']),
            'members' => $organization->users()
                ->orderBy('users.name')
                ->get(['users.id', 'users.name', 'users.email']),
        ]);
    }

    public function store(
        Request $request,
        AuditLogger $auditLogger,
        DocumentService $documentService,
        EntitlementService $entitlements
    ): RedirectResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if ($quotaReason = $entitlements->quotaBlockReason($organization, 'app.renewal-reminders')) {
            return back()->with('error', $quotaReason);
        }

        $validated = $this->validateReminder($request);
        $payload = $this->buildPayload($organization, $validated);
        $payload['organization_id'] = $organization->id;
        $payload['created_by'] = $request->user()->id;
        $payload['status'] = $validated['status'] ?? 'active';

        if ($request->hasFile('file')) {
            try {
                $folder = $this->ensureRenewalsFolder($organization, $request->user());
                $uploadedDoc = $documentService->upload(
                    organization: $organization,
                    owner: $request->user(),
                    file: $request->file('file'),
                    folderId: $folder->id,
                    source: 'renewal_reminders',
                    description: "Renewal document for {$payload['title']}"
                );
                $payload['document_id'] = $uploadedDoc->id;
            } catch (RuntimeException $e) {
                return back()->withInput()->with('error', $e->getMessage());
            }
        }

        $reminder = ExpiryReminder::create($payload);

        if ($reminder->document_id) {
            ExpiryReminderAttachment::firstOrCreate(
                [
                    'expiry_reminder_id' => $reminder->id,
                    'document_id' => $reminder->document_id,
                ],
                [
                    'uploaded_by' => $request->user()->id,
                    'role' => 'primary_document',
                    'label' => 'Primary Renewal Document',
                ]
            );
        }

        ExpiryReminderNote::create([
            'expiry_reminder_id' => $reminder->id,
            'user_id' => $request->user()->id,
            'entry_type' => 'status_change',
            'content' => 'Created renewal record with status '.(self::STATUS_LABELS[$reminder->status] ?? $reminder->status).'.',
            'metadata' => ['status' => $reminder->status],
        ]);

        $auditLogger->log('renewals.reminder_created', $organization, $request->user(), $reminder, [
            'reminder_type' => $reminder->reminder_type,
            'category' => $reminder->category,
            'amount_cents' => $reminder->amount_cents,
            'billing_cycle' => $reminder->billing_cycle,
        ]);

        return redirect()
            ->route('renewals.show', $reminder)
            ->with('success', "Renewal reminder \"{$reminder->title}\" scheduled.");
    }

    public function update(Request $request, ExpiryReminder $reminder, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->authorizeReminder($organization, $reminder);

        $previousStatus = $reminder->status;
        $validated = $this->validateReminder($request);
        $payload = $this->buildPayload($organization, $validated);

        if (! empty($validated['status'])) {
            $payload['status'] = $validated['status'];
        }

        $reminder->update($payload);

        if ($reminder->document_id) {
            ExpiryReminderAttachment::firstOrCreate(
                [
                    'expiry_reminder_id' => $reminder->id,
                    'document_id' => $reminder->document_id,
                ],
                [
                    'uploaded_by' => $request->user()->id,
                    'role' => 'primary_document',
                    'label' => 'Primary Renewal Document',
                ]
            );
        }

        if ($previousStatus !== $reminder->status) {
            $fromLabel = self::STATUS_LABELS[$previousStatus] ?? $previousStatus;
            $toLabel = self::STATUS_LABELS[$reminder->status] ?? $reminder->status;

            ExpiryReminderNote::create([
                'expiry_reminder_id' => $reminder->id,
                'user_id' => $request->user()->id,
                'entry_type' => 'status_change',
                'content' => "Changed status from {$fromLabel} to {$toLabel}.",
                'metadata' => [
                    'from' => $previousStatus,
                    'to' => $reminder->status,
                ],
            ]);
        }

        $auditLogger->log('renewals.reminder_updated', $organization, $request->user(), $reminder);

        return back()->with('success', "Updated \"{$reminder->title}\".");
    }

    public function updateStatus(Request $request, ExpiryReminder $reminder, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->authorizeReminder($organization, $reminder);

        $validated = $request->validate([
            'status' => ['required', Rule::in(ExpiryReminder::VALID_STATUSES)],
            'priority' => ['nullable', Rule::in(ExpiryReminder::VALID_PRIORITIES)],
            'assigned_to' => ['nullable', 'integer'],
            'comment' => ['nullable', 'string', 'max:2000'],
        ]);

        $previousStatus = $reminder->status;
        $updates = [
            'status' => $validated['status'],
        ];

        if ($validated['status'] === 'renewed' && $previousStatus !== 'renewed') {
            $updates['renewed_at'] = now();
        }

        if (! empty($validated['priority'])) {
            $updates['priority'] = $validated['priority'];
        }

        if (array_key_exists('assigned_to', $validated)) {
            $updates['assigned_to'] = ! empty($validated['assigned_to'])
                ? $this->resolveOrgMemberId($organization, (int) $validated['assigned_to'])
                : null;
        }

        $reminder->update($updates);

        $fromLabel = self::STATUS_LABELS[$previousStatus] ?? $previousStatus;
        $toLabel = self::STATUS_LABELS[$reminder->status] ?? $reminder->status;
        $commentText = trim((string) ($validated['comment'] ?? ''));

        if ($previousStatus !== $reminder->status || $commentText !== '') {
            $summary = $previousStatus !== $reminder->status
                ? "Status updated from {$fromLabel} to {$toLabel}."
                : "Updated workflow details ({$toLabel}).";

            if ($commentText !== '') {
                $summary .= "\n".$commentText;
            }

            ExpiryReminderNote::create([
                'expiry_reminder_id' => $reminder->id,
                'user_id' => $request->user()->id,
                'entry_type' => 'status_change',
                'content' => $summary,
                'metadata' => [
                    'from' => $previousStatus,
                    'to' => $reminder->status,
                    'priority' => $reminder->priority,
                ],
            ]);
        }

        $auditLogger->log('renewals.reminder_status_changed', $organization, $request->user(), $reminder, [
            'from' => $previousStatus,
            'status' => $reminder->status,
            'priority' => $reminder->priority,
        ]);

        return back()->with('success', "Status updated to {$toLabel}.");
    }

    public function updateChecklist(Request $request, ExpiryReminder $reminder, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->authorizeReminder($organization, $reminder);

        $validated = $request->validate([
            'checklist' => ['present', 'array', 'max:50'],
            'checklist.*.id' => ['nullable', 'string', 'max:64'],
            'checklist.*.title' => ['required', 'string', 'max:255'],
            'checklist.*.completed' => ['required', 'boolean'],
            'checklist.*.completed_at' => ['nullable', 'string', 'max:64'],
        ]);

        $normalized = collect($validated['checklist'])
            ->map(function (array $item): array {
                $completed = (bool) $item['completed'];

                return [
                    'id' => ! empty($item['id']) ? (string) $item['id'] : (string) Str::uuid(),
                    'title' => trim($item['title']),
                    'completed' => $completed,
                    'completed_at' => $completed
                        ? ($item['completed_at'] ?? now()->toIso8601String())
                        : null,
                ];
            })
            ->values()
            ->all();

        $reminder->update(['checklist' => $normalized]);

        $auditLogger->log('renewals.checklist_updated', $organization, $request->user(), $reminder, [
            'items_count' => count($normalized),
        ]);

        return back()->with('success', 'Renewal checklist updated.');
    }

    public function storeNote(Request $request, ExpiryReminder $reminder, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->authorizeReminder($organization, $reminder);

        $validated = $request->validate([
            'content' => ['required', 'string', 'max:5000'],
        ]);

        $note = ExpiryReminderNote::create([
            'expiry_reminder_id' => $reminder->id,
            'user_id' => $request->user()->id,
            'entry_type' => 'note',
            'content' => trim($validated['content']),
        ]);

        $auditLogger->log('renewals.note_added', $organization, $request->user(), $reminder, [
            'note_id' => $note->id,
        ]);

        return back()->with('success', 'Note added to renewal timeline.');
    }

    public function destroyNote(
        Request $request,
        ExpiryReminder $reminder,
        ExpiryReminderNote $note,
        AuditLogger $auditLogger
    ): RedirectResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->authorizeReminder($organization, $reminder);

        if ($note->expiry_reminder_id !== $reminder->id) {
            abort(404);
        }

        $note->delete();

        $auditLogger->log('renewals.note_deleted', $organization, $request->user(), $reminder, [
            'note_id' => $note->id,
        ]);

        return back()->with('success', 'Note removed.');
    }

    public function attachDocument(
        Request $request,
        ExpiryReminder $reminder,
        DocumentService $documentService,
        AuditLogger $auditLogger
    ): RedirectResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->authorizeReminder($organization, $reminder);

        $validated = $request->validate([
            'file' => ['nullable', 'required_without:document_id', 'file', 'max:102400'],
            'document_id' => ['nullable', 'required_without:file', 'uuid'],
            'role' => ['nullable', Rule::in(ExpiryReminderAttachment::VALID_ROLES)],
            'label' => ['nullable', 'string', 'max:150'],
            'set_as_primary' => ['nullable', 'boolean'],
        ]);

        $role = $validated['role'] ?? 'supporting_file';
        $label = ! empty($validated['label']) ? trim($validated['label']) : null;

        if ($request->hasFile('file')) {
            if (! $request->user()->hasPermissionIn($organization, 'documents.upload')) {
                abort(403);
            }

            try {
                $folder = $this->ensureRenewalsFolder($organization, $request->user());
                $document = $documentService->upload(
                    organization: $organization,
                    owner: $request->user(),
                    file: $request->file('file'),
                    folderId: $folder->id,
                    source: 'renewal_reminders',
                    sourceReferenceId: $reminder->id,
                    description: $label ?: "Attached to renewal: {$reminder->title}"
                );
            } catch (RuntimeException $e) {
                return back()->with('error', $e->getMessage());
            }

            $actionSummary = "Uploaded file \"{$document->name}\"";
        } else {
            $document = Document::where('organization_id', $organization->id)
                ->findOrFail($validated['document_id']);
            $actionSummary = "Linked workspace document \"{$document->name}\"";
        }

        $shouldBePrimary = (bool) ($validated['set_as_primary'] ?? false)
            || $role === 'primary_document'
            || $reminder->document_id === null;

        if ($shouldBePrimary && $role === 'supporting_file' && $reminder->document_id === null) {
            $role = 'primary_document';
        }

        ExpiryReminderAttachment::updateOrCreate(
            [
                'expiry_reminder_id' => $reminder->id,
                'document_id' => $document->id,
            ],
            [
                'uploaded_by' => $request->user()->id,
                'role' => $role,
                'label' => $label,
            ]
        );

        if ($shouldBePrimary) {
            $reminder->update(['document_id' => $document->id]);
        }

        ExpiryReminderNote::create([
            'expiry_reminder_id' => $reminder->id,
            'user_id' => $request->user()->id,
            'entry_type' => 'document',
            'content' => $actionSummary.($label ? " ({$label})" : '').'.',
            'metadata' => [
                'document_id' => $document->id,
                'document_name' => $document->name,
                'role' => $role,
            ],
        ]);

        $auditLogger->log('renewals.document_attached', $organization, $request->user(), $reminder, [
            'document_id' => $document->id,
            'role' => $role,
            'is_primary' => $shouldBePrimary,
        ]);

        return back()->with('success', "Document \"{$document->name}\" attached to renewal.");
    }

    public function setPrimaryDocument(
        Request $request,
        ExpiryReminder $reminder,
        Document $document,
        AuditLogger $auditLogger
    ): RedirectResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->authorizeReminder($organization, $reminder);
        $this->authorizeAttachedDocument($organization, $reminder, $document);

        $reminder->update(['document_id' => $document->id]);

        ExpiryReminderAttachment::updateOrCreate(
            [
                'expiry_reminder_id' => $reminder->id,
                'document_id' => $document->id,
            ],
            [
                'uploaded_by' => $request->user()->id,
                'role' => 'primary_document',
            ]
        );

        $auditLogger->log('renewals.primary_document_set', $organization, $request->user(), $reminder, [
            'document_id' => $document->id,
        ]);

        return back()->with('success', "\"{$document->name}\" set as primary renewal document.");
    }

    public function detachDocument(
        Request $request,
        ExpiryReminder $reminder,
        Document $document,
        AuditLogger $auditLogger
    ): RedirectResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->authorizeReminder($organization, $reminder);
        $this->authorizeAttachedDocument($organization, $reminder, $document);

        ExpiryReminderAttachment::where('expiry_reminder_id', $reminder->id)
            ->where('document_id', $document->id)
            ->delete();

        if ($reminder->document_id === $document->id) {
            $nextAttachment = ExpiryReminderAttachment::where('expiry_reminder_id', $reminder->id)
                ->latest()
                ->first();

            $reminder->update(['document_id' => $nextAttachment?->document_id]);
        }

        ExpiryReminderNote::create([
            'expiry_reminder_id' => $reminder->id,
            'user_id' => $request->user()->id,
            'entry_type' => 'document',
            'content' => "Detached document \"{$document->name}\" from renewal.",
            'metadata' => ['document_id' => $document->id],
        ]);

        $auditLogger->log('renewals.document_detached', $organization, $request->user(), $reminder, [
            'document_id' => $document->id,
        ]);

        return back()->with('success', "Detached \"{$document->name}\" from renewal.");
    }

    public function previewDocument(
        Request $request,
        ExpiryReminder $reminder,
        Document $document,
        DocumentStorageService $storage,
        DocumentService $documentService
    ): StreamedResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->authorizeReminder($organization, $reminder);
        $this->authorizeAttachedDocument($organization, $reminder, $document);

        $documentService->recordAccess($document, 'preview', $request->user());

        return $storage->streamInline(
            $document->storage_disk,
            $document->storage_path,
            $document->name,
            $document->mime_type
        );
    }

    public function downloadDocument(
        Request $request,
        ExpiryReminder $reminder,
        Document $document,
        DocumentStorageService $storage,
        DocumentService $documentService
    ): StreamedResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->authorizeReminder($organization, $reminder);
        $this->authorizeAttachedDocument($organization, $reminder, $document);

        $documentService->recordAccess($document, 'download', $request->user());

        return $storage->streamDownload(
            $document->storage_disk,
            $document->storage_path,
            $document->name,
            $document->mime_type
        );
    }

    public function markRenewed(
        Request $request,
        ExpiryReminder $reminder,
        AuditLogger $auditLogger,
        DocumentService $documentService
    ): RedirectResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->authorizeReminder($organization, $reminder);

        $validated = $request->validate([
            'next_expires_on' => ['nullable', 'date'],
            'amount_dollars' => ['nullable', 'numeric', 'min:0'],
            'renewal_note' => ['nullable', 'string', 'max:2000'],
            'file' => ['nullable', 'file', 'max:102400'],
        ]);

        $updates = [
            'renewed_at' => now(),
        ];

        if (array_key_exists('amount_dollars', $validated) && $validated['amount_dollars'] !== null && $validated['amount_dollars'] !== '') {
            $updates['amount_cents'] = (int) round(((float) $validated['amount_dollars']) * 100);
        }

        if (! empty($validated['next_expires_on'])) {
            $updates['expires_on'] = $validated['next_expires_on'];
            $updates['status'] = 'active';
            $msg = "Renewed \"{$reminder->title}\" and rolled over next renewal to {$validated['next_expires_on']}.";
            $timelineSummary = "Completed renewal and rolled over next expiry date to {$validated['next_expires_on']}.";
        } else {
            $updates['status'] = 'renewed';
            $msg = "Marked \"{$reminder->title}\" as renewed.";
            $timelineSummary = 'Marked renewal as completed.';
        }

        if ($request->hasFile('file')) {
            if (! $request->user()->hasPermissionIn($organization, 'documents.upload')) {
                abort(403);
            }

            try {
                $folder = $this->ensureRenewalsFolder($organization, $request->user());
                $renewedDoc = $documentService->upload(
                    organization: $organization,
                    owner: $request->user(),
                    file: $request->file('file'),
                    folderId: $folder->id,
                    source: 'renewal_reminders',
                    sourceReferenceId: $reminder->id,
                    description: "Renewed certificate/document for {$reminder->title}"
                );

                $updates['document_id'] = $renewedDoc->id;

                ExpiryReminderAttachment::updateOrCreate(
                    [
                        'expiry_reminder_id' => $reminder->id,
                        'document_id' => $renewedDoc->id,
                    ],
                    [
                        'uploaded_by' => $request->user()->id,
                        'role' => 'renewed_certificate',
                        'label' => 'Renewed Document ('.now()->toDateString().')',
                    ]
                );

                $timelineSummary .= " Uploaded renewed file \"{$renewedDoc->name}\".";
            } catch (RuntimeException $e) {
                return back()->with('error', $e->getMessage());
            }
        }

        $reminder->update($updates);

        $noteBody = trim((string) ($validated['renewal_note'] ?? ''));
        if ($noteBody !== '') {
            $timelineSummary .= "\n".$noteBody;
        }

        ExpiryReminderNote::create([
            'expiry_reminder_id' => $reminder->id,
            'user_id' => $request->user()->id,
            'entry_type' => 'renewal',
            'content' => $timelineSummary,
            'metadata' => [
                'next_expires_on' => $validated['next_expires_on'] ?? null,
                'amount_cents' => $reminder->amount_cents,
            ],
        ]);

        $auditLogger->log('renewals.reminder_renewed', $organization, $request->user(), $reminder, [
            'next_expires_on' => $validated['next_expires_on'] ?? null,
        ]);

        return back()->with('success', $msg);
    }

    public function dismiss(Request $request, ExpiryReminder $reminder, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->authorizeReminder($organization, $reminder);

        $newStatus = $reminder->status === 'dismissed' ? 'active' : 'dismissed';
        $reminder->update(['status' => $newStatus]);

        ExpiryReminderNote::create([
            'expiry_reminder_id' => $reminder->id,
            'user_id' => $request->user()->id,
            'entry_type' => 'status_change',
            'content' => $newStatus === 'dismissed'
                ? 'Cancelled / dismissed renewal reminder.'
                : 'Reactivated renewal reminder.',
            'metadata' => ['status' => $newStatus],
        ]);

        $auditLogger->log('renewals.reminder_status_changed', $organization, $request->user(), $reminder, [
            'status' => $newStatus,
        ]);

        return back()->with(
            'success',
            $newStatus === 'dismissed'
                ? "Cancelled/dismissed \"{$reminder->title}\"."
                : "Reactivated \"{$reminder->title}\"."
        );
    }

    public function sendNow(
        Request $request,
        ExpiryReminder $reminder,
        ExpiryReminderService $service,
        AuditLogger $auditLogger
    ): RedirectResponse {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->authorizeReminder($organization, $reminder);

        $service->sendImmediateReminder($reminder);

        $auditLogger->log('renewals.reminder_notified_manually', $organization, $request->user(), $reminder);

        return back()->with('success', "Renewal alert sent to {$reminder->recipient_email}.");
    }

    public function destroy(Request $request, ExpiryReminder $reminder, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $this->authorizeReminder($organization, $reminder);

        $title = $reminder->title;
        $auditLogger->log('renewals.reminder_deleted', $organization, $request->user(), $reminder);
        $reminder->delete();

        return redirect()
            ->route('renewals.index')
            ->with('success', "Deleted renewal reminder \"{$title}\".");
    }

    private function authorizeReminder(Organization $organization, ExpiryReminder $reminder): void
    {
        if ($reminder->organization_id !== $organization->id) {
            abort(403);
        }
    }

    private function authorizeAttachedDocument(
        Organization $organization,
        ExpiryReminder $reminder,
        Document $document
    ): void {
        if ($document->organization_id !== $organization->id) {
            abort(403);
        }

        $isPrimary = $reminder->document_id === $document->id;
        $isAttached = $reminder->attachments()->where('document_id', $document->id)->exists();

        if (! $isPrimary && ! $isAttached) {
            abort(404);
        }
    }

    private function resolveOrgMemberId(Organization $organization, int $userId): int
    {
        $exists = $organization->users()->where('users.id', $userId)->exists();
        if (! $exists) {
            abort(422, 'Selected assignee does not belong to this organization.');
        }

        return $userId;
    }

    private function ensureRenewalsFolder(Organization $organization, $user): Folder
    {
        return Folder::firstOrCreate(
            [
                'organization_id' => $organization->id,
                'parent_id' => null,
                'source' => 'renewal_reminders',
            ],
            [
                'owner_id' => $user->id,
                'name' => 'Renewal & Expiry Documents',
            ]
        );
    }

    /**
     * @return array<string, mixed>
     */
    private function validateReminder(Request $request): array
    {
        return $request->validate([
            'title' => ['required', 'string', 'max:255'],
            'reminder_type' => ['required', 'in:document,saas_subscription'],
            'category' => ['required', 'in:'.implode(',', self::VALID_CATEGORIES)],
            'status' => ['nullable', Rule::in(ExpiryReminder::VALID_STATUSES)],
            'priority' => ['nullable', Rule::in(ExpiryReminder::VALID_PRIORITIES)],
            'assigned_to' => ['nullable', 'integer'],
            'vendor_name' => ['nullable', 'string', 'max:150'],
            'vendor_url' => ['nullable', 'url', 'max:255'],
            'expires_on' => ['required', 'date'],
            'started_on' => ['nullable', 'date', 'before_or_equal:expires_on', 'before_or_equal:today'],
            'recipient_email' => ['required', 'email', 'max:255'],
            'document_id' => ['nullable', 'uuid'],
            'client_id' => ['nullable', 'uuid'],
            'notify_days_before' => ['nullable', 'array'],
            'notify_days_before.*' => ['integer', 'min:0', 'max:365'],
            'amount_dollars' => ['nullable', 'numeric', 'min:0'],
            'currency' => ['nullable', 'string', 'in:USD,AED,EUR,GBP,CAD,AUD'],
            'billing_cycle' => ['nullable', 'in:monthly,quarterly,annual,one_time'],
            'auto_renew' => ['nullable', 'boolean'],
            'seats_count' => ['nullable', 'integer', 'min:1', 'max:100000'],
            'cost_per_seat_dollars' => ['nullable', 'numeric', 'min:0'],
            'department' => ['nullable', 'string', 'max:80'],
            'reference_number' => ['nullable', 'string', 'max:120'],
            'notice_period_days' => ['nullable', 'integer', 'min:0', 'max:365'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'file' => ['nullable', 'file', 'max:102400'],
        ]);
    }

    /**
     * @param  array<string, mixed>  $validated
     * @return array<string, mixed>
     */
    private function buildPayload(Organization $organization, array $validated): array
    {
        $docId = ! empty($validated['document_id'])
            ? Document::where('organization_id', $organization->id)->findOrFail($validated['document_id'])->id
            : null;
        $clientId = ! empty($validated['client_id'])
            ? Client::where('organization_id', $organization->id)->findOrFail($validated['client_id'])->id
            : null;
        $assignedTo = ! empty($validated['assigned_to'])
            ? $this->resolveOrgMemberId($organization, (int) $validated['assigned_to'])
            : null;

        $seats = isset($validated['seats_count']) && $validated['seats_count'] !== ''
            ? (int) $validated['seats_count']
            : null;
        $costPerSeatCents = isset($validated['cost_per_seat_dollars']) && $validated['cost_per_seat_dollars'] !== ''
            ? (int) round(((float) $validated['cost_per_seat_dollars']) * 100)
            : null;

        $amountCents = null;
        if (isset($validated['amount_dollars']) && $validated['amount_dollars'] !== '') {
            $amountCents = (int) round(((float) $validated['amount_dollars']) * 100);
        } elseif ($seats !== null && $costPerSeatCents !== null) {
            $amountCents = $seats * $costPerSeatCents;
        }

        $notifyDays = ! empty($validated['notify_days_before'])
            ? array_values(array_unique(array_map('intval', $validated['notify_days_before'])))
            : [30, 14, 7, 1, 0];
        rsort($notifyDays);

        $noticeDays = isset($validated['notice_period_days']) && $validated['notice_period_days'] !== ''
            ? (int) $validated['notice_period_days']
            : null;

        return [
            'document_id' => $docId,
            'client_id' => $clientId,
            'assigned_to' => $assignedTo,
            'title' => trim($validated['title']),
            'reminder_type' => $validated['reminder_type'],
            'category' => $validated['category'],
            'priority' => $validated['priority'] ?? 'medium',
            'vendor_name' => ! empty($validated['vendor_name']) ? trim($validated['vendor_name']) : null,
            'vendor_url' => ! empty($validated['vendor_url']) ? trim($validated['vendor_url']) : null,
            'expires_on' => $validated['expires_on'],
            'started_on' => $validated['started_on'] ?? null,
            'notify_days_before' => $notifyDays,
            'recipient_email' => strtolower(trim($validated['recipient_email'])),
            'amount_cents' => $amountCents,
            'currency' => strtoupper($validated['currency'] ?? 'USD'),
            'billing_cycle' => $validated['billing_cycle'] ?? 'annual',
            'auto_renew' => (bool) ($validated['auto_renew'] ?? false),
            'seats_count' => $seats,
            'cost_per_seat_cents' => $costPerSeatCents,
            'department' => ! empty($validated['department']) ? trim($validated['department']) : null,
            'reference_number' => ! empty($validated['reference_number']) ? trim($validated['reference_number']) : null,
            'notice_period_days' => $noticeDays,
            'notes' => ! empty($validated['notes']) ? trim($validated['notes']) : null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeReminder(ExpiryReminder $r): array
    {
        $checklist = is_array($r->checklist) ? $r->checklist : [];
        $attachmentsCount = (int) ($r->attachments_count ?? 0);
        if ($attachmentsCount === 0 && $r->document_id !== null) {
            $attachmentsCount = 1;
        }

        return [
            ...$r->toArray(),
            'reminder_type' => $r->isSaasSubscription() ? ExpiryReminder::TYPE_SAAS : ExpiryReminder::TYPE_DOCUMENT,
            'priority' => $r->priority ?: 'medium',
            'currency' => $r->currency ?: 'USD',
            'days_remaining' => $r->daysRemaining(),
            'computed_status' => $r->computedStatus(),
            'urgency_state' => $r->urgencyState(),
            'monthly_cost_cents' => $r->monthlyCostCents(),
            'annual_cost_cents' => $r->annualCostCents(),
            'suggested_next_expiry' => $r->suggestedNextExpiryDate(),
            'checklist' => $checklist,
            'attachments_count' => $attachmentsCount,
            'note_entries_count' => (int) ($r->note_entries_count ?? 0),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeReminderDetail(ExpiryReminder $r): array
    {
        $base = $this->serializeReminder($r);

        $serializedPrimary = $r->document ? $this->serializeDocument($r->document) : null;

        $files = $r->attachments
            ->filter(fn (ExpiryReminderAttachment $att) => $att->document !== null)
            ->map(fn (ExpiryReminderAttachment $att) => [
                'attachment_id' => $att->id,
                'role' => $att->role,
                'label' => $att->label,
                'is_primary' => $att->document_id === $r->document_id,
                'attached_at' => $att->created_at?->toIso8601String(),
                'uploader' => $att->uploader ? [
                    'id' => $att->uploader->id,
                    'name' => $att->uploader->name,
                    'email' => $att->uploader->email,
                ] : null,
                'document' => $this->serializeDocument($att->document),
            ])
            ->values();

        if ($serializedPrimary && ! $files->contains(fn (array $f) => $f['document']['id'] === $serializedPrimary['id'])) {
            $files->prepend([
                'attachment_id' => 'primary-'.$serializedPrimary['id'],
                'role' => 'primary_document',
                'label' => 'Primary Linked Document',
                'is_primary' => true,
                'attached_at' => $serializedPrimary['created_at'],
                'uploader' => null,
                'document' => $serializedPrimary,
            ]);
        }

        // Sort primary document first, then newest attachments
        $sortedFiles = $files
            ->sortByDesc(fn (array $f) => ($f['is_primary'] ? '1_' : '0_').($f['attached_at'] ?? ''))
            ->values()
            ->all();

        $noticeDeadline = ($r->notice_period_days !== null && $r->expires_on)
            ? $r->expires_on->copy()->subDays($r->notice_period_days)->toDateString()
            : null;

        return [
            ...$base,
            'document' => $serializedPrimary,
            'files' => $sortedFiles,
            'attachments_count' => count($sortedFiles),
            'notice_deadline' => $noticeDeadline,
            'note_entries' => $r->noteEntries->map(fn (ExpiryReminderNote $note) => [
                'id' => $note->id,
                'entry_type' => $note->entry_type,
                'content' => $note->content,
                'metadata' => $note->metadata,
                'created_at' => $note->created_at?->toIso8601String(),
                'author' => $note->author ? [
                    'id' => $note->author->id,
                    'name' => $note->author->name,
                    'email' => $note->author->email,
                ] : null,
            ])->values()->all(),
            'note_entries_count' => $r->noteEntries->count(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeDocument(Document $doc): array
    {
        return [
            'id' => $doc->id,
            'name' => $doc->name,
            'original_filename' => $doc->original_filename,
            'extension' => $doc->extension,
            'mime_type' => $doc->mime_type,
            'size_bytes' => $doc->size_bytes,
            'current_version' => $doc->current_version,
            'folder_id' => $doc->folder_id,
            'is_previewable' => $doc->isPreviewable(),
            'created_at' => $doc->created_at?->toIso8601String(),
            'updated_at' => $doc->updated_at?->toIso8601String(),
        ];
    }
}
