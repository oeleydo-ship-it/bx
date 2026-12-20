<?php

namespace App\Core\Http\Middleware;

use App\Core\Models\Organization;
use App\Core\Models\Plan;
use App\Core\Services\ApplicationRegistry;
use Closure;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

class EnsureApplicationAccess
{
    public function __construct(
        private readonly ApplicationRegistry $registry
    ) {}

    public function handle(Request $request, Closure $next, string $appKey): Response
    {
        $user = $request->user();
        /** @var Organization|null $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $user || ! $organization) {
            abort(403, 'Organization context is required.');
        }

        $evaluation = $this->registry->evaluateAccess($appKey, $organization, $user);

        if ($evaluation['status'] === ApplicationRegistry::ACCESS_ALLOWED) {
            $request->attributes->set('currentApplication', $evaluation['application']);

            return $next($request);
        }

        if ($request->expectsJson()) {
            $code = match ($evaluation['status']) {
                ApplicationRegistry::ACCESS_NOT_FOUND => 404,
                ApplicationRegistry::ACCESS_UPGRADE_REQUIRED => 402,
                ApplicationRegistry::ACCESS_MAINTENANCE => 503,
                default => 403,
            };

            return response()->json([
                'message' => $evaluation['reason'],
                'access_status' => $evaluation['status'],
            ], $code);
        }

        $app = $evaluation['application'];

        if ($evaluation['status'] === ApplicationRegistry::ACCESS_COMING_SOON && $app) {
            return Inertia::render('Dashboard/ComingSoon', [
                'application' => $app,
            ])->toResponse($request);
        }

        if ($evaluation['status'] === ApplicationRegistry::ACCESS_UPGRADE_REQUIRED && $app) {
            return Inertia::render('Dashboard/UpgradeRequired', [
                'application' => $app,
                'plans' => Plan::with('entitlements')->where('is_active', true)->orderBy('sort_order')->get(),
            ])->toResponse($request)->setStatusCode(403);
        }

        if ($evaluation['status'] === ApplicationRegistry::ACCESS_MAINTENANCE && $app) {
            return Inertia::render('Dashboard/ComingSoon', [
                'application' => $app,
                'isMaintenance' => true,
            ])->toResponse($request)->setStatusCode(503);
        }

        abort(403, $evaluation['reason'] ?? 'Access denied.');
    }
}
