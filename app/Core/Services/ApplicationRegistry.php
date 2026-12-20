<?php

namespace App\Core\Services;

use App\Core\Models\Application;
use App\Core\Models\Organization;
use App\Core\Models\Plan;
use App\Core\Models\Role;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class ApplicationRegistry
{
    public const ACCESS_ALLOWED = 'allowed';

    public const ACCESS_COMING_SOON = 'coming_soon';

    public const ACCESS_UPGRADE_REQUIRED = 'upgrade_required';

    public const ACCESS_FORBIDDEN = 'forbidden';

    public const ACCESS_MAINTENANCE = 'maintenance';

    public const ACCESS_DISABLED = 'disabled';

    public const ACCESS_NOT_FOUND = 'not_found';

    /** @var array<string, bool> */
    private array $knownTables = [];

    public function __construct(
        private readonly EntitlementService $entitlements
    ) {}

    public function allVisible(): Collection
    {
        return Application::query()
            ->where('is_visible', true)
            ->orderBy('sort_order')
            ->get();
    }

    public function findByKey(string $key): ?Application
    {
        return Application::query()->where('key', $key)->first();
    }

    /**
     * Evaluate full server-side access logic for an application.
     *
     * @return array{status: string, application: ?Application, reason: ?string}
     */
    public function evaluateAccess(string $appKey, Organization $organization, User $user): array
    {
        $app = $this->findByKey($appKey);

        if (! $app) {
            return [
                'status' => self::ACCESS_NOT_FOUND,
                'application' => null,
                'reason' => 'Application does not exist.',
            ];
        }

        return $this->evaluateLoadedAccess($app, $organization, $user);
    }

    /**
     * Evaluate access for an application that is already loaded.
     *
     * The launcher passes preloaded organization overrides, plan and role, so checking every
     * application costs a fixed number of queries instead of several per application.
     *
     * @param  array{overrides: Collection<int, mixed>, plan: ?Plan, role: ?Role}|null  $preloaded
     * @return array{status: string, application: ?Application, reason: ?string}
     */
    private function evaluateLoadedAccess(Application $app, Organization $organization, User $user, ?array $preloaded = null): array
    {
        if ($app->isDisabled()) {
            return [
                'status' => self::ACCESS_DISABLED,
                'application' => $app,
                'reason' => 'This application is currently disabled.',
            ];
        }

        if ($app->isMaintenance()) {
            return [
                'status' => self::ACCESS_MAINTENANCE,
                'application' => $app,
                'reason' => 'This application is undergoing scheduled maintenance.',
            ];
        }

        if ($app->isComingSoon()) {
            return [
                'status' => self::ACCESS_COMING_SOON,
                'application' => $app,
                'reason' => 'This application is coming soon to BoxDocuments.',
            ];
        }

        // Check org-level disable override
        $orgApp = $preloaded !== null
            ? $preloaded['overrides']->get($app->id)
            : $organization->organizationApplications()->where('application_id', $app->id)->first();

        if ($orgApp && ! $orgApp->is_enabled) {
            return [
                'status' => self::ACCESS_DISABLED,
                'application' => $app,
                'reason' => 'This application has been disabled by your organization administrator.',
            ];
        }

        // Check subscription entitlement
        if ($app->required_entitlement && ! $this->planIncludes($organization, $app->required_entitlement, $preloaded)) {
            return [
                'status' => self::ACCESS_UPGRADE_REQUIRED,
                'application' => $app,
                'reason' => 'Your current subscription plan does not include this application.',
            ];
        }

        // Check user permission
        $hasPermission = $preloaded !== null
            ? $user->roleGrantsPermission($preloaded['role'], $app->required_permission ?? '')
            : $user->hasPermissionIn($organization, $app->required_permission ?? '');

        if ($app->required_permission && ! $hasPermission) {
            return [
                'status' => self::ACCESS_FORBIDDEN,
                'application' => $app,
                'reason' => 'You do not have permission to access this application.',
            ];
        }

        return [
            'status' => self::ACCESS_ALLOWED,
            'application' => $app,
            'reason' => null,
        ];
    }

    /**
     * Build the dynamic launcher data for the main dashboard and global app switcher.
     *
     * @return array{active: array<int, array<string, mixed>>, upcoming: array<int, array<string, mixed>>}
     */
    public function getLauncherApps(Organization $organization, User $user): array
    {
        $apps = $this->allVisible();
        $preloaded = [
            'overrides' => $organization->organizationApplications()->get()->keyBy('application_id'),
            'plan' => $this->entitlements->currentPlan($organization),
            'role' => $user->roleIn($organization),
        ];
        $active = [];
        $upcoming = [];

        foreach ($apps as $app) {
            if ($app->isDisabled()) {
                continue;
            }

            $access = $this->evaluateLoadedAccess($app, $organization, $user, $preloaded);

            $item = [
                'id' => $app->id,
                'key' => $app->key,
                'name' => $app->name,
                'description' => $app->description,
                'icon' => $app->icon,
                'color' => $app->color,
                'route' => $app->route,
                'status' => $app->status,
                'access_status' => $access['status'],
                'has_access' => $access['status'] === self::ACCESS_ALLOWED,
                'requires_upgrade' => $access['status'] === self::ACCESS_UPGRADE_REQUIRED,
                'sort_order' => $app->sort_order,
                'metadata' => $app->metadata ?? [],
                'usage_summary' => $this->usageSummaryFor($app->key, $organization),
            ];

            if ($app->isComingSoon()) {
                $upcoming[] = $item;
            } else {
                $active[] = $item;
            }
        }

        return [
            'active' => $active,
            'upcoming' => $upcoming,
        ];
    }

    private function usageSummaryFor(string $appKey, Organization $organization): ?string
    {
        if ($appKey === 'documents' && $this->tableExists('documents')) {
            $count = DB::table('documents')
                ->where('organization_id', $organization->id)
                ->whereNull('deleted_at')
                ->count();

            return $count === 1 ? '1 document stored' : "{$count} documents stored";
        }

        if ($appKey === 'client-portal' && $this->tableExists('document_requests')) {
            $activeRequests = DB::table('document_requests')
                ->where('organization_id', $organization->id)
                ->whereNull('deleted_at')
                ->whereNotIn('status', ['completed', 'cancelled', 'draft'])
                ->count();

            return $activeRequests === 1 ? '1 active request' : "{$activeRequests} active requests";
        }

        if ($appKey === 'pdf-tools' && $this->tableExists('documents')) {
            $processed = DB::table('documents')
                ->where('organization_id', $organization->id)
                ->where('source', 'pdf_tools')
                ->whereNull('deleted_at')
                ->count();

            return $processed === 1 ? '1 processed PDF' : "{$processed} processed PDFs";
        }

        if ($appKey === 'renewal-reminders' && $this->tableExists('expiry_reminders')) {
            $activeRows = DB::table('expiry_reminders')
                ->where('organization_id', $organization->id)
                ->where('status', 'active')
                ->get(['amount_cents', 'billing_cycle']);

            $count = $activeRows->count();
            $monthlyCents = 0;
            foreach ($activeRows as $row) {
                $amt = (int) ($row->amount_cents ?? 0);
                if ($amt <= 0) {
                    continue;
                }
                $monthlyCents += match ($row->billing_cycle) {
                    'monthly' => $amt,
                    'quarterly' => (int) round($amt / 3),
                    'annual' => (int) round($amt / 12),
                    default => 0,
                };
            }

            $countLabel = $count === 1 ? '1 active renewal' : "{$count} active renewals";
            if ($monthlyCents > 0) {
                $dollars = number_format($monthlyCents / 100, $monthlyCents % 100 === 0 ? 0 : 2);

                return "{$countLabel} · \${$dollars}/mo";
            }

            return $countLabel;
        }

        return null;
    }

    /**
     * Check an entitlement against the preloaded plan when the launcher supplied one.
     *
     * @param  array{overrides: Collection<int, mixed>, plan: ?Plan, role: ?Role}|null  $preloaded
     */
    private function planIncludes(Organization $organization, string $entitlementKey, ?array $preloaded): bool
    {
        if ($preloaded === null) {
            return $this->entitlements->hasEntitlement($organization, $entitlementKey);
        }

        return $preloaded['plan']?->hasEntitlement($entitlementKey) ?? false;
    }

    /**
     * Check a table once per registry instance instead of once per launcher item.
     */
    private function tableExists(string $table): bool
    {
        return $this->knownTables[$table] ??= Schema::hasTable($table);
    }
}
