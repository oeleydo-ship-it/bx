<?php

namespace App\Modules\WorkflowAutomation\Services;

use App\Core\Models\Organization;
use App\Core\Models\OrganizationMember;
use App\Core\Services\ApplicationRegistry;
use App\Core\Services\AuditLogger;
use App\Core\Services\EntitlementService;
use App\Models\User;
use App\Modules\ClientPortal\Models\DocumentRequest;
use App\Modules\Documents\Models\Document;
use App\Modules\WorkflowAutomation\Models\Workflow;
use App\Modules\WorkflowAutomation\Models\WorkflowRun;
use App\Modules\WorkflowAutomation\Models\WorkflowRunEvent;
use App\Modules\WorkflowAutomation\Models\WorkflowRunStep;
use App\Modules\WorkflowAutomation\Notifications\WorkflowStepAssigned;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use RuntimeException;
use Throwable;

/**
 * Runs approval workflows: starting runs, moving through ordered steps, recording decisions.
 *
 * Every state change happens inside a transaction that locks the run (or the workflow when starting),
 * so concurrent decisions, double clicks and repeated trigger events cannot advance a run twice
 * or open a second run for the same document or request.
 */
class WorkflowEngine
{
    public const APP_KEY = 'workflow-automation';

    public const APPROVER_PERMISSION = 'documents.view';

    public const MANAGE_PERMISSION = 'organization.manage';

    /** Sources that count as an upload for the "document uploaded" trigger. */
    public const UPLOAD_SOURCES = ['documents', 'client_portal'];

    public function __construct(
        private readonly AuditLogger $auditLogger,
        private readonly EntitlementService $entitlements,
        private readonly ApplicationRegistry $registry,
    ) {}

    /**
     * Workspace members who may be assigned an approval step.
     *
     * @return Collection<int, User>
     */
    public function approverCandidates(Organization $organization): Collection
    {
        return OrganizationMember::query()
            ->where('organization_id', $organization->id)
            ->with(['user', 'role.permissions'])
            ->get()
            ->filter(fn (OrganizationMember $member) => $member->user !== null
                && $member->user->roleGrantsPermission($member->role, self::APPROVER_PERMISSION))
            ->map(fn (OrganizationMember $member) => $member->user)
            ->sortBy('name')
            ->values();
    }

    public function isEligibleApprover(Organization $organization, ?User $user): bool
    {
        return $user !== null && $user->hasPermissionIn($organization, self::APPROVER_PERMISSION)
            && $user->memberships()->where('organization_id', $organization->id)->exists();
    }

    /**
     * Automated triggers only fire while the workspace's plan includes the app and the app is not switched off.
     */
    public function automationAvailableFor(Organization $organization): bool
    {
        $application = $this->registry->findByKey(self::APP_KEY);

        return $application !== null
            && $application->isActive()
            && $this->entitlements->hasEntitlement($organization, 'app.'.self::APP_KEY);
    }

    /**
     * Start a run. Returns the open run that already exists for this subject instead of creating a second one.
     */
    public function start(Workflow $workflow, string $trigger, ?Document $document, ?DocumentRequest $documentRequest = null, ?User $starter = null): WorkflowRun
    {
        if (($document === null) === ($documentRequest === null)) {
            throw new RuntimeException('A workflow run needs exactly one document or document request.');
        }

        $subject = $document ?? $documentRequest;
        if ($subject->organization_id !== $workflow->organization_id) {
            throw new RuntimeException('The document belongs to a different workspace.');
        }

        $activeKey = WorkflowRun::activeKeyFor($workflow->id, $document?->id, $documentRequest?->id);

        try {
            return DB::transaction(function () use ($workflow, $trigger, $document, $documentRequest, $starter, $activeKey): WorkflowRun {
                /** @var Workflow $locked */
                $locked = Workflow::query()->lockForUpdate()->findOrFail($workflow->id);
                if (! $locked->isActive()) {
                    throw new RuntimeException('This workflow is not active, so it cannot start new runs.');
                }

                $existing = WorkflowRun::where('active_key', $activeKey)->first();
                if ($existing) {
                    return $existing;
                }

                $run = WorkflowRun::create([
                    'organization_id' => $locked->organization_id,
                    'workflow_id' => $locked->id,
                    'workflow_name' => $locked->name,
                    'document_id' => $document?->id,
                    'document_request_id' => $documentRequest?->id,
                    'subject_name' => $document?->name ?? $documentRequest?->title ?? 'Untitled',
                    'trigger' => $trigger,
                    'status' => WorkflowRun::STATUS_IN_PROGRESS,
                    'started_by' => $starter?->id,
                    'active_key' => $activeKey,
                ]);

                $this->record($run, $starter, 'run.started', ['trigger' => $trigger]);
                $this->snapshotSteps($run, $locked);
                $this->activateNextStep($run, $locked->organization);

                return $run;
            });
        } catch (UniqueConstraintViolationException) {
            return WorkflowRun::where('active_key', $activeKey)->firstOrFail();
        }
    }

