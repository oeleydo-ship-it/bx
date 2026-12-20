<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

/**
 * The data every installation needs before anyone can sign up: roles, apps, plans and starter templates.
 * Safe to run more than once; first-run setup runs it automatically on a fresh database.
 */
class PlatformDataSeeder extends Seeder
{
    public function run(): void
    {
        $this->call([
            RolesAndPermissionsSeeder::class,
            ApplicationsSeeder::class,
            PlansSeeder::class,
            ClientPortalTemplatesSeeder::class,
            DocumentGeneratorTemplatesSeeder::class,
        ]);
    }
}
