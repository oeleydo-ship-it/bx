<?php

namespace Tests\Feature;

use App\Core\Models\Organization;
use App\Core\Models\OrganizationMember;
use App\Core\Models\Plan;
use App\Core\Models\Role;
use App\Core\Services\OrganizationService;
use App\Models\User;
use App\Modules\ClientPortal\Models\Client;
use App\Modules\ClientPortal\Models\DocumentRequest;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Models\Folder;
use App\Modules\WorkflowAutomation\Models\Workflow;
use App\Modules\WorkflowAutomation\Models\WorkflowRun;
use App\Modules\WorkflowAutomation\Models\WorkflowRunStep;
use App\Modules\WorkflowAutomation\Notifications\WorkflowStepAssigned;
use Database\Seeders\ApplicationsSeeder;
use Database\Seeders\PlansSeeder;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class WorkflowAutomationTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private Organization $organization;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        Storage::fake('documents_local');
        Storage::fake('quarantine');

        $this->seed([
            RolesAndPermissionsSeeder::class,
            ApplicationsSeeder::class,
            PlansSeeder::class,
        ]);

        $this->owner = User::factory()->create();
        $this->organization = app(OrganizationService::class)->create($this->owner, ['name' => 'Apex Firm'], 'professional');
    }

    public function test_new_workflow_is_saved_as_a_draft_and_drafts_do_not_start_on_upload(): void
    {
        $approver = $this->addMember('manager');

        $this->actingAs($this->owner)->post('/app/workflow-automation/workflows', [
            'name' => 'Contract approval',
            'trigger_type' => Workflow::TRIGGER_DOCUMENT_UPLOADED,
            'steps' => [['name' => 'Legal review', 'approver_id' => $approver->id, 'due_in_days' => 2]],
        ])->assertRedirect('/app/workflow-automation/workflows');

        $workflow = Workflow::sole();
        $this->assertSame(Workflow::STATUS_DRAFT, $workflow->status);

        $this->upload('contract.pdf');

        $this->assertSame(0, WorkflowRun::count());
    }

    public function test_configuration_is_validated(): void
    {
        $outsider = User::factory()->create();
        app(OrganizationService::class)->create($outsider, ['name' => 'Other Firm'], 'professional');
        $otherFolder = Folder::create([
            'organization_id' => $outsider->current_organization_id,
            'name' => 'Other folder',
            'owner_id' => $outsider->id,
        ]);

        $this->actingAs($this->owner)->post('/app/workflow-automation/workflows', [
            'name' => 'Broken',
            'trigger_type' => Workflow::TRIGGER_DOCUMENT_UPLOADED,
            'condition_folder_id' => $otherFolder->id,
            'steps' => [['name' => 'Review', 'approver_id' => $outsider->id]],
        ])->assertSessionHasErrors(['condition_folder_id', 'steps.0.approver_id']);

        $this->actingAs($this->owner)->post('/app/workflow-automation/workflows', [
            'name' => 'No steps',
            'trigger_type' => Workflow::TRIGGER_MANUAL,
            'steps' => [],
        ])->assertSessionHasErrors('steps');

        $this->actingAs($this->owner)->post('/app/workflow-automation/workflows', [
            'name' => 'Request with conditions',
            'trigger_type' => Workflow::TRIGGER_REQUEST_COMPLETED,
            'condition_extensions' => ['pdf'],
            'steps' => [['name' => 'Review', 'approver_id' => $this->owner->id]],
        ])->assertSessionHasErrors('condition_folder_id');

        $this->assertSame(0, Workflow::count());
    }

    public function test_upload_trigger_starts_a_run_only_for_documents_matching_folder_and_type(): void
    {
        $approver = $this->addMember('manager');
        $contracts = Folder::create(['organization_id' => $this->organization->id, 'name' => 'Contracts', 'owner_id' => $this->owner->id]);
        $this->activeWorkflow([$approver], Workflow::TRIGGER_DOCUMENT_UPLOADED, [
            'condition_folder_id' => $contracts->id,
            'condition_extensions' => ['pdf'],
        ]);

        $this->upload('notes.pdf');
        $this->upload('draft.docx', $contracts->id);
        $this->upload('signed.pdf', $contracts->id);

        $run = WorkflowRun::sole();
        $this->assertSame('signed.pdf', $run->subject_name);
        $this->assertSame(Workflow::TRIGGER_DOCUMENT_UPLOADED, $run->trigger);
        $this->assertSame(WorkflowRunStep::STATUS_WAITING, $run->steps()->value('status'));
        Notification::assertSentTo($approver, WorkflowStepAssigned::class);
    }

    public function test_request_completion_trigger_starts_one_run_per_request(): void
    {
        $this->activeWorkflow([$this->owner], Workflow::TRIGGER_REQUEST_COMPLETED);
        $request = $this->createDocumentRequest();

        $request->update(['status' => DocumentRequest::STATUS_COMPLETED, 'completed_at' => now()]);
        $request->update(['internal_notes' => 'Touched again after completion']);

        $run = WorkflowRun::sole();
        $this->assertSame($request->id, $run->document_request_id);
        $this->assertSame(Workflow::TRIGGER_REQUEST_COMPLETED, $run->trigger);
    }

    public function test_steps_run_in_order_and_only_the_current_approver_can_decide(): void
    {
        $first = $this->addMember('manager');
        $second = $this->addMember('member');
        $workflow = $this->activeWorkflow([$first, $second]);
        $run = $this->startManually($workflow, $this->document());
        [$stepOne, $stepTwo] = $run->steps()->get()->all();

        $this->actingAs($second)
            ->post($this->decisionUrl($run, $stepTwo), ['decision' => 'approve'])
            ->assertSessionHas('error', 'This step is not waiting for a decision.');
        $this->actingAs($second)
            ->post($this->decisionUrl($run, $stepOne), ['decision' => 'approve'])
            ->assertSessionHas('error', 'Only the assigned approver can decide this step.');

        $this->actingAs($first)
            ->post($this->decisionUrl($run, $stepOne), ['decision' => 'approve', 'comment' => 'Terms look fine'])
            ->assertSessionHas('success');

        $this->assertSame(WorkflowRunStep::STATUS_WAITING, $stepTwo->fresh()->status);
        $this->assertSame(2, $run->fresh()->current_position);

        $this->actingAs($first)
            ->post($this->decisionUrl($run, $stepOne), ['decision' => 'approve'])
            ->assertSessionHas('error');

        $this->actingAs($second)
            ->post($this->decisionUrl($run, $stepTwo), ['decision' => 'approve'])
            ->assertSessionHas('success', 'Approved. All steps are complete.');

        $run->refresh();
        $this->assertSame(WorkflowRun::STATUS_APPROVED, $run->status);
        $this->assertNull($run->active_key);
        $this->assertSame(
            ['run.started', 'step.assigned', 'step.approved', 'step.assigned', 'step.approved', 'run.approved'],
            $run->events()->pluck('action')->all()
        );
        $this->assertDatabaseHas('audit_logs', ['action' => 'workflow.run_approved', 'organization_id' => $this->organization->id]);
    }

    public function test_rejecting_needs_a_comment_and_closes_the_run(): void
    {
        $first = $this->addMember('manager');
        $second = $this->addMember('member');
        $run = $this->startManually($this->activeWorkflow([$first, $second]), $this->document());
        $stepOne = $run->steps()->first();

        $this->actingAs($first)
            ->post($this->decisionUrl($run, $stepOne), ['decision' => 'reject'])
            ->assertSessionHasErrors('comment');

        $this->actingAs($first)
            ->post($this->decisionUrl($run, $stepOne), ['decision' => 'reject', 'comment' => 'Wrong counterparty'])
            ->assertSessionHas('success', 'Rejected. The run is closed.');

        $run->refresh();
        $this->assertSame(WorkflowRun::STATUS_REJECTED, $run->status);
        $this->assertSame(
            [WorkflowRunStep::STATUS_REJECTED, WorkflowRunStep::STATUS_SKIPPED],
            $run->steps()->pluck('status')->all()
        );
        $this->assertSame('Wrong counterparty', $stepOne->fresh()->comment);
        Notification::assertNotSentTo($second, WorkflowStepAssigned::class);
    }

    public function test_starting_twice_reuses_the_open_run_and_cancelling_allows_a_new_one(): void
    {
        $workflow = $this->activeWorkflow([$this->owner]);
        $document = $this->document();

        $first = $this->startManually($workflow, $document);
        $this->actingAs($this->owner)
            ->post("/app/workflow-automation/workflows/{$workflow->id}/runs", ['document_id' => $document->id])
            ->assertSessionHas('error', 'This document already has an open run of this workflow.');
        $this->assertSame(1, WorkflowRun::count());

        $this->actingAs($this->owner)
            ->post("/app/workflow-automation/runs/{$first->id}/cancel", ['reason' => 'Started by mistake'])
            ->assertSessionHas('success', 'Run cancelled.');
        $this->assertSame(WorkflowRun::STATUS_CANCELLED, $first->fresh()->status);
        $this->assertSame(WorkflowRunStep::STATUS_SKIPPED, $first->steps()->value('status'));

        $this->startManually($workflow, $document);
        $this->assertSame(WorkflowRun::STATUS_IN_PROGRESS, WorkflowRun::whereKeyNot($first->id)->sole()->status);
        $this->assertSame(2, WorkflowRun::count());
    }

    public function test_pausing_blocks_new_runs_but_leaves_open_runs_decidable(): void
    {
        $approver = $this->addMember('manager');
        $workflow = $this->activeWorkflow([$approver], Workflow::TRIGGER_DOCUMENT_UPLOADED);
        $this->upload('first.pdf');
        $openRun = WorkflowRun::sole();

        $this->actingAs($this->owner)
            ->patch("/app/workflow-automation/workflows/{$workflow->id}/status", ['status' => Workflow::STATUS_PAUSED])
            ->assertSessionHas('success');

        $this->upload('second.pdf');
        $this->actingAs($this->owner)
            ->post("/app/workflow-automation/workflows/{$workflow->id}/runs", ['document_id' => $this->document()->id])
            ->assertSessionHas('error', 'This workflow is not active, so it cannot start new runs.');
        $this->assertSame(1, WorkflowRun::count());

        $this->actingAs($approver)
            ->post($this->decisionUrl($openRun, $openRun->steps()->first()), ['decision' => 'approve'])
            ->assertSessionHas('success');
        $this->assertSame(WorkflowRun::STATUS_APPROVED, $openRun->fresh()->status);
    }

    public function test_editing_a_workflow_does_not_change_steps_of_runs_in_progress(): void
    {
        $original = $this->addMember('manager');
        $replacement = $this->addMember('member');
        $workflow = $this->activeWorkflow([$original]);
        $run = $this->startManually($workflow, $this->document());

        $this->actingAs($this->owner)->put("/app/workflow-automation/workflows/{$workflow->id}", [
            'name' => 'Renamed',
            'trigger_type' => Workflow::TRIGGER_MANUAL,
            'steps' => [['name' => 'New step', 'approver_id' => $replacement->id]],
        ])->assertRedirect('/app/workflow-automation/workflows');

        $this->assertSame($original->id, $run->steps()->value('approver_id'));
        $this->assertSame('New step', $workflow->steps()->value('name'));
    }

    public function test_run_fails_safely_when_an_approver_leaves_and_can_be_retried_after_the_fix(): void
    {
        $approver = $this->addMember('manager');
        $workflow = $this->activeWorkflow([$approver]);
        OrganizationMember::where('user_id', $approver->id)->delete();

        $run = $this->startManually($workflow, $this->document());
        $this->assertSame(WorkflowRun::STATUS_FAILED, $run->status);
        $this->assertStringContainsString('no eligible approver', $run->error);
        $this->assertNull($run->active_key);

        $this->actingAs($this->owner)->put("/app/workflow-automation/workflows/{$workflow->id}", [
            'name' => $workflow->name,
            'trigger_type' => Workflow::TRIGGER_MANUAL,
            'steps' => [['name' => 'Owner review', 'approver_id' => $this->owner->id]],
        ]);
        $this->actingAs($this->owner)
            ->post("/app/workflow-automation/runs/{$run->id}/retry")
            ->assertSessionHas('success', 'Run restarted.');

        $run->refresh();
        $this->assertSame(WorkflowRun::STATUS_IN_PROGRESS, $run->status);
        $this->assertSame($this->owner->id, $run->steps()->value('approver_id'));
    }

    public function test_activation_is_refused_when_a_step_has_no_eligible_approver(): void
    {
        $approver = $this->addMember('manager');
        $workflow = $this->activeWorkflow([$approver]);
        $workflow->update(['status' => Workflow::STATUS_PAUSED]);
        OrganizationMember::where('user_id', $approver->id)->delete();

        $this->actingAs($this->owner)
            ->patch("/app/workflow-automation/workflows/{$workflow->id}/status", ['status' => Workflow::STATUS_ACTIVE])
            ->assertSessionHas('error');

        $this->assertSame(Workflow::STATUS_PAUSED, $workflow->fresh()->status);
    }

    public function test_only_workspace_managers_can_change_workflow_definitions(): void
    {
        $manager = $this->addMember('manager');
        $workflow = $this->activeWorkflow([$this->owner]);

        $this->actingAs($manager)->get('/app/workflow-automation/workflows/create')->assertForbidden();
        $this->actingAs($manager)->post('/app/workflow-automation/workflows', [
            'name' => 'Sneaky',
            'trigger_type' => Workflow::TRIGGER_MANUAL,
            'steps' => [['name' => 'Review', 'approver_id' => $manager->id]],
        ])->assertForbidden();
        $this->actingAs($manager)
            ->patch("/app/workflow-automation/workflows/{$workflow->id}/status", ['status' => Workflow::STATUS_PAUSED])
            ->assertForbidden();

        $this->assertSame(Workflow::STATUS_ACTIVE, $workflow->fresh()->status);
    }

    public function test_only_the_starter_or_a_manager_can_cancel_a_run(): void
    {
        $member = $this->addMember('member');
        $run = $this->startManually($this->activeWorkflow([$this->owner]), $this->document());

        $this->actingAs($member)
            ->post("/app/workflow-automation/runs/{$run->id}/cancel")
            ->assertForbidden();

        $this->assertSame(WorkflowRun::STATUS_IN_PROGRESS, $run->fresh()->status);
    }

    public function test_another_workspace_cannot_see_or_act_on_workflows_runs_or_documents(): void
    {
        $workflow = $this->activeWorkflow([$this->owner]);
        $run = $this->startManually($workflow, $this->document());
        $step = $run->steps()->first();

        $outsider = User::factory()->create();
        app(OrganizationService::class)->create($outsider, ['name' => 'Other Firm'], 'professional');
        $outsiderWorkflow = Workflow::create([
            'organization_id' => $outsider->current_organization_id,
            'created_by' => $outsider->id,
            'name' => 'Theirs',
            'status' => Workflow::STATUS_ACTIVE,
            'trigger_type' => Workflow::TRIGGER_MANUAL,
        ]);
        $outsiderWorkflow->steps()->create(['position' => 1, 'name' => 'Review', 'approver_id' => $outsider->id]);

        $this->actingAs($outsider)->get("/app/workflow-automation/runs/{$run->id}")->assertNotFound();
        $this->actingAs($outsider)->get("/app/workflow-automation/workflows/{$workflow->id}/edit")->assertNotFound();
        $this->actingAs($outsider)->post($this->decisionUrl($run, $step), ['decision' => 'approve'])->assertNotFound();
        $this->actingAs($outsider)->post("/app/workflow-automation/runs/{$run->id}/cancel")->assertNotFound();
        $this->actingAs($outsider)
            ->post("/app/workflow-automation/workflows/{$outsiderWorkflow->id}/runs", ['document_id' => $run->document_id])
            ->assertSessionHasErrors('document_id');

        $this->actingAs($outsider)
            ->get('/app/workflow-automation/runs')
            ->assertInertia(fn (AssertableInertia $page) => $page->has('runs', 0));
        $this->actingAs($outsider)
            ->getJson('/app/workflow-automation/documents/search')
            ->assertJsonCount(0, 'documents');

        $this->assertSame(WorkflowRun::STATUS_IN_PROGRESS, $run->fresh()->status);
    }

    public function test_review_queue_lists_only_steps_waiting_on_the_signed_in_user(): void
    {
        $approver = $this->addMember('manager');
        $workflow = $this->activeWorkflow([$approver]);
        $run = $this->startManually($workflow, $this->document());

        $this->actingAs($approver)
            ->get('/app/workflow-automation')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('WorkflowAutomation/Queue')
                ->has('steps', 1)
                ->where('steps.0.run.id', $run->id));

        $this->actingAs($this->owner)
            ->get('/app/workflow-automation')
            ->assertInertia(fn (AssertableInertia $page) => $page->has('steps', 0));
    }

    public function test_plans_without_the_app_neither_open_it_nor_run_automatic_triggers(): void
    {
        $workflow = $this->activeWorkflow([$this->owner], Workflow::TRIGGER_DOCUMENT_UPLOADED);
        $this->organization->subscriptions()->update([
            'plan_id' => Plan::where('slug', 'starter')->value('id'),
        ]);

        $this->actingAs($this->owner)->get('/app/workflow-automation')->assertForbidden();
        $this->upload('contract.pdf');

        $this->assertSame(0, $workflow->runs()->count());
    }

    private function addMember(string $roleSlug): User
    {
        $user = User::factory()->create(['current_organization_id' => $this->organization->id]);
        OrganizationMember::create([
            'organization_id' => $this->organization->id,
            'user_id' => $user->id,
            'role_id' => Role::where('slug', $roleSlug)->value('id'),
            'joined_at' => now(),
        ]);

        return $user;
    }

    /**
     * @param  array<int, User>  $approvers
     * @param  array<string, mixed>  $attributes
     */
    private function activeWorkflow(array $approvers, string $trigger = Workflow::TRIGGER_MANUAL, array $attributes = []): Workflow
    {
        $workflow = Workflow::create([
            'organization_id' => $this->organization->id,
            'created_by' => $this->owner->id,
            'name' => 'Approval',
            'status' => Workflow::STATUS_ACTIVE,
            'trigger_type' => $trigger,
            ...$attributes,
        ]);

        foreach (array_values($approvers) as $index => $approver) {
            $workflow->steps()->create([
                'position' => $index + 1,
                'name' => 'Step '.($index + 1),
                'approver_id' => $approver->id,
                'due_in_days' => 3,
            ]);
        }

        return $workflow;
    }

    private function upload(string $filename, ?string $folderId = null): void
    {
        $this->actingAs($this->owner)->post('/app/documents/upload', array_filter([
            'files' => [UploadedFile::fake()->createWithContent($filename, 'content of '.$filename)],
            'folder_id' => $folderId,
        ]))->assertRedirect();
    }

    private function document(): Document
    {
        return Document::withoutEvents(fn () => Document::create([
            'organization_id' => $this->organization->id,
            'owner_id' => $this->owner->id,
            'name' => 'Agreement '.fake()->unique()->numberBetween(1, 9999).'.pdf',
            'original_filename' => 'agreement.pdf',
            'mime_type' => 'application/pdf',
            'extension' => 'pdf',
            'size_bytes' => 100,
            'storage_disk' => 'documents_local',
            'storage_path' => 'test/agreement.pdf',
            'checksum_sha256' => str_repeat('a', 64),
            'scan_status' => 'clean',
            'source' => 'documents',
            'current_version' => 1,
        ]));
    }

    private function startManually(Workflow $workflow, Document $document): WorkflowRun
    {
        $this->actingAs($this->owner)
            ->post("/app/workflow-automation/workflows/{$workflow->id}/runs", ['document_id' => $document->id])
            ->assertRedirect();

        return WorkflowRun::where('workflow_id', $workflow->id)->where('document_id', $document->id)->latest()->firstOrFail();
    }

    private function createDocumentRequest(): DocumentRequest
    {
        $this->actingAs($this->owner)->post('/app/client-portal/clients', [
            'name' => 'Desert Tech LLC',
            'type' => 'business',
            'email' => 'ops@deserttech.test',
        ])->assertRedirect();

        $this->actingAs($this->owner)->post('/app/client-portal/requests', [
            'client_id' => Client::where('organization_id', $this->organization->id)->value('id'),
            'title' => 'Onboarding documents',
            'due_date' => now()->addDays(3)->toDateString(),
            'items' => [['name' => 'Trade License', 'is_required' => true]],
        ])->assertRedirect();

        return DocumentRequest::where('organization_id', $this->organization->id)->sole();
    }

    private function decisionUrl(WorkflowRun $run, WorkflowRunStep $step): string
    {
        return "/app/workflow-automation/runs/{$run->id}/steps/{$step->id}/decision";
    }
}
