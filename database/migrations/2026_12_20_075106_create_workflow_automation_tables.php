<?php

use App\Core\Models\Application;
use App\Core\Models\Plan;
use App\Core\Models\PlanEntitlement;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('workflows', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('organization_id')->constrained('organizations')->cascadeOnDelete();
            $table->foreignId('created_by')->constrained('users')->cascadeOnDelete();
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('name');
            $table->text('description')->nullable();
            $table->string('status', 16)->default('draft');
            $table->string('trigger_type', 32)->default('manual');
            $table->foreignUuid('condition_folder_id')->nullable()->constrained('folders')->nullOnDelete();
            $table->jsonb('condition_extensions')->nullable();
            $table->timestamps();

            $table->index(['organization_id', 'status', 'trigger_type']);
        });

        Schema::create('workflow_steps', function (Blueprint $table) {
            $table->id();
            $table->foreignUuid('workflow_id')->constrained('workflows')->cascadeOnDelete();
            $table->unsignedSmallInteger('position');
            $table->string('name');
            $table->foreignId('approver_id')->constrained('users')->cascadeOnDelete();
            $table->unsignedSmallInteger('due_in_days')->nullable();
            $table->timestamps();

            $table->unique(['workflow_id', 'position']);
        });

        Schema::create('workflow_runs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('organization_id')->constrained('organizations')->cascadeOnDelete();
            $table->foreignUuid('workflow_id')->constrained('workflows')->cascadeOnDelete();
            $table->string('workflow_name');
            $table->foreignUuid('document_id')->nullable()->constrained('documents')->nullOnDelete();
            $table->foreignUuid('document_request_id')->nullable()->constrained('document_requests')->nullOnDelete();
            $table->string('subject_name');
            $table->string('trigger', 32);
            $table->string('status', 16)->default('in_progress');
            $table->unsignedSmallInteger('current_position')->nullable();
            $table->foreignId('started_by')->nullable()->constrained('users')->nullOnDelete();
            // Set while a run is open so the database itself refuses a second open run for the same subject.
            $table->string('active_key')->nullable()->unique();
            $table->text('error')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();

            $table->index(['organization_id', 'status']);
        });

        Schema::create('workflow_run_steps', function (Blueprint $table) {
            $table->id();
            $table->foreignUuid('workflow_run_id')->constrained('workflow_runs')->cascadeOnDelete();
            $table->unsignedSmallInteger('position');
            $table->string('name');
            $table->foreignId('approver_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('approver_name');
            $table->unsignedSmallInteger('due_in_days')->nullable();
            $table->string('status', 16)->default('pending');
            $table->timestamp('activated_at')->nullable();
            $table->timestamp('due_at')->nullable();
            $table->foreignId('decided_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('decided_at')->nullable();
            $table->text('comment')->nullable();
            $table->timestamps();

            $table->unique(['workflow_run_id', 'position']);
            $table->index(['approver_id', 'status']);
        });

        Schema::create('workflow_run_events', function (Blueprint $table) {
            $table->id();
            $table->foreignUuid('workflow_run_id')->constrained('workflow_runs')->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('action', 48);
            $table->jsonb('details')->nullable();
            $table->timestamp('created_at')->useCurrent();
        });

        Application::where('key', 'workflow-automation')->update([
            'status' => Application::STATUS_ACTIVE,
            'metadata' => [
                'action_label' => 'Open Workflow Automation',
                'category' => 'Approvals',
                'capabilities' => [
                    'Ordered, multi-step document approval chains',
                    'Start manually or when a document is uploaded or a request completes',
                    'Folder and file-type conditions',
                    'In-app review queue with decisions, comments and a full audit trail',
                ],
            ],
        ]);

        $enabledBySlug = ['free' => false, 'starter' => false, 'professional' => true, 'business' => true];
        foreach ($enabledBySlug as $slug => $enabled) {
            $plan = Plan::where('slug', $slug)->first();
            if ($plan) {
                PlanEntitlement::firstOrCreate(
                    ['plan_id' => $plan->id, 'entitlement_key' => 'app.workflow-automation'],
                    ['is_enabled' => $enabled, 'limit_value' => null]
                );
            }
        }
    }

    public function down(): void
    {
        Application::where('key', 'workflow-automation')->update(['status' => Application::STATUS_COMING_SOON]);

        Schema::dropIfExists('workflow_run_events');
        Schema::dropIfExists('workflow_run_steps');
        Schema::dropIfExists('workflow_runs');
        Schema::dropIfExists('workflow_steps');
        Schema::dropIfExists('workflows');
    }
};
