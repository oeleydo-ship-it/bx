<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * When a renewal item started: the date a document was issued or registered, or a SaaS subscription began.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('expiry_reminders', function (Blueprint $table) {
            $table->date('started_on')->nullable()->after('expires_on');
        });
    }

    public function down(): void
    {
        Schema::table('expiry_reminders', function (Blueprint $table) {
            $table->dropColumn('started_on');
        });
    }
};