    public function decide(WorkflowRunStep $step, User $user, string $decision, ?string $comment): WorkflowRun
    {
        if (! in_array($decision, ['approve', 'reject'], true)) {
            throw new RuntimeException('Unknown decision.');
        }

        return DB::transaction(function () use ($step, $user, $decision, $comment): WorkflowRun {
            /** @var WorkflowRun $run */
            $run = WorkflowRun::query()->lockForUpdate()->findOrFail($step->workflow_run_id);
            $step = $run->steps()->whereKey($step->id)->firstOrFail();
            $organization = Organization::findOrFail($run->organization_id);

            if (! $run->isOpen()) {
                throw new RuntimeException('This run is already closed.');
            }
            if ($step->status !== WorkflowRunStep::STATUS_WAITING) {
                throw new RuntimeException('This step is not waiting for a decision.');
            }
            if ($step->approver_id !== $user->id || ! $this->isEligibleApprover($organization, $user)) {
                throw new RuntimeException('Only the assigned approver can decide this step.');
            }

            $step->update([
                'status' => $decision === 'approve' ? WorkflowRunStep::STATUS_APPROVED : WorkflowRunStep::STATUS_REJECTED,
                'decided_by' => $user->id,
                'decided_at' => now(),
                'comment' => $comment,
            ]);
            $this->record($run, $user, $decision === 'approve' ? 'step.approved' : 'step.rejected', [
                'step' => $step->name,
                'comment' => $comment,
            ]);

            if ($decision === 'reject') {
                $this->close($run, WorkflowRun::STATUS_REJECTED, $user);
            } else {
                $this->activateNextStep($run, $organization);
            }

            return $run->refresh();
        });
    }

    public function cancel(WorkflowRun $run, User $user, ?string $reason): WorkflowRun
    {
        return DB::transaction(function () use ($run, $user, $reason): WorkflowRun {
            $run = WorkflowRun::query()->lockForUpdate()->findOrFail($run->id);
            if (! in_array($run->status, [WorkflowRun::STATUS_IN_PROGRESS, WorkflowRun::STATUS_FAILED], true)) {
                throw new RuntimeException('Only open or failed runs can be cancelled.');
            }

            $this->record($run, $user, 'run.cancelled', ['reason' => $reason]);
            $this->close($run, WorkflowRun::STATUS_CANCELLED, $user);

            return $run->refresh();
        });
    }

    /**
     * Retry a run that failed to start, using the workflow's current steps.
     */
    public function retry(WorkflowRun $run, User $user): WorkflowRun
    {
        try {
            return DB::transaction(function () use ($run, $user): WorkflowRun {
                $run = WorkflowRun::query()->lockForUpdate()->findOrFail($run->id);
                $workflow = Workflow::query()->lockForUpdate()->findOrFail($run->workflow_id);

                if ($run->status !== WorkflowRun::STATUS_FAILED) {
                    throw new RuntimeException('Only failed runs can be retried.');
                }
                if (! $workflow->isActive()) {
                    throw new RuntimeException('Activate the workflow before retrying its runs.');
                }

                $run->steps()->delete();
                $run->update([
                    'status' => WorkflowRun::STATUS_IN_PROGRESS,
                    'error' => null,
                    'completed_at' => null,
                    'current_position' => null,
                    'active_key' => WorkflowRun::activeKeyFor($workflow->id, $run->document_id, $run->document_request_id),
                ]);
                $this->record($run, $user, 'run.retried');
                $this->snapshotSteps($run, $workflow);
                $this->activateNextStep($run, $workflow->organization);

                return $run->refresh();
            });
        } catch (UniqueConstraintViolationException) {
            throw new RuntimeException('Another run of this workflow is already open for the same item.');
        }
    }

    public function handleDocumentCreated(Document $document): void
    {
        if (! in_array($document->source, self::UPLOAD_SOURCES, true)) {
            return;
        }

        $this->dispatchTrigger($document->organization_id, Workflow::TRIGGER_DOCUMENT_UPLOADED, function (Workflow $workflow) use ($document): void {
            if ($this->matchesConditions($workflow, $document)) {
                $this->start($workflow, Workflow::TRIGGER_DOCUMENT_UPLOADED, $document);
            }
        });
    }

    public function handleRequestCompleted(DocumentRequest $documentRequest): void
    {
        $this->dispatchTrigger($documentRequest->organization_id, Workflow::TRIGGER_REQUEST_COMPLETED, function (Workflow $workflow) use ($documentRequest): void {
            $this->start($workflow, Workflow::TRIGGER_REQUEST_COMPLETED, null, $documentRequest);
        });
    }

