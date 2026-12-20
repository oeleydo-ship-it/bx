<?php

namespace App\Http\Middleware;

use App\Core\Models\Organization;
use App\Core\Services\ApplicationRegistry;
use App\Core\Services\EntitlementService;
use App\Core\Services\PlatformSettingsService;
use Illuminate\Http\Request;
use Inertia\Middleware;

class HandleInertiaRequests extends Middleware
{
    protected $rootView = 'app';

    public function version(Request $request): ?string
    {
        return parent::version($request);
    }

    public function share(Request $request): array
    {
        $user = $request->user();
        $organization = $request->attributes->get('currentOrganization');

        if (! $organization && $user && $user->current_organization_id) {
            $organization = Organization::find($user->current_organization_id);
        }

        $launcherApps = null;
        $usage = null;
        $permissions = [];
        $role = null;

        if ($user && $organization && ($user->belongsToOrganization($organization) || $user->is_super_admin)) {
            $launcherApps = app(ApplicationRegistry::class)->getLauncherApps($organization, $user);
            $usage = app(EntitlementService::class)->usageSummary($organization);
            $permissions = $user->permissionsIn($organization);
            $role = $user->roleIn($organization)?->only(['id', 'slug', 'name']);
        }

        return [
            ...parent::share($request),
            'appName' => config('app.name', 'BoxDocuments'),
            'platform' => app(PlatformSettingsService::class)->publicBranding(),
            'auth' => [
                'user' => $user ? [
                    'id' => $user->id,
                    'name' => $user->name,
                    'email' => $user->email,
                    'email_verified_at' => $user->email_verified_at,
                    'avatar_path' => $user->avatar_path,
                    'is_super_admin' => $user->is_super_admin,
                    'appearance' => $user->appearance,
                    'two_factor_enabled' => $user->two_factor_confirmed_at !== null,
                ] : null,
                'role' => $role,
                'permissions' => $permissions,
            ],
            'currentOrganization' => $organization ? [
                'id' => $organization->id,
                'name' => $organization->name,
                'slug' => $organization->slug,
                'logo_path' => $organization->logo_path,
                'industry' => $organization->industry,
                'storage_used_bytes' => $organization->storage_used_bytes,
                'settings' => $organization->settings ?? [],
            ] : null,
            'organizations' => $user
                ? $user->organizations()->orderBy('name')->get(['organizations.id', 'organizations.name', 'organizations.slug', 'organizations.logo_path'])
                : [],
            'launcherApps' => $launcherApps,
            'usage' => $usage,
            'unreadNotificationsCount' => $user ? $user->unreadNotifications()->count() : 0,
            'flash' => [
                'success' => fn () => $request->session()->get('success'),
                'error' => fn () => $request->session()->get('error'),
                'status' => fn () => $request->session()->get('status'),
            ],
        ];
    }
}
