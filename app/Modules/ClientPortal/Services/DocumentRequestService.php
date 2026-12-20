<?php

namespace App\Modules\ClientPortal\Services;

use App\Core\Models\Organization;
use App\Core\Services\AuditLogger;
use App\Core\Services\EntitlementService;
use App\Models\User;
use App\Modules\ClientPortal\Models\Client;
use App\Modules\ClientPortal\Models\ClientAccessToken;
use App\Modules\ClientPortal\Models\DocumentRequest;
use App\Modules\ClientPortal\Models\DocumentRequestItem;
use App\Modules\ClientPortal\Models\DocumentReview;
use App\Modules\ClientPortal\Models\DocumentSubmission;
use App\Modules\ClientPortal\Models\ReminderLog;
use App\Modules\ClientPortal\Models\ReminderSchedule;
use App\Modules\ClientPortal\Notifications\PortalEventNotification;
use App\Modules\Documents\Services\DocumentService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use RuntimeException;

class DocumentRequestService
{
    public function __construct(
        private readonly DocumentService $documentService,
        private readonly AuditLogger $auditLogger,
        private readonly EntitlementService $entitlements
    ) {}

    public function createRequest(Organization $organization, User $creator, Client $client, array $data): array
    {
        return DB::transaction(function () use ($organization, $creator, $client, $data) {
            // Ensure the client has a shared folder in Documents (Cross-App Integration)
            if (! $client->documents_folder_id) {
                $folder = $this->documentService->ensureClientFolder($organization, $creator, $client->id, $client->name);
                $client->update(['documents_folder_id' => $folder->id]);
            }

            $sendNow = (bool) ($data['send_now'] ?? true);

            $request = DocumentRequest::create([
                'organization_id' => $organization->id,
                'client_id' => $client->id,
                'assigned_to' => $data['assigned_to'] ?? $creator->id,
                'created_by' => $creator->id,
                'title' => $data['title'],
                'description' => $data['description'] ?? null,
                'status' => $sendNow ? DocumentRequest::STATUS_SENT : DocumentRequest::STATUS_DRAFT,
                'portal_theme' => ! empty($data['portal_theme']) ? $data['portal_theme'] : null,
                'portal_form_id' => ! empty($data['portal_form_id']) ? $data['portal_form_id'] : null,
                'due_date' => $data['due_date'] ?? null,
                'reminder_enabled' => $data['reminder_enabled'] ?? true,
                'internal_notes' => $data['internal_notes'] ?? null,
                'sent_at' => $sendNow ? now() : null,
            ]);

            foreach (($data['items'] ?? []) as $index => $item) {
                DocumentRequestItem::create([
                    'document_request_id' => $request->id,
                    'name' => $item['name'],
                    'description' => $item['description'] ?? null,
                    'is_required' => $item['is_required'] ?? true,
                    'allowed_extensions' => ! empty($item['allowed_extensions']) ? $item['allowed_extensions'] : null,
                    'max_file_size_mb' => $item['max_file_size_mb'] ?? 25,
                    'allow_multiple' => $item['allow_multiple'] ?? false,
                    'status' => 'not_uploaded',
                    'sort_order' => $index + 1,
                ]);
            }

            // Default reminder schedule: 3 days before, on deadline, 3 days after
            if ($request->reminder_enabled) {
                foreach ([-3, 0, 3] as $offset) {
                    ReminderSchedule::create([
                        'document_request_id' => $request->id,
                        'days_offset' => $offset,
                        'is_enabled' => true,
                    ]);
                }
            }

            $tokenResult = $this->generateAccessToken($request, (bool) ($data['otp_required'] ?? false));

            $this->auditLogger->log('client_portal.request_created', $organization, $creator, $request, [
                'client_id' => $client->id,
                'title' => $request->title,
                'items_count' => count($data['items'] ?? []),
            ]);

            return [
                'request' => $request,
                'portal_url' => $tokenResult['url'],
                'token' => $tokenResult['token'],
            ];
        });
    }

    public function generateAccessToken(DocumentRequest $request, bool $otpRequired = false, ?int $expiresInDays = 30): array
    {
        $plainToken = Str::random(56);

        $token = ClientAccessToken::create([
            'organization_id' => $request->organization_id,
            'document_request_id' => $request->id,
            'client_id' => $request->client_id,
            'token_hash' => hash('sha256', $plainToken),
            'otp_required' => $otpRequired,
            'expires_at' => $expiresInDays ? now()->addDays($expiresInDays) : null,
        ]);

        return [
            'record' => $token,
            'token' => $plainToken,
            'url' => url("/portal/{$plainToken}"),
        ];
    }

