<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('clients', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('organization_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('type', 24)->default('business'); // individual | business
            $table->string('email')->index();
            $table->string('phone', 50)->nullable();
            $table->string('company_name')->nullable();
            $table->string('contact_person')->nullable();
            $table->string('status', 24)->default('active')->index(); // active | inactive | archived
            $table->text('notes')->nullable();
            $table->json('tags')->nullable();
            $table->foreignUuid('documents_folder_id')->nullable()->constrained('folders')->nullOnDelete();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['organization_id', 'status']);
        });

        Schema::create('document_request_templates', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('organization_id')->nullable()->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->text('description')->nullable();
            $table->unsignedInteger('default_due_days')->default(7);
            $table->boolean('reminder_enabled')->default(true);
            $table->boolean('is_system')->default(false);
            $table->timestamps();
        });

        Schema::create('document_request_template_items', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('template_id')->constrained('document_request_templates')->cascadeOnDelete();
            $table->string('name');
            $table->text('description')->nullable();
            $table->boolean('is_required')->default(true);
            $table->json('allowed_extensions')->nullable();
            $table->unsignedInteger('max_file_size_mb')->default(25);
            $table->boolean('allow_multiple')->default(false);
            $table->unsignedInteger('sort_order')->default(0);
            $table->timestamps();
        });

        Schema::create('document_requests', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('client_id')->constrained()->cascadeOnDelete();
            $table->foreignId('assigned_to')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('created_by')->constrained('users')->cascadeOnDelete();
            $table->string('title');
            $table->text('description')->nullable();
            $table->string('status', 32)->default('draft')->index();
            $table->date('due_date')->nullable()->index();
            $table->boolean('reminder_enabled')->default(true);
            $table->text('internal_notes')->nullable();
            $table->timestamp('sent_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['organization_id', 'status']);
        });

        Schema::create('document_request_items', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('document_request_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->text('description')->nullable();
            $table->boolean('is_required')->default(true);
            $table->json('allowed_extensions')->nullable();
            $table->unsignedInteger('max_file_size_mb')->default(25);
            $table->boolean('allow_multiple')->default(false);
            $table->string('status', 32)->default('not_uploaded')->index();
            $table->unsignedInteger('sort_order')->default(0);
            $table->timestamps();
        });

        Schema::create('document_submissions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('document_request_item_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('document_id')->constrained('documents')->cascadeOnDelete();
            $table->unsignedInteger('version_number')->default(1);
            $table->string('uploaded_by_name')->nullable();
            $table->string('uploaded_by_email')->nullable();
            $table->string('status', 32)->default('uploaded')->index();
            $table->timestamp('submitted_at')->useCurrent();
            $table->timestamps();
        });

        Schema::create('document_reviews', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('document_submission_id')->constrained()->cascadeOnDelete();
            $table->foreignId('reviewer_id')->constrained('users')->cascadeOnDelete();
            $table->string('decision', 32); // approved | rejected | resubmission_required
            $table->text('notes')->nullable();
            $table->timestamp('created_at')->useCurrent();
        });

        Schema::create('client_access_tokens', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('document_request_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('client_id')->constrained()->cascadeOnDelete();
            $table->string('token_hash', 64)->unique();
            $table->boolean('otp_required')->default(false);
            $table->string('otp_code_hash')->nullable();
            $table->timestamp('otp_expires_at')->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->timestamp('revoked_at')->nullable();
            $table->timestamp('last_used_at')->nullable();
            $table->timestamps();
        });

        Schema::create('reminder_schedules', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('document_request_id')->constrained()->cascadeOnDelete();
            $table->integer('days_offset'); // e.g., -3 (3 days before), 0 (on deadline), 3 (3 days after)
            $table->boolean('is_enabled')->default(true);
            $table->timestamps();
        });

        Schema::create('reminder_logs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('document_request_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('reminder_schedule_id')->nullable()->constrained()->nullOnDelete();
            $table->string('idempotency_key', 120)->unique();
            $table->string('recipient_email');
            $table->string('status', 24)->default('sent');
            $table->timestamp('sent_at')->useCurrent();
            $table->timestamp('created_at')->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reminder_logs');
        Schema::dropIfExists('reminder_schedules');
        Schema::dropIfExists('client_access_tokens');
        Schema::dropIfExists('document_reviews');
        Schema::dropIfExists('document_submissions');
        Schema::dropIfExists('document_request_items');
        Schema::dropIfExists('document_requests');
        Schema::dropIfExists('document_request_template_items');
        Schema::dropIfExists('document_request_templates');
        Schema::dropIfExists('clients');
    }
};
