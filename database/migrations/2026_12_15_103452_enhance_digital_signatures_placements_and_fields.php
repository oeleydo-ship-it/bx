<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('signature_signers', function (Blueprint $table) {
            if (! Schema::hasColumn('signature_signers', 'display_name')) {
                $table->string('display_name', 255)->nullable()->after('signature_data');
            }

            if (! Schema::hasColumn('signature_signers', 'signature_color')) {
                $table->string('signature_color', 16)->nullable()->after('display_name');
            }

            if (! Schema::hasColumn('signature_signers', 'signature_font')) {
                $table->string('signature_font', 32)->nullable()->after('signature_color');
            }

            if (! Schema::hasColumn('signature_signers', 'include_timestamp')) {
                $table->boolean('include_timestamp')->default(true)->after('signature_font');
            }

            if (! Schema::hasColumn('signature_signers', 'required_fields')) {
                $table->json('required_fields')->nullable()->after('include_timestamp');
            }

            if (! Schema::hasColumn('signature_signers', 'placements')) {
                $table->json('placements')->nullable()->after('required_fields');
            }
        });
    }

    public function down(): void
    {
        Schema::table('signature_signers', function (Blueprint $table) {
            foreach ([
                'display_name',
                'signature_color',
                'signature_font',
                'include_timestamp',
                'required_fields',
                'placements',
            ] as $column) {
                if (Schema::hasColumn('signature_signers', $column)) {
                    $table->dropColumn($column);
                }
            }
        });
    }
};
