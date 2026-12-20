<?php

namespace App\Core\Http\Middleware;

use App\Core\Models\Organization;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Lets the request through only when the user's role in the current workspace grants the given permission.
 */
class EnsurePermission
{
    public function handle(Request $request, Closure $next, string $permission): Response
    {
        $user = $request->user();
        /** @var Organization|null $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $user || ! $organization || ! $user->hasPermissionIn($organization, $permission)) {
            abort(403, 'Your role does not allow this action.');
        }

        return $next($request);
    }
}
