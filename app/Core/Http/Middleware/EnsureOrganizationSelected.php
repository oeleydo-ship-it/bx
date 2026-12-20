<?php

namespace App\Core\Http\Middleware;

use App\Core\Models\Organization;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureOrganizationSelected
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if (! $user) {
            return redirect()->route('login');
        }

        $orgId = session('current_organization_id') ?? $user->current_organization_id;
        $organization = $orgId ? Organization::find($orgId) : null;

        if ($organization && ! $user->belongsToOrganization($organization) && ! $user->is_super_admin) {
            $organization = null;
        }

        if (! $organization) {
            $organization = $user->organizations()->first();
            if ($organization) {
                $user->update(['current_organization_id' => $organization->id]);
                session(['current_organization_id' => $organization->id]);
            }
        }

        if (! $organization) {
            if ($request->expectsJson()) {
                return response()->json(['message' => 'No active organization found.'], 403);
            }

            return redirect()->route('organizations.create');
        }

        $request->attributes->set('currentOrganization', $organization);

        return $next($request);
    }
}
