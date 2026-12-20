<?php

namespace Database\Seeders;

use App\Core\Services\OrganizationService;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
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

        // Demo administrator for local evaluation only; real installations create their Super Admin at /setup.
        if (app()->environment('local') && ! User::where('email', 'admin@boxdocuments.com')->exists()) {
            $admin = User::create([
                'name' => 'BoxDocuments Admin',
                'email' => 'admin@boxdocuments.com',
                'email_verified_at' => now(),
                'password' => Hash::make('password'),
                'is_super_admin' => true,
            ]);

            app(OrganizationService::class)->create($admin, [
                'name' => 'Apex Advisory Group',
                'industry' => 'Accounting & Advisory',
                'country' => 'United Arab Emirates',
            ], 'professional');
        }
    }
}