    public function transitionStatus(DocumentRequest $request, string $targetStatus, ?User $actor = null): void
    {
        if (! $request->canTransitionTo($targetStatus)) {
            throw new RuntimeException("Invalid status transition from {$request->status} to {$targetStatus}.");
        }

        $updates = ['status' => $targetStatus];
        if ($targetStatus === DocumentRequest::STATUS_SENT && ! $request->sent_at) {
            $updates['sent_at'] = now();
        }
        if ($targetStatus === DocumentRequest::STATUS_COMPLETED) {
            $updates['completed_at'] = now();
        }

        $request->update($updates);

        $this->auditLogger->log('client_portal.request_status_changed', $request->organization, $actor, $request, [
            'status' => $targetStatus,
        ]);
    }

    /**
     * Handle an external client upload: stores the file ONCE in the shared Documents infrastructure
     * (no physical duplication), links it to the client's shared folder, and creates a DocumentSubmission.
     */
    public function handleClientUpload(
        DocumentRequest $request,
        DocumentRequestItem $item,
        UploadedFile $file,
        ?string $uploaderName = null,
        ?string $uploaderEmail = null
    ): DocumentSubmission {
        if (in_array($request->status, [DocumentRequest::STATUS_COMPLETED, DocumentRequest::STATUS_CANCELLED], true)) {
            throw new RuntimeException('This document request is no longer accepting uploads.');
        }

        $organization = $request->organization;
        $client = $request->client;

        // Ensure shared client folder exists in Documents
        $folderId = $client->documents_folder_id;
        if (! $folderId) {
            $folder = $this->documentService->ensureClientFolder(
                $organization,
                $request->creator,
                $client->id,
                $client->name
            );
            $client->update(['documents_folder_id' => $folder->id]);
            $folderId = $folder->id;
        }

        $maxBytes = ($item->max_file_size_mb ?: 25) * 1024 * 1024;

        // Upload through shared DocumentService (zero file duplication)
        $document = $this->documentService->upload(
            organization: $organization,
            owner: $request->creator,
            file: $file,
            folderId: $folderId,
            source: 'client_portal',
            sourceReferenceId: $request->id,
            allowedExtensions: $item->allowed_extensions ?: null,
            maxSizeBytes: $maxBytes,
            description: "Submitted by {$client->name} for request: {$request->title} ({$item->name})"
        );

        return DB::transaction(function () use ($request, $item, $document, $client, $uploaderName, $uploaderEmail) {
            $nextVersion = ($item->submissions()->max('version_number') ?? 0) + 1;

            $submission = DocumentSubmission::create([
                'document_request_item_id' => $item->id,
                'document_id' => $document->id,
                'version_number' => $nextVersion,
                'uploaded_by_name' => $uploaderName ?: $client->name,
                'uploaded_by_email' => $uploaderEmail ?: $client->email,
                'status' => 'uploaded',
                'submitted_at' => now(),
            ]);

            $item->update(['status' => 'uploaded']);
            $this->recalculateRequestStatus($request);

            // Notify assigned team member / creator
            $notifiable = $request->assignee ?? $request->creator;
            if ($notifiable) {
                $notifiable->notify(new PortalEventNotification(
                    eventType: 'client_portal.submission_received',
                    title: "New document submitted by {$client->name}",
                    body: "{$client->name} uploaded \"{$item->name}\" for request \"{$request->title}\".",
                    actionUrl: url("/app/client-portal/requests/{$request->id}"),
                    actionText: 'Review Submission'
                ));
            }

            $this->auditLogger->log('client_portal.submission_uploaded', $request->organization, null, $submission, [
                'request_id' => $request->id,
                'item_id' => $item->id,
                'document_id' => $document->id,
                'version' => $nextVersion,
            ]);

            return $submission;
        });
    }

    public function reviewSubmission(
        DocumentSubmission $submission,
        User $reviewer,
        string $decision,
        ?string $notes = null
    ): DocumentReview {
        if (! in_array($decision, ['approved', 'rejected', 'resubmission_required'], true)) {
            throw new RuntimeException('Invalid review decision.');
        }

        return DB::transaction(function () use ($submission, $reviewer, $decision, $notes) {
            $review = DocumentReview::create([
                'document_submission_id' => $submission->id,
                'reviewer_id' => $reviewer->id,
                'decision' => $decision,
                'notes' => $notes,
                'created_at' => now(),
            ]);

            $submission->update(['status' => $decision]);

            $item = $submission->item;
            $item->update(['status' => $decision]);

            $request = $item->request;
            $this->recalculateRequestStatus($request, $reviewer);

            // Notify client via email when action is required or approved
            $clientEmail = $request->client?->email;
            if ($clientEmail && in_array($decision, ['rejected', 'resubmission_required'], true)) {
                Notification::route('mail', $clientEmail)->notify(new PortalEventNotification(
                    eventType: 'client_portal.resubmission_requested',
                    title: "Action Required: {$item->name} ({$request->title})",
                    body: $notes ?: "Your submission for {$item->name} requires a new upload.",
                ));
            }

            $this->auditLogger->log("client_portal.submission_{$decision}", $request->organization, $reviewer, $submission, [
                'request_id' => $request->id,
                'notes' => $notes,
            ]);

            return $review;
        });
    }