    public function matchesConditions(Workflow $workflow, Document $document): bool
    {
        if ($workflow->condition_folder_id !== null && $document->folder_id !== $workflow->condition_folder_id) {
            return false;
        }

        $extensions = $workflow->condition_extensions ?? [];

        return $extensions === [] || in_array(strtolower((string) $document->extension), $extensions, true);
    }

    /**
     * Run one trigger against every active workflow listening for it. A failure in one workflow is logged
     * and never interrupts the upload or status change that fired the trigger.
     */
    private function dispatchTrigger(string $organizationId, string $trigger, callable $startFor): void
    {
        $organization = Organization::find($organizationId);
        if (! $organization || ! $this->automationAvailableFor($organization)) {
            return;
        }

        $workflows = Workflow::where('organization_id', $organizationId)
            ->where('status', Workflow::STATUS_ACTIVE)
            ->where('trigger_type', $trigger)
            ->get();

        foreach ($workflows as $workflow) {
            try {
                $startFor($workflow);
            } catch (Throwable $exception) {
                Log::warning('Workflow trigger failed', [
                    'workflow_id' => $workflow->id,
                    'trigger' => $trigger,
                    'error' => $exception->getMessage(),
                ]);
            }
        }
    }

    private function snapshotSteps(WorkflowRun $run, Workflow $workflow): void
    {
        foreach ($workflow->steps()->with('approver:id,name')->get() as $step) {
            $run->steps()->create([
                'position' => $step->position,
                'name' => $step->name,
                'approver_id' => $step->approver_id,
                'approver_name' => $step->approver?->name ?? 'Removed user',
                'due_in_days' => $step->due_in_days,
                'status' => WorkflowRunStep::STATUS_PENDING,
            ]);
        }
    }

    /**
     * Move to the next pending step, or finish the run when none is left. A step whose approver can no longer
     * approve marks the run failed (retryable) instead of leaving it stuck with nobody able to act.
     */
    private function activateNextStep(WorkflowRun $run, Organization $organization): void
    {
        $next = $run->steps()->where('status', WorkflowRunStep::STATUS_PENDING)->orderBy('position')->first();

        if ($next === null) {
            if ($run->steps()->doesntExist()) {
                $this->fail($run, 'The workflow has no approval steps.');

                return;
            }

            $this->close($run, WorkflowRun::STATUS_APPROVED, null);

            return;
        }

        $approver = $next->approver_id ? User::find($next->approver_id) : null;
        if (! $this->isEligibleApprover($organization, $approver)) {
            $this->fail($run, "Step \"{$next->name}\" has no eligible approver. Update the workflow, then retry.");

            return;
        }

        $next->update([
            'status' => WorkflowRunStep::STATUS_WAITING,
            'activated_at' => now(),
            'due_at' => $next->due_in_days !== null ? now()->addDays($next->due_in_days)->endOfDay() : null,
        ]);
        $run->update(['current_position' => $next->position]);
        $this->record($run, null, 'step.assigned', ['step' => $next->name, 'approver' => $next->approver_name]);

        DB::afterCommit(function () use ($approver, $run, $next): void {
            $approver->notify(new WorkflowStepAssigned($run->id, $run->workflow_name, $run->subject_name, $next->name));
        });
    }

    private function fail(WorkflowRun $run, string $error): void
    {
        $run->update([
            'status' => WorkflowRun::STATUS_FAILED,
            'error' => $error,
            'active_key' => null,
            'current_position' => null,
        ]);
        $this->record($run, null, 'run.failed', ['error' => $error]);
    }

    private function close(WorkflowRun $run, string $status, ?User $user): void
    {
        $run->steps()
            ->whereIn('status', [WorkflowRunStep::STATUS_PENDING, WorkflowRunStep::STATUS_WAITING])
            ->update(['status' => WorkflowRunStep::STATUS_SKIPPED]);

        $run->update([
            'status' => $status,
            'active_key' => null,
            'current_position' => null,
            'completed_at' => now(),
        ]);

        if ($status !== WorkflowRun::STATUS_CANCELLED) {
            $this->record($run, $user, "run.{$status}");
        }

        $this->auditLogger->log("workflow.run_{$status}", Organization::find($run->organization_id), $user, $run, [
            'workflow' => $run->workflow_name,
            'subject' => $run->subject_name,
        ]);
    }

    /**
     * @param  array<string, mixed>  $details
     */
    private function record(WorkflowRun $run, ?User $user, string $action, array $details = []): void
    {
        WorkflowRunEvent::create([
            'workflow_run_id' => $run->id,
            'user_id' => $user?->id,
            'action' => $action,
            'details' => array_filter($details, fn ($value) => $value !== null && $value !== ''),
        ]);
    }
}
