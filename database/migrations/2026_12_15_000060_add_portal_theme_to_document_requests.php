<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('document_requests', function (Blueprint $table) {
            if (! Schema::hasColumn('document_requests', 'portal_theme')) {
                $table->string('portal_theme', 32)->nullable()->after('status');
            }
        });
    }

    public function down(): void
    {
        Schema::table('document_requests', function (Blueprint $table) {
            if (Schema::hasColumn('document_requests', 'portal_theme')) {
                $table->dropColumn('portal_theme');
            }
        });
    }
};
