import React, { useState } from 'react';
import { Head, router } from '@inertiajs/react';
import { Check, CreditCard, Minus } from 'lucide-react';
import { AppShellLayout } from '@/layouts/AppShellLayout';
import { PageHeader } from '@/components/PageSections';
import { QuotaMeters, UsageMeter, type PlanQuota } from '@/components/PlanUsage';
import { Badge, Button, Card } from '@/components/ui/primitives';
import { cn, formatBytes, formatCurrency } from '@/lib/utils';
import type { UsageSummary } from '@/types';

interface PlanEntitlementRow {
    entitlement_key: string;
    is_enabled: boolean;
    limit_value: number | null;
}

interface PlanRow {
    id: number;
    slug: string;
    name: string;
    description: string | null;
    monthly_price_cents: number;
    annual_price_cents: number;
    storage_limit_bytes: number;
    member_limit: number;
    active_request_limit: number;
    is_featured: boolean;
    entitlements: PlanEntitlementRow[];
}

interface CatalogItem {
    key: string;
    label: string;
    limit_unit: string | null;
}

/** Percentage saved by paying yearly instead of twelve monthly payments. */
function annualSavingPercent(plan: PlanRow): number {
    const twelveMonths = plan.monthly_price_cents * 12;
    if (twelveMonths <= 0 || plan.annual_price_cents >= twelveMonths) {
        return 0;
    }
    return Math.round(((twelveMonths - plan.annual_price_cents) / twelveMonths) * 100);
}

/** What a plan gives for one catalog item, e.g. "150 signature requests per month". */
function featureDetail(item: CatalogItem, entitlement: PlanEntitlementRow | undefined, plan: PlanRow): string | null {
    if (!entitlement?.is_enabled) {
        return null;
    }
    if (item.key === 'app.client-portal') {
        return `${plan.active_request_limit.toLocaleString()} active requests`;
    }
    if (!item.limit_unit) {
        return null;
    }
    return entitlement.limit_value === null
        ? `Unlimited ${item.limit_unit}`
        : `${entitlement.limit_value.toLocaleString()} ${item.limit_unit}`;
}

