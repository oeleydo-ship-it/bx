import React, { useState } from 'react';
import { Head, useForm } from '@inertiajs/react';
import { Pencil, Plus } from 'lucide-react';
import { AdminLayout } from '@/layouts/AdminLayout';
import { Badge, Button, Card, Input, Label, Modal, Textarea } from '@/components/ui/primitives';
import { formatBytes, formatCurrency } from '@/lib/utils';

interface PlanRow {
    id: number;
    slug: string;
    name: string;
    description: string | null;
    monthly_price_cents: number;
    annual_price_cents: number;
    stripe_monthly_price_id: string | null;
    stripe_annual_price_id: string | null;
    storage_limit_bytes: number;
    member_limit: number;
    active_request_limit: number;
    is_active: boolean;
    is_featured: boolean;
    sort_order: number;
    subscriptions_count: number;
    entitlements: { entitlement_key: string; is_enabled: boolean; limit_value: number | null }[];
}

interface CatalogItem {
    key: string;
    label: string;
    limit_unit: string | null;
}

const GB = 1024 * 1024 * 1024;

const toDollars = (cents: number) => (cents / 100).toFixed(2).replace(/\.00$/, '');
const toCents = (dollars: string) => Math.round((Number.parseFloat(dollars) || 0) * 100);

export default function AdminPlans({
    plans,
    entitlementCatalog = [],
}: {
    plans: PlanRow[];
    entitlementCatalog?: CatalogItem[];
}) {
    const [editing, setEditing] = useState<PlanRow | 'new' | null>(null);
    const labelFor = (key: string) => entitlementCatalog.find((item) => item.key === key)?.label ?? key;
    const limitUnitFor = (key: string) => entitlementCatalog.find((item) => item.key === key)?.limit_unit ?? null;

    return (
        <AdminLayout>
            <Head title="Subscription Plans" />
            <div className="page-body space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                            Subscription Plans & Entitlements
                        </h1>
                        <p className="text-xs text-slate-500">
                            Centralized pricing, quotas, and application entitlements across all plans.
                        </p>
                    </div>
                    <Button onClick={() => setEditing('new')}>
                        <Plus className="h-4 w-4" />
                        New plan
                    </Button>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {plans.map((plan) => (
                        <Card key={plan.id} className="space-y-3 p-5">
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <h3 className="flex flex-wrap items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                                        {plan.name}
                                        {!plan.is_active && <Badge variant="amber">Hidden from new sign-ups</Badge>}
                                        {plan.is_featured && <Badge variant="purple">Featured</Badge>}
                                    </h3>
                                    <p className="text-xs text-slate-500">
                                        {formatCurrency(plan.monthly_price_cents)}/mo ·{' '}
                                        {formatCurrency(plan.annual_price_cents)}/yr
                                    </p>
                                    {plan.description && <p className="mt-1 text-xs text-slate-600">{plan.description}</p>}
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                    <Badge variant="blue">{plan.subscriptions_count} active orgs</Badge>
                                    <Button size="xs" variant="outline" onClick={() => setEditing(plan)}>
                                        <Pencil className="h-3.5 w-3.5" />
                                        Edit
                                    </Button>
                                </div>
                            </div>

                            <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-950">
                                <div>
                                    <div className="text-slate-500">Storage</div>
                                    <div className="font-semibold">{formatBytes(plan.storage_limit_bytes)}</div>
                                </div>
                                <div>
                                    <div className="text-slate-500">Members</div>
                                    <div className="font-semibold">{plan.member_limit}</div>
                                </div>
                                <div>
                                    <div className="text-slate-500">Requests</div>
                                    <div className="font-semibold">{plan.active_request_limit}</div>
                                </div>
                            </div>

                            <div className="flex flex-wrap gap-1.5">
                                {plan.entitlements.map((e) => (
                                    <Badge key={e.entitlement_key} variant={e.is_enabled ? 'green' : 'default'}>
                                        {labelFor(e.entitlement_key)}:{' '}
                                        {!e.is_enabled
                                            ? 'OFF'
                                            : limitUnitFor(e.entitlement_key) && e.limit_value !== null
                                              ? e.limit_value.toLocaleString()
                                              : 'ON'}
                                    </Badge>
                                ))}
                            </div>
                        </Card>
                    ))}
                </div>
            </div>

            {editing && (
                <PlanForm
                    key={editing === 'new' ? 'new' : editing.id}
                    plan={editing === 'new' ? null : editing}
                    catalog={entitlementCatalog}
                    onClose={() => setEditing(null)}
                />
            )}
        </AdminLayout>
    );
}

