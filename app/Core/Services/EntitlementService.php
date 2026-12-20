<?php

namespace App\Core\Services;

use App\Core\Models\Application;
use App\Core\Models\Organization;
use App\Core\Models\Plan;
use App\Core\Models\PlanEntitlement;
use App\Modules\AiProcessing\Models\AiDocumentJob;
use App\Modules\ClientPortal\Models\DocumentRequestTemplate;
use App\Modules\DigitalSignatures\Models\SignatureRequest;
use App\Modules\DocumentGenerator\Models\GeneratedDocument;
use App\Modules\Documents\Models\DocumentShare;
use App\Modules\Documents\Models\ExpiryReminder;
use App\Modules\FormBuilder\Models\PortalForm;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class EntitlementService
{
    /**
     * Plan limits counted per workspace. "month" limits reset each calendar month (deleting an
     * item does not give the allowance back); "total" limits cap how many exist at once.
     *
     * @var array<string, array{label: string, period: 'month'|'total'}>
     */
    public const QUOTAS = [
        'app.digital-signatures' => ['label' => 'Signature requests', 'period' => 'month'],
        'app.ai-processing' => ['label' => 'AI document analyses', 'period' => 'month'],
        'app.document-generator' => ['label' => 'Generated documents', 'period' => 'month'],
        'app.forms' => ['label' => 'Forms', 'period' => 'total'],
        'app.renewal-reminders' => ['label' => 'Renewals tracked', 'period' => 'total'],
        'sharing.external' => ['label' => 'Active external share links', 'period' => 'total'],
        'portal.templates' => ['label' => 'Request templates', 'period' => 'total'],
    ];

    /** Readable names for plan features that are not applications. */
    public const FEATURE_LABELS = [
        'sharing.external' => 'External share links',
        'portal.templates' => 'Request templates',
        'portal.reminders' => 'Automatic client reminders',
        'audit.extended' => 'Extended audit history',
        'permissions.advanced' => 'Advanced permissions',
    ];

    /** Days of audit history a workspace sees when its plan has no extended audit entitlement. */
    public const DEFAULT_AUDIT_HISTORY_DAYS = 30;

    public function currentPlan(Organization $organization): ?Plan
    {
        return $organization->currentPlan();
    }

    public function hasEntitlement(Organization $organization, string $entitlementKey): bool
    {
        $plan = $this->currentPlan($organization);
        if (! $plan) {
            return false;
        }

        return $plan->hasEntitlement($entitlementKey);
    }

    public function canAddMember(Organization $organization): bool
    {
        $plan = $this->currentPlan($organization);
        if (! $plan) {
            return false;
        }

        $currentCount = $organization->members()->count();

        return $currentCount < $plan->member_limit;
    }

    public function canCreateActiveRequest(Organization $organization): bool
    {
        $plan = $this->currentPlan($organization);
        if (! $plan || ! $plan->hasEntitlement('app.client-portal')) {
            return false;
        }

        if (! Schema::hasTable('document_requests')) {
            return true;
        }

        $activeCount = DB::table('document_requests')
            ->where('organization_id', $organization->id)
            ->whereNull('deleted_at')
            ->whereNotIn('status', ['completed', 'cancelled', 'draft'])
            ->count();

        return $activeCount < $plan->active_request_limit;
    }

    public function hasStorageQuota(Organization $organization, int $additionalBytes): bool
    {
        return $organization->hasStorageFor($additionalBytes);
    }

    /**
     * The plan's limit for a quota key: null when unlimited, 0 when the plan does not include it.
     */
    public function limitFor(Organization $organization, string $key): ?int
    {
        $plan = $this->currentPlan($organization);
        if (! $plan || ! $plan->hasEntitlement($key)) {
            return 0;
        }

        return $plan->entitlementLimit($key);
    }

    /** How much of a quota the workspace has used in its current period. */
    public function usageFor(Organization $organization, string $key): int
    {
        $startOfMonth = now()->startOfMonth();

        $query = match ($key) {
            'app.digital-signatures' => SignatureRequest::withTrashed()->where('created_at', '>=', $startOfMonth),
            'app.ai-processing' => AiDocumentJob::query()->where('created_at', '>=', $startOfMonth),
            'app.document-generator' => GeneratedDocument::query()->where('created_at', '>=', $startOfMonth),
            'app.forms' => PortalForm::query(),
            'app.renewal-reminders' => ExpiryReminder::query(),
            'sharing.external' => DocumentShare::query()
                ->whereNull('shared_with_user_id')
                ->whereNull('revoked_at')
                ->where(fn (Builder $q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now())),
            'portal.templates' => DocumentRequestTemplate::query(),
            default => null,
        };

        return $query ? $query->where('organization_id', $organization->id)->count() : 0;
    }

    /**
     * Why the workspace cannot add one more item under this quota, or null when it can.
     */
    public function quotaBlockReason(Organization $organization, string $key): ?string
    {
        $rule = self::QUOTAS[$key] ?? null;
        if (! $rule) {
            return null;
        }

        $limit = $this->limitFor($organization, $key);
        $planName = $this->currentPlan($organization)?->name ?? 'current';

        if ($limit === 0) {
            return "{$rule['label']} are not included in the {$planName} plan. Upgrade in Plan and Billing to use them.";
        }

        if ($limit !== null && $this->usageFor($organization, $key) >= $limit) {
            $period = $rule['period'] === 'month' ? ' this month' : '';

            return "{$rule['label']}: your {$planName} plan's limit of {$limit}{$period} has been reached. Upgrade in Plan and Billing for more.";
        }

        return null;
    }

    /**
     * Every quota with its limit and current usage, for the Home and Billing pages.
     *
     * @return array<int, array{key: string, label: string, period: string, used: int, limit: int|null, included: bool}>
     */
    public function quotaSummary(Organization $organization): array
    {
        $rows = [];
        foreach (self::QUOTAS as $key => $rule) {
            $limit = $this->limitFor($organization, $key);
            $rows[] = [
                'key' => $key,
                'label' => $rule['label'],
                'period' => $rule['period'],
                'used' => $limit === 0 ? 0 : $this->usageFor($organization, $key),
                'limit' => $limit,
                'included' => $limit !== 0,
            ];
        }

        return $rows;
    }

    /** How many days back the workspace audit log reaches; null means the full history. */
    public function auditHistoryDays(Organization $organization): ?int
    {
        $plan = $this->currentPlan($organization);
        if ($plan && $plan->hasEntitlement('audit.extended')) {
            return $plan->entitlementLimit('audit.extended');
        }

        return self::DEFAULT_AUDIT_HISTORY_DAYS;
    }

    /**
     * Every entitlement a plan can grant: each application's gate plus any feature key already in use.
     * Limitable items carry `limit_unit`, describing what their number counts.
     *
     * @return array<int, array{key: string, label: string, limit_unit: string|null}>
     */
    public function catalog(): array
    {
        $catalog = Application::query()
            ->whereNotNull('required_entitlement')
            ->orderBy('sort_order')
            ->get(['name', 'required_entitlement'])
            ->mapWithKeys(fn (Application $application) => [$application->required_entitlement => $application->name])
            ->all();

        foreach (PlanEntitlement::query()->distinct()->orderBy('entitlement_key')->pluck('entitlement_key') as $key) {
            $catalog[$key] ??= self::FEATURE_LABELS[$key] ?? Str::headline(str_replace('.', ' ', $key));
        }

        $limitUnits = collect(self::QUOTAS)
            ->map(fn (array $rule) => mb_strtolower($rule['label']).($rule['period'] === 'month' ? ' per month' : ' at a time'))
            ->put('audit.extended', 'days of audit history')
            ->all();

        return collect($catalog)
            ->map(fn (string $label, string $key) => ['key' => $key, 'label' => $label, 'limit_unit' => $limitUnits[$key] ?? null])
            ->values()
            ->all();
    }

    public function usageSummary(Organization $organization): array
    {
        $plan = $this->currentPlan($organization);
        $storageLimit = $plan?->storage_limit_bytes ?? 1073741824;
        $storageUsed = $organization->storage_used_bytes;

        $activeRequests = Schema::hasTable('document_requests')
            ? DB::table('document_requests')
                ->where('organization_id', $organization->id)
                ->whereNull('deleted_at')
                ->whereNotIn('status', ['completed', 'cancelled', 'draft'])
                ->count()
            : 0;

        return [
            'plan' => $plan ? [
                'id' => $plan->id,
                'slug' => $plan->slug,
                'name' => $plan->name,
                'monthly_price_cents' => $plan->monthly_price_cents,
                'annual_price_cents' => $plan->annual_price_cents,
            ] : null,
            'billing_cycle' => $organization->activeSubscription()->value('billing_cycle'),
            'storage_used_bytes' => $storageUsed,
            'storage_limit_bytes' => $storageLimit,
            'storage_percent' => $storageLimit > 0 ? min(100, round(($storageUsed / $storageLimit) * 100, 1)) : 0,
            'members_used' => $organization->members()->count(),
            'members_limit' => $plan?->member_limit ?? 1,
            'active_requests_used' => $activeRequests,
            'active_requests_limit' => $plan?->active_request_limit ?? 0,
        ];
    }
}