export default function Billing({
    subscription,
    plans,
    usage,
    quotas = [],
    featureCatalog = [],
}: {
    subscription: { id: string; status: string; billing_cycle: string; plan: PlanRow } | null;
    plans: PlanRow[];
    usage: UsageSummary;
    quotas?: PlanQuota[];
    featureCatalog?: CatalogItem[];
}) {
    const [cycle, setCycle] = useState<'monthly' | 'annual'>(
        (subscription?.billing_cycle as 'monthly' | 'annual') || 'monthly'
    );
    const [confirmingCancel, setConfirmingCancel] = useState(false);
    const bestSaving = Math.max(0, ...plans.map(annualSavingPercent));
    const currentCycle = subscription?.billing_cycle ?? usage.billing_cycle ?? 'monthly';

    const selectPlan = (planSlug: string) => {
        router.post('/settings/organization/billing/subscribe', { plan_slug: planSlug, billing_cycle: cycle });
    };

    return (
        <AppShellLayout>
            <Head title="Plan and Billing" />

            <div className="page-body space-y-6">
                <PageHeader
                    title="Plan and Billing"
                    icon={CreditCard}
                    description="Your workspace's plan, what it includes, and how much of it you're using."
                    actions={
                        <div
                            role="group"
                            aria-label="Billing cycle"
                            className="inline-flex rounded-md border border-[#E3E1E8] bg-white p-1 text-sm dark:border-slate-700 dark:bg-slate-900"
                        >
                            {(['monthly', 'annual'] as const).map((option) => (
                                <button
                                    key={option}
                                    type="button"
                                    aria-pressed={cycle === option}
                                    onClick={() => setCycle(option)}
                                    className={cn(
                                        'rounded px-3 py-1.5 font-medium cursor-pointer',
                                        cycle === option
                                            ? 'bg-[#26065D] text-white'
                                            : 'text-[#5B5966] hover:bg-[#F7F6F9] dark:text-slate-300'
                                    )}
                                >
                                    {option === 'monthly' ? 'Monthly' : `Annual${bestSaving > 0 ? ` (save up to ${bestSaving}%)` : ''}`}
                                </button>
                            ))}
                        </div>
                    }
                />

                <Card className="grid gap-6 p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                    <div>
                        <p className="text-sm text-[#5B5966] dark:text-slate-400">Current plan</p>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                            <span className="text-2xl font-bold text-[#191823] dark:text-white">
                                {usage.plan?.name ?? 'No plan'}
                            </span>
                            <Badge variant="green">{subscription?.status ?? 'active'}</Badge>
                        </div>
                        {usage.plan && (
                            <p className="mt-1 text-sm text-[#5B5966] dark:text-slate-400">
                                {usage.plan.monthly_price_cents === 0
                                    ? 'Free'
                                    : currentCycle === 'annual'
                                      ? `${formatCurrency(usage.plan.annual_price_cents)} billed yearly`
                                      : `${formatCurrency(usage.plan.monthly_price_cents)} billed monthly`}
                            </p>
                        )}
                        {usage.plan && usage.plan.slug !== 'free' && (
                            <div className="mt-4">
                                {confirmingCancel ? (
                                    <div className="space-y-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
                                        <p>Cancel and move this workspace to the Free plan? Apps outside Free will be locked; no files are deleted.</p>
                                        <div className="flex gap-2">
                                            <Button
                                                size="sm"
                                                variant="danger"
                                                onClick={() => router.post('/settings/organization/billing/cancel')}
                                            >
                                                Cancel subscription
                                            </Button>
                                            <Button size="sm" variant="outline" onClick={() => setConfirmingCancel(false)}>
                                                Keep plan
                                            </Button>
                                        </div>
                                    </div>
                                ) : (
                                    <Button size="sm" variant="outline" onClick={() => setConfirmingCancel(true)}>
                                        Cancel subscription
                                    </Button>
                                )}
                            </div>
                        )}
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <UsageMeter
                            label="Storage"
                            used={usage.storage_used_bytes}
                            limit={usage.storage_limit_bytes}
                            usedText={formatBytes(usage.storage_used_bytes)}
                            limitText={formatBytes(usage.storage_limit_bytes)}
                        />
                        <UsageMeter label="Team seats" used={usage.members_used} limit={usage.members_limit} />
                        {usage.active_requests_limit > 0 && (
                            <UsageMeter
                                label="Active client requests"
                                used={usage.active_requests_used}
                                limit={usage.active_requests_limit}
                            />
                        )}
                        <QuotaMeters quotas={quotas} />
                    </div>
                </Card>

                <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4">
                    {plans.map((plan) => {
                        const isCurrent = usage.plan?.slug === plan.slug;
                        const saving = annualSavingPercent(plan);
                        const price =
                            cycle === 'annual' ? Math.round(plan.annual_price_cents / 12) : plan.monthly_price_cents;

                        return (
                            <Card
                                key={plan.id}
                                className={cn(
                                    'flex flex-col p-5',
                                    isCurrent
                                        ? 'ring-2 ring-[#26065D] dark:ring-blue-400'
                                        : plan.is_featured && 'ring-1 ring-[#26065D]/40'
                                )}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <h2 className="text-lg font-semibold text-[#191823] dark:text-white">{plan.name}</h2>
                                    {isCurrent ? (
                                        <Badge variant="blue">Current</Badge>
                                    ) : (
                                        plan.is_featured && <Badge variant="blue">Popular</Badge>
                                    )}
                                </div>
                                {plan.description && (
                                    <p className="mt-1 text-sm text-[#5B5966] dark:text-slate-400">{plan.description}</p>
                                )}
                                <div className="mt-4">
                                    <span className="text-3xl font-bold text-[#191823] dark:text-white">
                                        {formatCurrency(price)}
                                    </span>
                                    <span className="text-sm text-[#5B5966]"> / month</span>
                                    <p className="mt-0.5 h-5 text-xs text-[#5B5966] dark:text-slate-400">
                                        {cycle === 'annual' && plan.annual_price_cents > 0
                                            ? `${formatCurrency(plan.annual_price_cents)} billed yearly${saving > 0 ? ` · save ${saving}%` : ''}`
                                            : ''}
                                    </p>
                                </div>

                                <ul className="mt-4 space-y-2 border-t border-[#ECEBF0] pt-4 text-sm dark:border-slate-800">
                                    <li className="flex gap-2">
                                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                                        {formatBytes(plan.storage_limit_bytes)} storage
                                    </li>
                                    <li className="flex gap-2">
                                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                                        {plan.member_limit === 1 ? '1 team member' : `Up to ${plan.member_limit} team members`}
                                    </li>
                                    {featureCatalog.map((item) => {
                                        const entitlement = plan.entitlements.find((e) => e.entitlement_key === item.key);
                                        const included = !!entitlement?.is_enabled;
                                        const detail = featureDetail(item, entitlement, plan);
                                        return (
                                            <li
                                                key={item.key}
                                                className={cn('flex gap-2', !included && 'text-slate-400 dark:text-slate-600')}
                                            >
                                                {included ? (
                                                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                                                ) : (
                                                    <Minus className="mt-0.5 h-4 w-4 shrink-0" />
                                                )}
                                                <span>
                                                    <span className={cn(!included && 'line-through')}>{item.label}</span>
                                                    {detail && (
                                                        <span className="block text-xs text-[#5B5966] dark:text-slate-400">
                                                            {detail}
                                                        </span>
                                                    )}
                                                </span>
                                            </li>
                                        );
                                    })}
                                </ul>

                                <div className="mt-auto pt-6">
                                    <Button
                                        variant={isCurrent ? 'outline' : 'primary'}
                                        disabled={isCurrent && currentCycle === cycle}
                                        className="w-full"
                                        onClick={() => selectPlan(plan.slug)}
                                    >
                                        {isCurrent
                                            ? currentCycle === cycle
                                                ? 'Current plan'
                                                : `Switch to ${cycle} billing`
                                            : `Switch to ${plan.name}`}
                                    </Button>
                                </div>
                            </Card>
                        );
                    })}
                </div>
            </div>
        </AppShellLayout>
    );
}
