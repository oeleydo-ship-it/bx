<?php

namespace App\Core\Http\Controllers;

use App\Core\Models\Application;
use App\Core\Models\Organization;
use App\Core\Services\ApplicationRegistry;
use App\Core\Services\EntitlementService;
use App\Core\Services\HomeDashboardService;
use App\Http\Controllers\Controller;
use App\Shared\Search\SearchService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class DashboardController extends Controller
{
    public function index(Request $request, ApplicationRegistry $registry, HomeDashboardService $home, EntitlementService $entitlements): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $user = $request->user();

        $apps = $registry->getLauncherApps($organization, $user);

        return Inertia::render('Dashboard/Launcher', [
            'activeApplications' => $apps['active'],
            'upcomingApplications' => $apps['upcoming'],
            'needsAttention' => $home->needsAttention($organization, $apps['active']),
            'quickActions' => $home->quickActions($organization, $user, $apps['active']),
            'planQuotas' => $entitlements->quotaSummary($organization),
            'canManageBilling' => $user->hasPermissionIn($organization, 'billing.manage'),
            'recentAuditLogs' => $organization->auditLogs()
                ->with('user:id,name,email')
                ->latest('created_at')
                ->limit(5)
                ->get(),
        ]);
    }

    public function showApplicationInfo(Request $request, string $appKey): Response
    {
        $application = Application::where('key', $appKey)->firstOrFail();

        return Inertia::render('Dashboard/ComingSoon', [
            'application' => $application,
            'isMaintenance' => $application->isMaintenance(),
        ]);
    }

    public function notifications(Request $request): JsonResponse
    {
        $notifications = $request->user()
            ->notifications()
            ->latest()
            ->limit(25)
            ->get();

        return response()->json(['notifications' => $notifications]);
    }

    public function markNotificationRead(Request $request, string $id): RedirectResponse
    {
        $notification = $request->user()->notifications()->where('id', $id)->first();
        $notification?->markAsRead();

        return back();
    }

    public function markAllNotificationsRead(Request $request): RedirectResponse
    {
        $request->user()->unreadNotifications->markAsRead();

        return back()->with('success', 'All notifications marked as read.');
    }

    public function search(Request $request, SearchService $searchService): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');
        $query = (string) $request->query('q', '');

        return Inertia::render('Search/Index', [
            'query' => $query,
            'results' => $searchService->search($organization, $request->user(), $query),
        ]);
    }
}
