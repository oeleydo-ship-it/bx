<?php

namespace App\Modules\WorkflowAutomation\Http\Controllers;

use App\Core\Models\Organization;
use App\Core\Services\AuditLogger;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Models\Folder;
use App\Modules\WorkflowAutomation\Models\Workflow;
use App\Modules\WorkflowAutomation\Models\WorkflowRun;
use App\Modules\WorkflowAutomation\Models\WorkflowRunStep;
use App\Modules\WorkflowAutomation\Services\WorkflowEngine;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use RuntimeException;

class WorkflowAutomationController extends Controller
{
    public function __construct(
        private readonly WorkflowEngine $engine,
        private readonly AuditLogger $auditLogger,
    ) {}

    /**
     * The signed-in user's review queue.
     */
    public function queue(Request $request): Response
    {
        $organization = $this->organization($request);

        $steps = WorkflowRunStep::query()
            ->where('approver_id', $request->user()->id)
            ->where('status', WorkflowRunStep::STATUS_WAITING)
            ->whereHas('run', fn ($query) => $query
                ->where('organization_id', $organization->id)
                ->where('status', WorkflowRun::STATUS_IN_PROGRESS))
            ->with('run:id,workflow_name,subject_name,document_id,document_request_id,trigger,created_at')
            ->orderByRaw('due_at is null')
            ->orderBy('due_at')
            ->orderBy('activated_at')
            ->get();

        return Inertia::render('WorkflowAutomation/Queue', [
            'steps' => $steps->map(fn (WorkflowRunStep $step) => [
                'id' => $step->id,
                'name' => $step->name,
                'activated_at' => $step->activated_at,
                'due_at' => $step->due_at,
                'is_overdue' => $step->due_at !== null && $step->due_at->isPast(),
                'run' => $step->run,
            ]),
        ]);
    }

    public function runs(Request $request): Response
    {
        $organization = $this->organization($request);
        $status = (string) $request->query('status', '');

        return Inertia::render('WorkflowAutomation/Runs', [
            'runs' => WorkflowRun::query()
                ->where('organization_id', $organization->id)
                ->when($status !== '', fn ($query) => $query->where('status', $status))
                ->with(['steps:id,workflow_run_id,position,name,approver_name,status', 'starter:id,name'])
                ->latest()
                ->limit(200)
                ->get(),
            'counts' => WorkflowRun::query()
                ->where('organization_id', $organization->id)
                ->selectRaw('status, count(*) as total')
                ->groupBy('status')
                ->pluck('total', 'status'),
            'status' => $status,
        ]);
    }

    public function workflows(Request $request): Response
    {
        $organization = $this->organization($request);

        return Inertia::render('WorkflowAutomation/Workflows', [
            'workflows' => Workflow::query()
                ->where('organization_id', $organization->id)
                ->with(['steps.approver:id,name', 'conditionFolder:id,name'])
                ->withCount([
                    'runs',
                    'runs as open_runs_count' => fn ($query) => $query->where('status', WorkflowRun::STATUS_IN_PROGRESS),
                ])
                ->orderBy('name')
                ->get(),
            'canManage' => $this->canManage($request, $organization),
        ]);
    }

    public function create(Request $request): Response
    {
        $organization = $this->organization($request);
        $this->authorizeManage($request, $organization);

        return $this->form($organization, null);
    }

    public function edit(Request $request, Workflow $workflow): Response
    {
        $organization = $this->organization($request);
        $this->ensureSameOrganization($workflow->organization_id, $organization);
        $this->authorizeManage($request, $organization);

        return $this->form($organization, $workflow->load('steps'));
    }

    public function store(Request $request): RedirectResponse
    {
        $organization = $this->organization($request);
        $this->authorizeManage($request, $organization);
        $validated = $this->validateDefinition($request, $organization);

        $workflow = DB::transaction(function () use ($organization, $request, $validated): Workflow {
            $workflow = Workflow::create([
                ...$this->definitionAttributes($validated),
                'organization_id' => $organization->id,
                'created_by' => $request->user()->id,
                'status' => Workflow::STATUS_DRAFT,
            ]);
            $this->replaceSteps($workflow, $validated['steps']);

            return $workflow;
        });

        $this->auditLogger->log('workflow.created', $organization, $request->user(), $workflow, ['name' => $workflow->name]);

        return redirect()->route('workflow-automation.workflows')
            ->with('success', "Workflow \"{$workflow->name}\" saved as a draft. Activate it when you are ready.");
    }

