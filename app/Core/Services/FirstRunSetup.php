<?php

namespace App\Core\Services;

use App\Models\User;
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

    public function markComplete(): void
    {
        Cache::forever(self::CACHE_KEY, true);
    }
}