    public function recalculateRequestStatus(DocumentRequest $request, ?User $actor = null): void
    {
        if (in_array($request->status, [DocumentRequest::STATUS_CANCELLED, DocumentRequest::STATUS_COMPLETED], true)) {
            return;
        }

        $items = $request->items()->get();
        $requiredItems = $items->where('is_required', true);

        if ($requiredItems->isNotEmpty() && $requiredItems->every(fn ($i) => $i->status === 'approved')) {
            $request->update([
                'status' => DocumentRequest::STATUS_COMPLETED,
                'completed_at' => now(),
            ]);

            if ($request->creator) {
                $request->creator->notify(new PortalEventNotification(
                    eventType: 'client_portal.request_completed',
                    title: "Request Completed: {$request->title}",
                    body: "All mandatory documents for {$request->client->name} have been approved.",
                    actionUrl: url("/app/client-portal/requests/{$request->id}"),
                    actionText: 'View Request'
                ));
            }

            return;
        }

        $hasApproved = $items->contains(fn ($i) => $i->status === 'approved');
        $hasRejected = $items->contains(fn ($i) => in_array($i->status, ['rejected', 'resubmission_required'], true));
        $allRequiredUploaded = $requiredItems->isNotEmpty()
            && $requiredItems->every(fn ($i) => in_array($i->status, ['uploaded', 'under_review', 'approved'], true));

        if ($hasApproved) {
            $next = DocumentRequest::STATUS_PARTIALLY_APPROVED;
        } elseif ($hasRejected) {
            $next = DocumentRequest::STATUS_IN_PROGRESS;
        } elseif ($allRequiredUploaded) {
            $next = DocumentRequest::STATUS_SUBMITTED;
        } elseif ($items->contains(fn ($i) => $i->status !== 'not_uploaded')) {
            $next = DocumentRequest::STATUS_IN_PROGRESS;
        } else {
            $next = $request->status;
        }

        if ($next !== $request->status) {
            $request->update(['status' => $next]);
        }
    }

    /**
     * Process due automated reminders with idempotency controls.
     * Automatically skips completed and cancelled requests.
     */
    public function processDueReminders(): int
    {
        $sentCount = 0;

        $remindersAllowed = [];
        $requests = DocumentRequest::with(['client', 'reminderSchedules', 'organization'])
            ->where('reminder_enabled', true)
            ->whereNotNull('due_date')
            ->whereNotIn('status', [
                DocumentRequest::STATUS_DRAFT,
                DocumentRequest::STATUS_COMPLETED,
                DocumentRequest::STATUS_CANCELLED,
            ])
            ->get();

        foreach ($requests as $req) {
            // Mark overdue if past due date
            if ($req->due_date->isPast() && $req->status !== DocumentRequest::STATUS_OVERDUE) {
                $req->update(['status' => DocumentRequest::STATUS_OVERDUE]);
            }

            // Automatic reminders are a plan feature; skip workspaces whose plan does not include them.
            $remindersAllowed[$req->organization_id] ??= $req->organization
                && $this->entitlements->hasEntitlement($req->organization, 'portal.reminders');
            if (! $remindersAllowed[$req->organization_id]) {
                continue;
            }

            foreach ($req->reminderSchedules->where('is_enabled', true) as $schedule) {
                $triggerDate = $req->due_date->copy()->addDays($schedule->days_offset);
                if (! $triggerDate->isToday()) {
                    continue;
                }

                $idempotencyKey = sprintf('req:%s:sched:%s:date:%s', $req->id, $schedule->id, now()->toDateString());
                if (ReminderLog::where('idempotency_key', $idempotencyKey)->exists()) {
                    continue;
                }

                if ($req->client?->email) {
                    Notification::route('mail', $req->client->email)->notify(new PortalEventNotification(
                        eventType: 'client_portal.reminder',
                        title: "Reminder: Documents Requested — {$req->title}",
                        body: "This is a friendly reminder to upload your pending documents for {$req->title}. Due date: {$req->due_date->toFormattedDateString()}."
                    ));

                    ReminderLog::create([
                        'document_request_id' => $req->id,
                        'reminder_schedule_id' => $schedule->id,
                        'idempotency_key' => $idempotencyKey,
                        'recipient_email' => $req->client->email,
                        'status' => 'sent',
                        'sent_at' => now(),
                        'created_at' => now(),
                    ]);

                    $sentCount++;
                }
            }
        }

        return $sentCount;
    }
}