    public function update(Request $request, Workflow $workflow): RedirectResponse
    {
        $organization = $this->organization($request);
        $this->ensureSameOrganization($workflow->organization_id, $organization);
        $this->authorizeManage($request, $organization);
        $validated = $this->validateDefinition($request, $organization);

        DB::transaction(function () use ($workflow, $request, $validated): void {
            Workflow::query()->lockForUpdate()->findOrFail($workflow->id);
            $workflow->update([...$this->definitionAttributes($validated), 'updated_by' => $request->user()->id]);
            $this->replaceSteps($workflow, $validated['steps']);
        });

        $this->auditLogger->log('workflow.updated', $organization, $request->user(), $workflow, ['name' => $workflow->name]);

        return redirect()->route('workflow-automation.workflows')
            ->with('success', "Workflow \"{$workflow->name}\" updated. Runs already in progress keep their original steps.");
    }

    public function updateStatus(Request $request, Workflow $workflow): RedirectResponse
    {
        $organization = $this->organization($request);
        $this->ensureSameOrganization($workflow->organization_id, $organization);
        $this->authorizeManage($request, $organization);

        $validated = $request->validate([
            'status' => ['required', Rule::in([Workflow::STATUS_ACTIVE, Workflow::STATUS_PAUSED])],
        ]);

        if ($validated['status'] === Workflow::STATUS_ACTIVE) {
            $ineligible = $workflow->steps()->with('approver')->get()
                ->reject(fn ($step) => $this->engine->isEligibleApprover($organization, $step->approver));

            if ($workflow->steps()->doesntExist() || $ineligible->isNotEmpty()) {
                return back()->with('error', 'This workflow cannot be activated: every step needs an approver who can still view documents in this workspace.');
            }
        }

        $workflow->update(['status' => $validated['status'], 'updated_by' => $request->user()->id]);
        $this->auditLogger->log("workflow.{$validated['status']}", $organization, $request->user(), $workflow);

        return back()->with('success', $validated['status'] === Workflow::STATUS_ACTIVE
            ? "\"{$workflow->name}\" is active."
            : "\"{$workflow->name}\" is paused. It won't start new runs; runs in progress continue.");
    }

    public function start(Request $request, Workflow $workflow): RedirectResponse
    {
        $organization = $this->organization($request);
        $this->ensureSameOrganization($workflow->organization_id, $organization);

        $validated = $request->validate(['document_id' => ['required', 'uuid']]);
        $document = Document::query()
            ->where('organization_id', $organization->id)
            ->whereKey($validated['document_id'])
            ->first();

        if (! $document) {
            throw ValidationException::withMessages(['document_id' => 'Choose a document from this workspace.']);
        }

        if ($workflow->trigger_type !== Workflow::TRIGGER_MANUAL && $workflow->trigger_type !== Workflow::TRIGGER_DOCUMENT_UPLOADED) {
            return back()->with('error', 'This workflow starts when a document request completes, so it cannot be started on a document.');
        }

        try {
            $existingOpen = WorkflowRun::where('active_key', WorkflowRun::activeKeyFor($workflow->id, $document->id, null))->exists();
            $run = $this->engine->start($workflow, Workflow::TRIGGER_MANUAL, $document, null, $request->user());
        } catch (RuntimeException $exception) {
            return back()->with('error', $exception->getMessage());
        }

        $message = match (true) {
            $existingOpen => 'This document already has an open run of this workflow.',
            $run->status === WorkflowRun::STATUS_FAILED => "The run could not start: {$run->error}",
            default => "Started \"{$workflow->name}\" on {$document->name}.",
        };

        return redirect()->route('workflow-automation.runs.show', $run)
            ->with($existingOpen || $run->status === WorkflowRun::STATUS_FAILED ? 'error' : 'success', $message);
    }

