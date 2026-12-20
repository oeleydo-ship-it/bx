<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('expiry_reminders', function (Blueprint $table) {
            if (! Schema::hasColumn('expiry_reminders', 'assigned_to')) {
                $table->foreignId('assigned_to')
                    ->nullable()
                    ->after('created_by')
                    ->constrained('users')
                    ->nullOnDelete();
            }

            if (! Schema::hasColumn('expiry_reminders', 'priority')) {
                $table->string('priority', 16)->default('medium')->after('status');
            }

            if (! Schema::hasColumn('expiry_reminders', 'reference_number')) {
                $table->string('reference_number', 120)->nullable()->after('department');
            }

            if (! Schema::hasColumn('expiry_reminders', 'notice_period_days')) {
                $table->unsignedSmallInteger('notice_period_days')->nullable()->after('reference_number');
            }

            if (! Schema::hasColumn('expiry_reminders', 'checklist')) {
                $table->json('checklist')->nullable()->after('notes');
            }
        });

        if (! Schema::hasTable('expiry_reminder_notes')) {
            Schema::create('expiry_reminder_notes', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->foreignUuid('expiry_reminder_id')
                    ->constrained('expiry_reminders')
                    ->cascadeOnDelete();
                $table->foreignId('user_id')
                    ->nullable()
                    ->constrained('users')
                    ->nullOnDelete();
                $table->string('entry_type', 32)->default('note');
                $table->text('content');
                $table->json('metadata')->nullable();
                $table->timestamps();

                $table->index(['expiry_reminder_id', 'created_at']);
            });
        }

        if (! Schema::hasTable('expiry_reminder_documents')) {
            Schema::create('expiry_reminder_documents', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->foreignUuid('expiry_reminder_id')
                    ->constrained('expiry_reminders')
                    ->cascadeOnDelete();
                $table->foreignUuid('document_id')
                    ->constrained('documents')
                    ->cascadeOnDelete();
                $table->foreignId('uploaded_by')
                    ->nullable()
                    ->constrained('users')
                    ->nullOnDelete();
                $table->string('role', 40)->default('supporting_file');
                $table->string('label', 150)->nullable();
                $table->timestamps();

                $table->unique(['expiry_reminder_id', 'document_id']);
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('expiry_reminder_documents');
        Schema::dropIfExists('expiry_reminder_notes');

        Schema::table('expiry_reminders', function (Blueprint $table) {
            if (Schema::hasColumn('expiry_reminders', 'assigned_to')) {
                $table->dropConstrainedForeignId('assigned_to');
            }

            foreach (['priority', 'reference_number', 'notice_period_days', 'checklist'] as $column) {
                if (Schema::hasColumn('expiry_reminders', $column)) {
                    $table->dropColumn($column);
                }
            }
        });
    }
};
