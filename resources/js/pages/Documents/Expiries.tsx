import React, { useState } from 'react';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import { AlertTriangle, CalendarClock, CheckCircle2, Clock, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { DocumentsLayout } from '@/layouts/DocumentsLayout';
import {
    Badge,
    Button,
    Card,
    EmptyState,
    Input,
    Label,
    Modal,
    Select,
    Textarea,
} from '@/components/ui/primitives';
import { formatCurrency, formatDate } from '@/lib/utils';
import type { PageProps } from '@/types';

interface ReminderRow {
    id: string;
    title: string;
    category: string;
    expires_on: string;
    days_remaining: number;
    computed_status: 'expired' | 'expiring_soon' | 'active' | 'renewed' | 'dismissed';
    recipient_email: string;
    amount_cents: number | null;
    billing_cycle: string | null;
    notes: string | null;
    document?: { id: string; name: string; folder_id: string | null } | null;
    client?: { id: string; name: string } | null;
}

const CATEGORIES = [
    ['document_expiry', 'Document Expiry'],
    ['license_renewal', 'Trade License Renewal'],
    ['contract_renewal', 'Contract Renewal'],
    ['subscription_renewal', 'Subscription Renewal'],
    ['insurance_renewal', 'Insurance Renewal'],
    ['visa_id_expiry', 'Visa / Passport / ID Expiry'],
];

export default function DocumentsExpiries({
    reminders,
    stats,
    documents,
    clients,
    filters,
}: {
    reminders: ReminderRow[];
    stats: { expired: number; expiring_soon: number; active: number; renewed: number };
    documents: { id: string; name: string }[];
    clients: { id: string; name: string }[];
    filters: { category: string };
}) {
    const { auth } = usePage<PageProps>().props;
    const [open, setOpen] = useState(false);

    const form = useForm({
        title: '',
        category: 'license_renewal',
        expires_on: '',
        recipient_email: auth.user?.email || '',
        document_id: '',
        client_id: '',
        amount_dollars: '',
        billing_cycle: 'annual',
        notes: '',
    });

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.post('/app/documents/expiries', {
            onSuccess: () => {
                form.reset('title', 'expires_on', 'amount_dollars', 'notes');
                setOpen(false);
            },
        });
    };

    const renewItem = (r: ReminderRow) => {
        const nextDate = prompt(
            'Enter next expiry/renewal date (YYYY-MM-DD) to roll over, or leave blank to mark completed:',
            ''
        );
        if (nextDate === null) return;
        router.post(`/app/documents/expiries/${r.id}/renew`, {
            next_expires_on: nextDate.trim() || null,
        });
    };

    const statusBadge = (s: ReminderRow['computed_status']) => {
        if (s === 'expired') return 'red';
        if (s === 'expiring_soon') return 'amber';
        if (s === 'renewed') return 'green';
        return 'blue';
    };

    return (
        <DocumentsLayout>
            <Head title="Expiry & Renewal Reminders" />

            <div className="page-body space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1 className="document-title">
                            Document Expiry &amp; Subscription Renewal Reminders
                        </h1>
                        <p className="text-xs text-slate-500">
                            Track expiring trade licenses, visas, contracts, insurance policies, and recurring
                            subscriptions with automated alerts (30, 14, 7, and 1 day before expiry).
                        </p>
                    </div>
                    <Button onClick={() => setOpen(true)}>
                        <Plus className="h-4 w-4" />
                        Add Expiry / Renewal
                    </Button>
                </div>

                {/* KPI Cards */}
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                    <Card className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>Expired</span>
                            <AlertTriangle className="h-4 w-4 text-red-600" />
                        </div>
                        <div className="mt-1 text-2xl font-bold text-red-600">{stats.expired}</div>
                    </Card>
                    <Card className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>Expiring Within 30d</span>
                            <Clock className="h-4 w-4 text-amber-500" />
                        </div>
                        <div className="mt-1 text-2xl font-bold text-amber-600">{stats.expiring_soon}</div>
                    </Card>
                    <Card className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>Active Tracked</span>
                            <CalendarClock className="h-4 w-4 text-blue-600" />
                        </div>
                        <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{stats.active}</div>
                    </Card>
                    <Card className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>Renewed</span>
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        </div>
                        <div className="mt-1 text-2xl font-bold text-emerald-600">{stats.renewed}</div>
                    </Card>
                </div>

                {/* Category Filter */}
                <div className="flex items-center gap-2">
                    <Select
                        value={filters.category}
                        onChange={(e) =>
                            router.get('/app/documents/expiries', { category: e.target.value }, { preserveState: true })
                        }
                        className="w-56"
                    >
                        <option value="">All Categories</option>
                        {CATEGORIES.map(([key, label]) => (
                            <option key={key} value={key}>
                                {label}
                            </option>
                        ))}
                    </Select>
                </div>

                {reminders.length === 0 ? (
                    <EmptyState
                        icon={CalendarClock}
                        title="No expiry or renewal reminders yet"
                        description="Track document expirations, licenses, contracts, and software subscriptions so you never miss a renewal."
                        action={
                            <Button onClick={() => setOpen(true)}>
                                <Plus className="h-4 w-4" /> Add First Reminder
                            </Button>
                        }
                    />
                ) : (
                    <Card className="overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                                    <tr>
                                        <th className="px-4 py-3 font-medium">Item / Linked Record</th>
                                        <th className="px-4 py-3 font-medium">Category</th>
                                        <th className="px-4 py-3 font-medium">Expires / Renews</th>
                                        <th className="px-4 py-3 font-medium">Cost</th>
                                        <th className="px-4 py-3 font-medium">Status</th>
                                        <th className="px-4 py-3 text-right font-medium">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                    {reminders.map((r) => (
                                        <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                                            <td className="px-4 py-3">
                                                <div className="font-semibold text-slate-900 dark:text-white">
                                                    {r.title}
                                                </div>
                                                <div className="text-2xs text-slate-500">
                                                    Notify: {r.recipient_email}
                                                    {r.document && (
                                                        <>
                                                            {' '}
                                                            · Doc:{' '}
                                                            <Link
                                                                href={`/app/documents/files?search=${encodeURIComponent(r.document.name)}`}
                                                                className="text-blue-600 underline"
                                                            >
                                                                {r.document.name}
                                                            </Link>
                                                        </>
                                                    )}
                                                    {r.client && ` · Client: ${r.client.name}`}
                                                </div>
                                            </td>
                                            <td className="px-4 py-3 capitalize text-slate-600 dark:text-slate-400">
                                                {r.category.replace(/_/g, ' ')}
                                            </td>
                                            <td className="px-4 py-3">
                                                <div className="font-medium text-slate-900 dark:text-white">
                                                    {formatDate(r.expires_on)}
                                                </div>
                                                <div className="text-2xs text-slate-500">
                                                    {r.days_remaining < 0
                                                        ? `${Math.abs(r.days_remaining)}d overdue`
                                                        : r.days_remaining === 0
                                                          ? 'Expires today'
                                                          : `In ${r.days_remaining}d`}
                                                </div>
                                            </td>
                                            <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                                                {r.amount_cents !== null
                                                    ? `${formatCurrency(r.amount_cents)}${r.billing_cycle ? `/${r.billing_cycle}` : ''}`
                                                    : '—'}
                                            </td>
                                            <td className="px-4 py-3">
                                                <Badge variant={statusBadge(r.computed_status)}>
                                                    {r.computed_status.replace('_', ' ')}
                                                </Badge>
                                            </td>
                                            <td className="px-4 py-3 text-right">
                                                <div className="flex justify-end gap-1">
                                                    <Button
                                                        size="xs"
                                                        variant="outline"
                                                        onClick={() => renewItem(r)}
                                                        title="Mark renewed or roll over"
                                                    >
                                                        <RefreshCw className="h-3 w-3 text-emerald-600" /> Renew
                                                    </Button>
                                                    <Button
                                                        size="icon"
                                                        variant="ghost"
                                                        onClick={() => {
                                                            if (confirm('Delete this reminder?')) {
                                                                router.delete(`/app/documents/expiries/${r.id}`);
                                                            }
                                                        }}
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5 text-slate-400 hover:text-red-600" />
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                )}
            </div>

            <Modal
                open={open}
                onClose={() => setOpen(false)}
                title="Add Expiry or Renewal Reminder"
                description="Schedule automated email & in-app alerts before a document, license, contract, or subscription expires."
                maxWidth="max-w-xl"
            >
                <form onSubmit={submit} className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                            <Label>Title</Label>
                            <Input
                                value={form.data.title}
                                onChange={(e) => form.setData('title', e.target.value)}
                                placeholder="e.g., Dubai Trade License 2026"
                                required
                                className="mt-1"
                            />
                        </div>
                        <div>
                            <Label>Category</Label>
                            <Select
                                value={form.data.category}
                                onChange={(e) => form.setData('category', e.target.value)}
                                className="mt-1"
                            >
                                {CATEGORIES.map(([key, label]) => (
                                    <option key={key} value={key}>
                                        {label}
                                    </option>
                                ))}
                            </Select>
                        </div>
                        <div>
                            <Label>Expiry / Renewal Date</Label>
                            <Input
                                type="date"
                                value={form.data.expires_on}
                                onChange={(e) => form.setData('expires_on', e.target.value)}
                                required
                                className="mt-1"
                            />
                        </div>
                        <div>
                            <Label>Notify Email</Label>
                            <Input
                                type="email"
                                value={form.data.recipient_email}
                                onChange={(e) => form.setData('recipient_email', e.target.value)}
                                required
                                className="mt-1"
                            />
                        </div>
                        <div>
                            <Label>Link to Document (Optional)</Label>
                            <Select
                                value={form.data.document_id}
                                onChange={(e) => form.setData('document_id', e.target.value)}
                                className="mt-1"
                            >
                                <option value="">— None —</option>
                                {documents.map((d) => (
                                    <option key={d.id} value={d.id}>
                                        {d.name}
                                    </option>
                                ))}
                            </Select>
                        </div>
                        <div>
                            <Label>Link to Client (Optional)</Label>
                            <Select
                                value={form.data.client_id}
                                onChange={(e) => form.setData('client_id', e.target.value)}
                                className="mt-1"
                            >
                                <option value="">— None —</option>
                                {clients.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.name}
                                    </option>
                                ))}
                            </Select>
                        </div>
                        <div>
                            <Label>Renewal Cost (USD, Optional)</Label>
                            <Input
                                type="number"
                                step="0.01"
                                min="0"
                                value={form.data.amount_dollars}
                                onChange={(e) => form.setData('amount_dollars', e.target.value)}
                                placeholder="e.g., 1200"
                                className="mt-1"
                            />
                        </div>
                        <div>
                            <Label>Billing Cycle</Label>
                            <Select
                                value={form.data.billing_cycle}
                                onChange={(e) => form.setData('billing_cycle', e.target.value)}
                                className="mt-1"
                            >
                                <option value="annual">Annual</option>
                                <option value="monthly">Monthly</option>
                                <option value="quarterly">Quarterly</option>
                                <option value="one_time">One-Time</option>
                            </Select>
                        </div>
                    </div>
                    <div>
                        <Label>Notes (Optional)</Label>
                        <Textarea
                            value={form.data.notes}
                            onChange={(e) => form.setData('notes', e.target.value)}
                            placeholder="Renewal authority, vendor URL, account number..."
                            className="mt-1"
                        />
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                        <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" disabled={form.processing}>
                            Schedule Reminder
                        </Button>
                    </div>
                </form>
            </Modal>
        </DocumentsLayout>
    );
}
