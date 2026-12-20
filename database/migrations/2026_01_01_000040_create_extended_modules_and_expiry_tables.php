<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 1. AI Processing Jobs
        Schema::create('ai_document_jobs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('document_id')->constrained('documents')->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('job_type', 40)->index(); // summarize | extract_invoice | analyze_contract | classify | ocr_extract
            $table->string('status', 24)->default('completed')->index();
            $table->longText('extracted_text')->nullable();
            $table->text('summary')->nullable();
            $table->json('structured_data')->nullable();
            $table->string('classification', 64)->nullable();
            $table->unsignedInteger('pages_processed')->default(1);
            $table->string('provider', 40)->default('boxdocs-local');
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();

            $table->index(['organization_id', 'created_at']);
        });

        // 2. Digital Signatures
        Schema::create('signature_requests', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('document_id')->constrained('documents')->cascadeOnDelete();
            $table->foreignUuid('signed_document_id')->nullable()->constrained('documents')->nullOnDelete();
            $table->foreignId('created_by')->constrained('users')->cascadeOnDelete();
            $table->string('title');
            $table->text('message')->nullable();
            $table->string('status', 32)->default('sent')->index(); // draft | sent | partially_signed | completed | declined | voided
            $table->timestamp('expires_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['organization_id', 'status']);
        });

        Schema::create('signature_signers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('signature_request_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('email')->index();
            $table->string('role', 64)->default('Signer');
            $table->unsignedInteger('signing_order')->default(1);
            $table->string('token_hash', 64)->unique();
            $table->string('status', 24)->default('pending')->index(); // pending | viewed | signed | declined
            $table->string('signature_type', 16)->nullable(); // drawn | typed
            $table->longText('signature_data')->nullable();
            $table->text('declined_reason')->nullable();
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->timestamp('signed_at')->nullable();
            $table->timestamps();
        });

        Schema::create('signature_audit_events', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('signature_request_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('signer_id')->nullable()->constrained('signature_signers')->nullOnDelete();
            $table->string('event', 50);
            $table->string('actor_name')->nullable();
            $table->string('actor_email')->nullable();
            $table->string('ip_address', 45)->nullable();
            $table->json('metadata')->nullable();
            $table->timestamp('created_at')->useCurrent();
        });

        // 3. Document Generator
        Schema::create('generator_templates', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('organization_id')->nullable()->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('category', 64)->default('Business');
            $table->text('description')->nullable();
            $table->longText('body_content');
            $table->json('variables')->nullable();
            $table->boolean('is_system')->default(false);
            $table->timestamps();
        });

        Schema::create('generated_documents', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('template_id')->nullable()->constrained('generator_templates')->nullOnDelete();
            $table->foreignUuid('document_id')->constrained('documents')->cascadeOnDelete();
            $table->foreignUuid('client_id')->nullable()->constrained('clients')->nullOnDelete();
            $table->foreignId('created_by')->constrained('users')->cascadeOnDelete();
            $table->string('title');
            $table->string('format', 10)->default('pdf'); // pdf | docx
            $table->json('field_values')->nullable();
            $table->timestamps();
        });

        // 4. Document Expiry & Subscription Renewal Reminders
        Schema::create('expiry_reminders', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('document_id')->nullable()->constrained('documents')->nullOnDelete();
            $table->foreignUuid('client_id')->nullable()->constrained('clients')->nullOnDelete();
            $table->foreignId('created_by')->constrained('users')->cascadeOnDelete();
            $table->string('title');
            $table->string('category', 40)->default('document_expiry')->index();
            // document_expiry | license_renewal | contract_renewal | subscription_renewal | insurance_renewal | visa_id_expiry
            $table->date('expires_on')->index();
            $table->json('notify_days_before')->nullable(); // e.g., [30, 14, 7, 1]
            $table->string('recipient_email');
            $table->string('status', 24)->default('active')->index(); // active | renewed | dismissed
            $table->unsignedInteger('amount_cents')->nullable();
            $table->string('billing_cycle', 24)->nullable(); // monthly | quarterly | annual | one_time
            $table->text('notes')->nullable();
            $table->timestamp('last_notified_at')->nullable();
            $table->timestamp('renewed_at')->nullable();
            $table->timestamps();

            $table->index(['organization_id', 'expires_on']);
        });

        Schema::create('expiry_reminder_logs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('expiry_reminder_id')->constrained()->cascadeOnDelete();
            $table->string('idempotency_key', 140)->unique();
            $table->integer('days_before');
            $table->string('recipient_email');
            $table->timestamp('sent_at')->useCurrent();
            $table->timestamp('created_at')->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('expiry_reminder_logs');
        Schema::dropIfExists('expiry_reminders');
        Schema::dropIfExists('generated_documents');
        Schema::dropIfExists('generator_templates');
        Schema::dropIfExists('signature_audit_events');
        Schema::dropIfExists('signature_signers');
        Schema::dropIfExists('signature_requests');
        Schema::dropIfExists('ai_document_jobs');
    }
};
