<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('expiry_reminders', function (Blueprint $table) {
            if (! Schema::hasColumn('expiry_reminders', 'reminder_type')) {
                $table->string('reminder_type', 24)->default('document')->after('category')->index();
                // document | saas_subscription
            }
            if (! Schema::hasColumn('expiry_reminders', 'vendor_name')) {
                $table->string('vendor_name', 150)->nullable()->after('reminder_type');
            }
            if (! Schema::hasColumn('expiry_reminders', 'vendor_url')) {
                $table->string('vendor_url', 255)->nullable()->after('vendor_name');
            }
            if (! Schema::hasColumn('expiry_reminders', 'currency')) {
                $table->string('currency', 8)->default('USD')->after('amount_cents');
            }
            if (! Schema::hasColumn('expiry_reminders', 'auto_renew')) {
                $table->boolean('auto_renew')->default(false)->after('billing_cycle');
            }
            if (! Schema::hasColumn('expiry_reminders', 'seats_count')) {
                $table->unsignedInteger('seats_count')->nullable()->after('auto_renew');
            }
            if (! Schema::hasColumn('expiry_reminders', 'cost_per_seat_cents')) {
                $table->unsignedInteger('cost_per_seat_cents')->nullable()->after('seats_count');
            }
            if (! Schema::hasColumn('expiry_reminders', 'department')) {
                $table->string('department', 80)->nullable()->after('cost_per_seat_cents');
            }
        });

        // Backfill existing subscription_renewal rows as saas_subscription
        DB::table('expiry_reminders')
            ->where('category', 'subscription_renewal')
            ->update(['reminder_type' => 'saas_subscription']);
    }

    public function down(): void
    {
        Schema::table('expiry_reminders', function (Blueprint $table) {
            $columns = [
                'reminder_type',
                'vendor_name',
                'vendor_url',
                'currency',
                'auto_renew',
                'seats_count',
                'cost_per_seat_cents',
                'department',
            ];

            foreach ($columns as $col) {
                if (Schema::hasColumn('expiry_reminders', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};
