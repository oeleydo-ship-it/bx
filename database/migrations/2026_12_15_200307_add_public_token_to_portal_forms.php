<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('portal_forms', function (Blueprint $table) {
            $table->string('public_token', 64)->nullable()->unique()->after('is_active');
            $table->boolean('is_public_enabled')->default(false)->after('public_token');
        });
    }

    public function down(): void
    {
        Schema::table('portal_forms', function (Blueprint $table) {
            $table->dropUnique(['public_token']);
            $table->dropColumn(['public_token', 'is_public_enabled']);
        });
    }
};