    public function showRun(Request $request, WorkflowRun $run): Response
    {
        $organization = $this->organization($request);
        $this->ensureSameOrganization($run->organization_id, $organization);
        $user = $request->user();

        $run->load([
            'steps.approver:id,name,email',
            'events.user:id,name',
            'document:id,name,extension,folder_id,deleted_at',
            'documentRequest:id,title,status',
            'starter:id,name',
            'workflow:id,name,status',
        ]);

        $waiting = $run->steps->firstWhere('status', WorkflowRunStep::STATUS_WAITING);

        return Inertia::render('WorkflowAutomation/Run', [
            'run' => $run,
            'decisionStepId' => $run->isOpen() && $waiting && $waiting->approver_id === $user->id ? $waiting->id : null,
            'canCancel' => in_array($run->status, [WorkflowRun::STATUS_IN_PROGRESS, WorkflowRun::STATUS_FAILED], true)
                && ($this->canManage($request, $organization) || $run->started_by === $user->id),
            'canRetry' => $run->status === WorkflowRun::STATUS_FAILED && $this->canManage($request, $organization),
        ]);
    }

    public function decide(Request $request, WorkflowRun $run, WorkflowRunStep $step): RedirectResponse
    {
        $organization = $this->organization($request);
        $this->ensureSameOrganization($run->organization_id, $organization);
        abort_unless($step->workflow_run_id === $run->id, 404);

        $validated = $request->validate([
            'decision' => ['required', Rule::in(['approve', 'reject'])],
            'comment' => ['nullable', 'string', 'max:2000', Rule::requiredIf($request->input('decision') === 'reject')],
        ], [
            'comment.required' => 'Add a comment explaining why you are rejecting.',
        ]);

        try {
            $run = $this->engine->decide($step, $request->user(), $validated['decision'], $validated['comment'] ?? null);
        } catch (RuntimeException $exception) {
            return back()->with('error', $exception->getMessage());
        }

        return back()->with('success', match ($run->status) {
            WorkflowRun::STATUS_APPROVED => 'Approved. All steps are complete.',
            WorkflowRun::STATUS_REJECTED => 'Rejected. The run is closed.',
            WorkflowRun::STATUS_FAILED => "Approved, but the next step could not start: {$run->error}",
            default => 'Approved. The next approver has been notified in the app.',
        });
    }

    public function cancel(Request $request, WorkflowRun $run): RedirectResponse
    {
        $organization = $this->organization($request);
        $this->ensureSameOrganization($run->organization_id, $organization);
        abort_unless($this->canManage($request, $organization) || $run->started_by === $request->user()->id, 403);

        $validated = $request->validate(['reason' => ['nullable', 'string', 'max:500']]);

        try {
            $this->engine->cancel($run, $request->user(), $validated['reason'] ?? null);
        } catch (RuntimeException $exception) {
            return back()->with('error', $exception->getMessage());
        }

        return back()->with('success', 'Run cancelled.');
    }

    public function retry(Request $request, WorkflowRun $run): RedirectResponse
    {
        $organization = $this->organization($request);
        $this->ensureSameOrganization($run->organization_id, $organization);
        $this->authorizeManage($request, $organization);

        try {
            $run = $this->engine->retry($run, $request->user());
        } catch (RuntimeException $exception) {
            return back()->with('error', $exception->getMessage());
        }

        return back()->with(
            $run->status === WorkflowRun::STATUS_FAILED ? 'error' : 'success',
            $run->status === WorkflowRun::STATUS_FAILED ? "Retry failed: {$run->error}" : 'Run restarted.'
        );
    }

    public function searchDocuments(Request $request): JsonResponse
    {
        $organization = $this->organization($request);
        $term = trim((string) $request->query('q', ''));
        $limit = min(20, max(1, (int) $request->query('limit', 12)));

        $documents = Document::query()
            ->where('organization_id', $organization->id)
            ->when($term !== '', fn ($query) => $query->where('name', 'like', '%'.str_replace(['%', '_'], ['\%', '\_'], $term).'%'))
            ->with('folder:id,name')
            ->latest('updated_at')
            ->limit($limit)
            ->get(['id', 'name', 'size_bytes', 'extension', 'folder_id', 'updated_at']);

        return response()->json(['documents' => $documents]);
    }

