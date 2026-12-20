<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('portal_forms', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('organization_id')->constrained('organizations')->cascadeOnDelete();
            $table->foreignId('created_by')->constrained('users')->cascadeOnDelete();
            $table->string('name');
            $table->text('description')->nullable();
            $table->string('status', 32)->default('published');
            $table->string('submit_button_label', 100)->default('Submit Form');
            $table->text('success_message')->nullable();
            $table->boolean('is_active')->default(true);
            $table->jsonb('settings')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['organization_id', 'status']);
        });

        Schema::create('portal_form_fields', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('portal_form_id')->constrained('portal_forms')->cascadeOnDelete();
            $table->string('field_key', 120);
            $table->string('type', 40);
            $table->string('label');
            $table->string('placeholder')->nullable();
            $table->text('help_text')->nullable();
            $table->text('default_value')->nullable();
            $table->boolean('is_required')->default(false);
            $table->string('width', 16)->default('full');
            $table->integer('sort_order')->default(0);
            $table->jsonb('options')->nullable();
            $table->jsonb('validation_rules')->nullable();
            $table->jsonb('upload_config')->nullable();
            $table->jsonb('conditional_logic')->nullable();
            $table->timestamps();

            $table->index(['portal_form_id', 'sort_order']);
        });

        Schema::create('portal_form_submissions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('portal_form_id')->constrained('portal_forms')->cascadeOnDelete();
            $table->foreignUuid('organization_id')->constrained('organizations')->cascadeOnDelete();
            $table->foreignUuid('document_request_id')->nullable()->constrained('document_requests')->nullOnDelete();
            $table->foreignUuid('client_id')->nullable()->constrained('clients')->nullOnDelete();
            $table->string('submitted_by_name')->nullable();
            $table->string('submitted_by_email')->nullable();
            $table->jsonb('responses');
            $table->timestamp('submitted_at');
            $table->timestamps();

            $table->index(['portal_form_id', 'submitted_at']);
            $table->index(['document_request_id', 'submitted_at']);
        });

        Schema::table('document_requests', function (Blueprint $table) {
            $table->foreignUuid('portal_form_id')
                ->nullable()
                ->after('portal_theme')
                ->constrained('portal_forms')
                ->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('document_requests', function (Blueprint $table) {
            $table->dropConstrainedForeignId('portal_form_id');
        });

        Schema::dropIfExists('portal_form_submissions');
        Schema::dropIfExists('portal_form_fields');
        Schema::dropIfExists('portal_forms');
    }
};