function PlanForm({ plan, catalog, onClose }: { plan: PlanRow | null; catalog: CatalogItem[]; onClose: () => void }) {
    const enabled = (key: string) => plan?.entitlements.find((e) => e.entitlement_key === key)?.is_enabled ?? false;
    const savedLimit = (key: string) => {
        const value = plan?.entitlements.find((e) => e.entitlement_key === key)?.limit_value;
        return value === null || value === undefined ? '' : String(value);
    };
    const [monthly, setMonthly] = useState(toDollars(plan?.monthly_price_cents ?? 0));
    const [annual, setAnnual] = useState(toDollars(plan?.annual_price_cents ?? 0));

    const form = useForm({
        slug: '',
        name: plan?.name ?? '',
        description: plan?.description ?? '',
        monthly_price_cents: plan?.monthly_price_cents ?? 0,
        annual_price_cents: plan?.annual_price_cents ?? 0,
        stripe_monthly_price_id: plan?.stripe_monthly_price_id ?? '',
        stripe_annual_price_id: plan?.stripe_annual_price_id ?? '',
        storage_limit_gb: plan ? Math.max(1, Math.round(plan.storage_limit_bytes / GB)) : 1,
        member_limit: plan?.member_limit ?? 1,
        active_request_limit: plan?.active_request_limit ?? 0,
        is_active: plan?.is_active ?? true,
        is_featured: plan?.is_featured ?? false,
        sort_order: plan?.sort_order ?? 0,
        entitlements: Object.fromEntries(catalog.map((item) => [item.key, enabled(item.key)])) as Record<string, boolean>,
        entitlement_limits: Object.fromEntries(
            catalog.filter((item) => item.limit_unit).map((item) => [item.key, savedLimit(item.key)])
        ) as Record<string, string>,
    });

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.transform((data) => {
            const payload: Record<string, unknown> = {
                ...data,
                monthly_price_cents: toCents(monthly),
                annual_price_cents: toCents(annual),
                stripe_monthly_price_id: data.stripe_monthly_price_id || null,
                stripe_annual_price_id: data.stripe_annual_price_id || null,
                entitlement_limits: Object.fromEntries(
                    Object.entries(data.entitlement_limits).map(([key, value]) => [
                        key,
                        value.trim() === '' ? null : Number(value),
                    ])
                ),
            };
            if (plan) delete payload.slug;
            return payload;
        });
        const options = { preserveScroll: true, onSuccess: onClose };
        if (plan) {
            form.put(`/admin/plans/${plan.id}`, options);
        } else {
            form.post('/admin/plans', options);
        }
    };

    const error = (field: string) =>
        (form.errors as Record<string, string | undefined>)[field] ? (
            <p className="mt-1 text-xs text-red-600">{(form.errors as Record<string, string>)[field]}</p>
        ) : null;

    return (
        <Modal
            open
            onClose={onClose}
            maxWidth="max-w-2xl"
            title={plan ? `Edit ${plan.name}` : 'New plan'}
            description={
                plan
                    ? `${plan.subscriptions_count} workspace(s) use this plan. Changes apply to them immediately; lowering a limit blocks new additions but never deletes data.`
                    : 'New plans appear on sign-up and billing pages while they are active.'
            }
            footer={
                <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button type="submit" form="plan-form" disabled={form.processing}>
                        {form.processing ? 'Saving...' : plan ? 'Save plan' : 'Create plan'}
                    </Button>
                </div>
            }
        >
            <form id="plan-form" onSubmit={submit} className="space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                        <Label htmlFor="plan-name">Name</Label>
                        <Input id="plan-name" value={form.data.name} onChange={(e) => form.setData('name', e.target.value)} required />
                        {error('name')}
                    </div>
                    {plan ? (
                        <div>
                            <Label>Plan key</Label>
                            <p className="mt-2 text-sm text-slate-600">{plan.slug} (cannot be changed)</p>
                        </div>
                    ) : (
                        <div>
                            <Label htmlFor="plan-slug">Plan key</Label>
                            <Input
                                id="plan-slug"
                                value={form.data.slug}
                                onChange={(e) => form.setData('slug', e.target.value.toLowerCase())}
                                placeholder="e.g. enterprise"
                                required
                            />
                            {error('slug')}
                        </div>
                    )}
                    <div className="sm:col-span-2">
                        <Label htmlFor="plan-description">Description</Label>
                        <Textarea
                            id="plan-description"
                            rows={2}
                            value={form.data.description}
                            onChange={(e) => form.setData('description', e.target.value)}
                        />
                        {error('description')}
                    </div>
                </div>

                <fieldset className="space-y-3">
                    <legend className="text-sm font-bold">Pricing (USD)</legend>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                            <Label htmlFor="plan-monthly">Monthly price</Label>
                            <Input id="plan-monthly" type="number" min="0" step="0.01" value={monthly} onChange={(e) => setMonthly(e.target.value)} required />
                            {error('monthly_price_cents')}
                        </div>
                        <div>
                            <Label htmlFor="plan-annual">Annual price</Label>
                            <Input id="plan-annual" type="number" min="0" step="0.01" value={annual} onChange={(e) => setAnnual(e.target.value)} required />
                            {error('annual_price_cents')}
                        </div>
                        <div>
                            <Label htmlFor="plan-stripe-monthly">Stripe monthly price ID (optional)</Label>
                            <Input
                                id="plan-stripe-monthly"
                                value={form.data.stripe_monthly_price_id}
                                onChange={(e) => form.setData('stripe_monthly_price_id', e.target.value.trim())}
                                placeholder="price_..."
                            />
                            {error('stripe_monthly_price_id')}
                        </div>
                        <div>
                            <Label htmlFor="plan-stripe-annual">Stripe annual price ID (optional)</Label>
                            <Input
                                id="plan-stripe-annual"
                                value={form.data.stripe_annual_price_id}
                                onChange={(e) => form.setData('stripe_annual_price_id', e.target.value.trim())}
                                placeholder="price_..."
                            />
                            {error('stripe_annual_price_id')}
                        </div>
                    </div>
                    <p className="text-xs text-slate-500">
                        Checkout charges the Stripe price ID when Stripe is configured, so keep it in step with the amounts above.
                    </p>
                </fieldset>

                <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <legend className="mb-3 text-sm font-bold">Limits</legend>
                    <div>
                        <Label htmlFor="plan-storage">Storage (GB)</Label>
                        <Input id="plan-storage" type="number" min="1" value={form.data.storage_limit_gb} onChange={(e) => form.setData('storage_limit_gb', Number(e.target.value))} required />
                        {error('storage_limit_gb')}
                    </div>
                    <div>
                        <Label htmlFor="plan-members">Members</Label>
                        <Input id="plan-members" type="number" min="1" value={form.data.member_limit} onChange={(e) => form.setData('member_limit', Number(e.target.value))} required />
                        {error('member_limit')}
                    </div>
                    <div>
                        <Label htmlFor="plan-requests">Active requests</Label>
                        <Input id="plan-requests" type="number" min="0" value={form.data.active_request_limit} onChange={(e) => form.setData('active_request_limit', Number(e.target.value))} required />
                        {error('active_request_limit')}
                    </div>
                </fieldset>

                <fieldset className="space-y-2">
                    <legend className="text-sm font-bold">Applications and features</legend>
                    <p className="text-xs text-slate-500">
                        Leave a limit blank for unlimited. Client Portal follows the active requests limit above.
                    </p>
                    <div className="divide-y divide-slate-100 rounded-md border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                        {catalog.map((item) => {
                            const isOn = form.data.entitlements[item.key] ?? false;
                            return (
                                <div key={item.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2.5">
                                    <label className="flex cursor-pointer items-center gap-2 text-sm">
                                        <input
                                            type="checkbox"
                                            checked={isOn}
                                            onChange={(e) => form.setData('entitlements', { ...form.data.entitlements, [item.key]: e.target.checked })}
                                            className="h-4 w-4 rounded-xs border-slate-400"
                                        />
                                        {item.label}
                                    </label>
                                    {item.limit_unit && isOn && (
                                        <span className="flex items-center gap-2 text-xs text-slate-500">
                                            <Input
                                                type="number"
                                                min="0"
                                                aria-label={`${item.label} limit`}
                                                value={form.data.entitlement_limits[item.key] ?? ''}
                                                onChange={(e) =>
                                                    form.setData('entitlement_limits', {
                                                        ...form.data.entitlement_limits,
                                                        [item.key]: e.target.value,
                                                    })
                                                }
                                                placeholder="Unlimited"
                                                className="h-8 w-28"
                                            />
                                            {item.limit_unit}
                                        </span>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                    {error('entitlements')}
                    {error('entitlement_limits')}
                </fieldset>

                <fieldset className="flex flex-wrap items-end gap-6">
                    <legend className="mb-2 text-sm font-bold">Availability</legend>
                    <label className="flex cursor-pointer items-center gap-2 text-sm">
                        <input type="checkbox" checked={form.data.is_active} onChange={(e) => form.setData('is_active', e.target.checked)} className="h-4 w-4 rounded-xs border-slate-400" />
                        Offer to new workspaces
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 text-sm">
                        <input type="checkbox" checked={form.data.is_featured} onChange={(e) => form.setData('is_featured', e.target.checked)} className="h-4 w-4 rounded-xs border-slate-400" />
                        Featured
                    </label>
                    <div className="w-28">
                        <Label htmlFor="plan-order">Display order</Label>
                        <Input id="plan-order" type="number" min="0" value={form.data.sort_order} onChange={(e) => form.setData('sort_order', Number(e.target.value))} />
                    </div>
                    {error('is_active')}
                </fieldset>
            </form>
        </Modal>
    );
}