    private function form(Organization $organization, ?Workflow $workflow): Response
    {
        return Inertia::render('WorkflowAutomation/Form', [
            'workflow' => $workflow,
            'approvers' => $this->engine->approverCandidates($organization)
                ->map(fn (User $user) => ['id' => $user->id, 'name' => $user->name, 'email' => $user->email])
                ->values(),
            'folders' => Folder::where('organization_id', $organization->id)->orderBy('name')->get(['id', 'name']),
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function validateDefinition(Request $request, Organization $organization): array
    {
        $approverIds = $this->engine->approverCandidates($organization)->pluck('id')->all();

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'description' => ['nullable', 'string', 'max:1000'],
            'trigger_type' => ['required', Rule::in(Workflow::TRIGGERS)],
            'condition_folder_id' => ['nullable', 'uuid', Rule::exists('folders', 'id')->where('organization_id', $organization->id)],
            'condition_extensions' => ['nullable', 'array', 'max:20'],
            'condition_extensions.*' => ['string', 'regex:/^[a-z0-9]{1,10}$/'],
            'steps' => ['required', 'array', 'min:1', 'max:10'],
            'steps.*.name' => ['required', 'string', 'max:120'],
            'steps.*.approver_id' => ['required', 'integer', Rule::in($approverIds)],
            'steps.*.due_in_days' => ['nullable', 'integer', 'min:1', 'max:365'],
        ], [
            'steps.required' => 'Add at least one approval step.',
            'steps.*.approver_id.in' => 'Choose an approver who is a member of this workspace and can view documents.',
            'condition_folder_id.exists' => 'Choose a folder from this workspace.',
            'condition_extensions.*.regex' => 'File types are extensions such as pdf or docx.',
        ]);

        $hasConditions = ! empty($validated['condition_folder_id']) || ! empty($validated['condition_extensions']);
        if ($validated['trigger_type'] === Workflow::TRIGGER_REQUEST_COMPLETED && $hasConditions) {
            throw ValidationException::withMessages([
                'condition_folder_id' => 'Folder and file-type conditions only apply to document triggers.',
            ]);
        }

        return $validated;
    }

    /**
     * @param  array<string, mixed>  $validated
     * @return array<string, mixed>
     */
    private function definitionAttributes(array $validated): array
    {
        $extensions = array_values(array_unique($validated['condition_extensions'] ?? []));

        return [
            'name' => $validated['name'],
            'description' => $validated['description'] ?? null,
            'trigger_type' => $validated['trigger_type'],
            'condition_folder_id' => $validated['condition_folder_id'] ?? null,
            'condition_extensions' => $extensions === [] ? null : $extensions,
        ];
    }

    /**
     * @param  array<int, array{name: string, approver_id: int, due_in_days?: int|null}>  $steps
     */
    private function replaceSteps(Workflow $workflow, array $steps): void
    {
        $workflow->steps()->delete();

        foreach (array_values($steps) as $index => $step) {
            $workflow->steps()->create([
                'position' => $index + 1,
                'name' => $step['name'],
                'approver_id' => $step['approver_id'],
                'due_in_days' => $step['due_in_days'] ?? null,
            ]);
        }
    }

    private function organization(Request $request): Organization
    {
        return $request->attributes->get('currentOrganization');
    }

    /**
     * Another workspace's records answer 404 so their existence is not revealed.
     */
    private function ensureSameOrganization(string $organizationId, Organization $organization): void
    {
        abort_unless($organizationId === $organization->id, 404);
    }

    private function canManage(Request $request, Organization $organization): bool
    {
        return $request->user()->hasPermissionIn($organization, WorkflowEngine::MANAGE_PERMISSION);
    }

    private function authorizeManage(Request $request, Organization $organization): void
    {
        abort_unless($this->canManage($request, $organization), 403);
    }
}
