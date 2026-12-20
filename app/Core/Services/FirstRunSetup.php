<?php

namespace App\Core\Services;

use App\Core\Models\Plan;
use App\Core\Models\Role;
use App\Models\User;
use Database\Seeders\PlatformDataSeeder;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;

/**
 * Knows whether this installation has its first Super Admin, the point at which the app becomes usable.
 */
class FirstRunSetup
{
    private const CACHE_KEY = 'first-run-setup.complete';

    public function isRequired(): bool
    {
        return (bool) config('app.setup_wizard', true);
    }

    public function isComplete(): bool
    {
        if (! $this->isRequired() || Cache::get(self::CACHE_KEY)) {
            return true;
        }

        $hasSuperAdmin = User::where('is_super_admin', true)->exists();

        if ($hasSuperAdmin) {
            Cache::forever(self::CACHE_KEY, true);
        }

        return $hasSuperAdmin;
    }

    /**
     * Load roles, apps and plans when the database has only been migrated, as on a fresh deployment.
     */
    public function ensurePlatformData(): void
    {
        if (Role::where('slug', 'owner')->exists() && Plan::query()->exists()) {
            return;
        }

        Artisan::call('db:seed', ['--class' => PlatformDataSeeder::class, '--force' => true]);
    }

    public function markComplete(): void
    {
        Cache::forever(self::CACHE_KEY, true);
    }
}
