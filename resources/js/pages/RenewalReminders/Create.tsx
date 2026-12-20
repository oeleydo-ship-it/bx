import React from 'react';
import { Head, Link, useForm, usePage } from '@inertiajs/react';
import {
    ArrowLeft,
    CalendarClock,
    CheckCircle2,
    Cloud,
    FileText,
    Upload,
} from 'lucide-react';
import { AppShellLayout } from '@/layouts/AppShellLayout';
import {
    Button,
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
    Input,
    Label,
    Select,
    Textarea,
} from '@/components/ui/primitives';
import { cn, formatBytes } from '@/lib/utils';
import type { PageProps } from '@/types';
import {
    startedOnLabel,
    ALERT_DAY_OPTIONS,
    CURRENCIES,
    DOCUMENT_CATEGORIES,
    PRIORITY_OPTIONS,
    SAAS_CATEGORIES,
    WORKFLOW_STATUS_OPTIONS,
    type OrgMemberOption,
    type ReminderPriority,
    type WorkflowStatus,
} from './constants';

export default function RenewalRemindersCreate({
    initialType,
    documents,
    clients,
    members,
}: {
    initialType: 'document' | 'saas_subscription';
    documents: { id: string; name: string; extension: string; size_bytes: number }[];
    clients: { id: string; name: string }[];
    members: OrgMemberOption[];
}) {
    const { auth } = usePage<PageProps>().props;

    const form = useForm({
        title: '',
        reminder_type: initialType,
        category: initialType === 'saas_subscription' ? 'subscription_renewal' : 'license_renewal',
        status: 'active' as WorkflowStatus,
        priority: 'medium' as ReminderPriority,
        assigned_to: auth.user?.id ? String(auth.user.id) : '',
        vendor_name: '',
        vendor_url: '',
        expires_on: '',
        started_on: '',
        recipient_email: auth.user?.email || '',
        document_id: '',
        file: null as File | null,
        client_id: '',
        notify_days_before: [30, 14, 7, 1, 0] as number[],
        amount_dollars: '',
        currency: 'USD',
        billing_cycle: (initialType === 'saas_subscription' ? 'monthly' : 'annual') as
            | 'monthly'
            | 'quarterly'
            | 'annual'
            | 'one_time',
        auto_renew: initialType === 'saas_subscription',
        seats_count: '',
        cost_per_seat_dollars: '',
        department: '',
        reference_number: '',
        notice_period_days: '',
        notes: '',
    });

    const switchFormType = (nextType: 'document' | 'saas_subscription') => {
        const defaultCat = nextType === 'saas_subscription' ? 'subscription_renewal' : 'license_renewal';
        form.setData((prev) => ({
            ...prev,
            reminder_type: nextType,
            category: defaultCat,
            billing_cycle: nextType === 'saas_subscription' ? 'monthly' : 'annual',
            auto_renew: nextType === 'saas_subscription',
        }));
    };

    const handleSeatsOrPerSeatChange = (seatsVal: string, perSeatVal: string) => {
        const seats = parseInt(seatsVal, 10);
        const perSeat = parseFloat(perSeatVal);
        if (!Number.isNaN(seats) && seats > 0 && !Number.isNaN(perSeat) && perSeat >= 0) {
            form.setData((prev) => ({
                ...prev,
                seats_count: seatsVal,
                cost_per_seat_dollars: perSeatVal,
                amount_dollars: (seats * perSeat).toFixed(2),
            }));
        } else {
            form.setData((prev) => ({
                ...prev,
                seats_count: seatsVal,
                cost_per_seat_dollars: perSeatVal,
            }));
        }
    };

    const toggleAlertDay = (day: number) => {
        const current = form.data.notify_days_before;
        const next = current.includes(day) ? current.filter((d) => d !== day) : [...current, day];
        form.setData('notify_days_before', next.length > 0 ? next : [day]);
    };

    const submitForm = (e: React.FormEvent) => {
        e.preventDefault();
        form.post('/app/renewals', {
            forceFormData: Boolean(form.data.file),
        });
    };

    const availableCategories =
        form.data.reminder_type === 'saas_subscription' ? SAAS_CATEGORIES : DOCUMENT_CATEGORIES;

    return (
        <AppShellLayout activeAppKey="renewal-reminders">
            <Head title="New Renewal or Expiry Reminder" />

            <div className="page-body space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <Link
                            href="/app/renewals"
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                        >
                            <ArrowLeft className="h-3.5 w-3.5" />
                            Back to Renewal &amp; Expiry Reminders
                        </Link>
                        <div className="mt-2 flex items-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-600/15 dark:bg-blue-950/60 dark:text-blue-400">
                                <CalendarClock className="h-5 w-5" />
                            </div>
                            <div>
                                <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                                    Schedule Renewal or Expiry Reminder
                                </h1>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Create a dedicated renewal record with attached document files, status tracking, notes, and automated alerts.
                                </p>
                            </div>
                        </div>
                    </div>
                </div>

                <form onSubmit={submitForm} className="space-y-6">
                    {/* Type Switcher */}
                    <Card className="p-4">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <button
                                type="button"
                                onClick={() => switchFormType('document')}
                                className={cn(
                                    'flex items-center gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer',
                                    form.data.reminder_type === 'document'
                                        ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600/20 dark:border-blue-500 dark:bg-blue-950/40'
                                        : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                                )}
                            >
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
                                    <FileText className="h-4 w-4" />
                                </div>
                                <div>
                                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                                        Document / License Expiry
                                    </div>
                                    <div className="text-xs text-slate-500 dark:text-slate-400">
                                        Trade licenses, contracts, visas, insurance policies &amp; certificates
                                    </div>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={() => switchFormType('saas_subscription')}
                                className={cn(
                                    'flex items-center gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer',
                                    form.data.reminder_type === 'saas_subscription'
                                        ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600/20 dark:border-blue-500 dark:bg-blue-950/40'
                                        : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                                )}
                            >
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
                                    <Cloud className="h-4 w-4" />
                                </div>
                                <div>
                                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                                        SaaS Subscription Renewal
                                    </div>
                                    <div className="text-xs text-slate-500 dark:text-slate-400">
                                        Software tools, cloud hosting, seat licenses &amp; domains
                                    </div>
                                </div>
                            </button>
                        </div>
                    </Card>

                    {/* Core Information & Status */}
                    <Card>
                        <CardHeader>
                            <CardTitle>Core Details &amp; Status</CardTitle>
                            <CardDescription>
                                Identify the license, document, or subscription and assign ownership and workflow state.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                            <div className="sm:col-span-2">
                                <Label>
                                    {form.data.reminder_type === 'saas_subscription'
                                        ? 'Subscription / Tool Name'
                                        : 'Document / License Title'}
                                </Label>
                                <Input
                                    value={form.data.title}
                                    onChange={(e) => form.setData('title', e.target.value)}
                                    placeholder={
                                        form.data.reminder_type === 'saas_subscription'
                                            ? 'e.g., AWS Production, Slack Business+, Figma'
                                            : 'e.g., Dubai Trade License 2026'
                                    }
                                    required
                                    className="mt-1"
                                />
                                {form.errors.title && (
                                    <p className="mt-1 text-xs text-red-600">{form.errors.title}</p>
                                )}
                            </div>

                            <div>
                                <Label>Category</Label>
                                <Select
                                    value={form.data.category}
                                    onChange={(e) => form.setData('category', e.target.value)}
                                    className="mt-1"
                                >
                                    {availableCategories.map(([key, label]) => (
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
                                {form.errors.expires_on && (
                                    <p className="mt-1 text-xs text-red-600">{form.errors.expires_on}</p>
                                )}
                            </div>

                            <div>
                                <Label htmlFor="renewal-started-on">
                                    {startedOnLabel(form.data.reminder_type)}{' '}
                                    <span className="font-normal text-slate-500">(optional)</span>
                                </Label>
                                <Input
                                    id="renewal-started-on"
                                    type="date"
                                    value={form.data.started_on}
                                    max={form.data.expires_on || undefined}
                                    onChange={(e) => form.setData('started_on', e.target.value)}
                                    className="mt-1"
                                />
                                {form.errors.started_on && (
                                    <p className="mt-1 text-xs text-red-600">{form.errors.started_on}</p>
                                )}
                            </div>

                            <div>
                                <Label>Initial Workflow Status</Label>
                                <Select
                                    value={form.data.status}
                                    onChange={(e) => form.setData('status', e.target.value as WorkflowStatus)}
                                    className="mt-1"
                                >
                                    {WORKFLOW_STATUS_OPTIONS.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                            {opt.label}
                                        </option>
                                    ))}
                                </Select>
                            </div>

                            <div>
                                <Label>Priority</Label>
                                <Select
                                    value={form.data.priority}
                                    onChange={(e) => form.setData('priority', e.target.value as ReminderPriority)}
                                    className="mt-1"
                                >
                                    {PRIORITY_OPTIONS.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                            {opt.label}
                                        </option>
                                    ))}
                                </Select>
                            </div>

                            <div>
                                <Label>
                                    {form.data.reminder_type === 'saas_subscription'
                                        ? 'Vendor / Provider'
                                        : 'Issuing Authority / Counterparty'}
                                </Label>
                                <Input
                                    value={form.data.vendor_name}
                                    onChange={(e) => form.setData('vendor_name', e.target.value)}
                                    placeholder={
                                        form.data.reminder_type === 'saas_subscription'
                                            ? 'e.g., AWS, Salesforce'
                                            : 'e.g., Dubai DED, AXA Insurance'
                                    }
                                    className="mt-1"
                                />
                            </div>

                            <div>
                                <Label>License / Contract / Reference #</Label>
                                <Input
                                    value={form.data.reference_number}
                                    onChange={(e) => form.setData('reference_number', e.target.value)}
                                    placeholder="e.g., CN-1094821, POL-8842"
                                    className="mt-1"
                                />
                            </div>

                            <div>
                                <Label>Notice Window (Days Before Expiry)</Label>
                                <Input
                                    type="number"
                                    min="0"
                                    max="365"
                                    value={form.data.notice_period_days}
                                    onChange={(e) => form.setData('notice_period_days', e.target.value)}
                                    placeholder="e.g., 30"
                                    className="mt-1"
                                />
                            </div>

                            <div>
                                <Label>Assigned Owner</Label>
                                <Select
                                    value={form.data.assigned_to}
                                    onChange={(e) => form.setData('assigned_to', e.target.value)}
                                    className="mt-1"
                                >
                                    <option value="">— Unassigned —</option>
                                    {members.map((m) => (
                                        <option key={m.id} value={m.id}>
                                            {m.name} ({m.email})
                                        </option>
                                    ))}
                                </Select>
                            </div>

                            <div>
                                <Label>Department / Team</Label>
                                <Input
                                    value={form.data.department}
                                    onChange={(e) => form.setData('department', e.target.value)}
                                    placeholder="e.g., Legal, Operations, IT"
                                    className="mt-1"
                                />
                            </div>

                            <div>
                                <Label>Linked Client (Optional)</Label>
                                <Select
                                    value={form.data.client_id}
                                    onChange={(e) => form.setData('client_id', e.target.value)}
                                    className="mt-1"
                                >
                                    <option value="">— Internal / No Client —</option>
                                    {clients.map((c) => (
                                        <option key={c.id} value={c.id}>
                                            {c.name}
                                        </option>
                                    ))}
                                </Select>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Renewal File / Document Attachment */}
                    <Card>
                        <CardHeader>
                            <CardTitle>Renewal File / Document</CardTitle>
                            <CardDescription>
                                Upload a document file directly or link an existing workspace document. You can attach additional quotes, receipts, and certificates on the single view.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                                <Label>Upload New File (Optional)</Label>
                                <label className="mt-1 flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50/60 px-3.5 py-2.5 text-xs text-slate-600 hover:border-blue-500 hover:bg-blue-50/40 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-300">
                                    <Upload className="h-4 w-4 shrink-0 text-blue-600" />
                                    <span className="truncate">
                                        {form.data.file
                                            ? `${form.data.file.name} (${formatBytes(form.data.file.size)})`
                                            : 'Choose PDF, image, Word, Excel, or text file...'}
                                    </span>
                                    <input
                                        type="file"
                                        className="hidden"
                                        onChange={(e) =>
                                            form.setData('file', e.target.files?.[0] ?? null)
                                        }
                                    />
                                </label>
                                {form.errors.file && (
                                    <p className="mt-1 text-xs text-red-600">{form.errors.file}</p>
                                )}
                            </div>

                            <div>
                                <Label>Or Link Existing Workspace Document</Label>
                                <Select
                                    value={form.data.document_id}
                                    onChange={(e) => form.setData('document_id', e.target.value)}
                                    disabled={Boolean(form.data.file)}
                                    className="mt-1"
                                >
                                    <option value="">— None —</option>
                                    {documents.map((d) => (
                                        <option key={d.id} value={d.id}>
                                            {d.name} ({formatBytes(d.size_bytes)})
                                        </option>
                                    ))}
                                </Select>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Cost & Billing */}
                    <Card>
                        <CardHeader>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <CardTitle>Renewal Cost &amp; Billing</CardTitle>
                                    <CardDescription>
                                        Track recurring or one-time renewal spend across currencies.
                                    </CardDescription>
                                </div>
                                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={form.data.auto_renew}
                                        onChange={(e) => form.setData('auto_renew', e.target.checked)}
                                        className="rounded border-slate-300 text-blue-600"
                                    />
                                    Auto-renews automatically
                                </label>
                            </div>
                        </CardHeader>
                        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                            <div>
                                <Label>Total Renewal Cost</Label>
                                <Input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={form.data.amount_dollars}
                                    onChange={(e) => form.setData('amount_dollars', e.target.value)}
                                    placeholder="e.g., 1200.00"
                                    className="mt-1"
                                />
                            </div>

                            <div>
                                <Label>Currency</Label>
                                <Select
                                    value={form.data.currency}
                                    onChange={(e) => form.setData('currency', e.target.value)}
                                    className="mt-1"
                                >
                                    {CURRENCIES.map((cur) => (
                                        <option key={cur} value={cur}>
                                            {cur}
                                        </option>
                                    ))}
                                </Select>
                            </div>

                            <div>
                                <Label>Billing Cycle</Label>
                                <Select
                                    value={form.data.billing_cycle}
                                    onChange={(e) =>
                                        form.setData(
                                            'billing_cycle',
                                            e.target.value as 'monthly' | 'quarterly' | 'annual' | 'one_time'
                                        )
                                    }
                                    className="mt-1"
                                >
                                    <option value="monthly">Monthly</option>
                                    <option value="quarterly">Quarterly</option>
                                    <option value="annual">Annual</option>
                                    <option value="one_time">One-Time</option>
                                </Select>
                            </div>

                            <div>
                                <Label>Vendor / Renewal Portal URL (Optional)</Label>
                                <Input
                                    type="url"
                                    value={form.data.vendor_url}
                                    onChange={(e) => form.setData('vendor_url', e.target.value)}
                                    placeholder="https://portal.vendor.com"
                                    className="mt-1"
                                />
                                {form.errors.vendor_url && (
                                    <p className="mt-1 text-xs text-red-600">{form.errors.vendor_url}</p>
                                )}
                            </div>

                            {form.data.reminder_type === 'saas_subscription' && (
                                <>
                                    <div>
                                        <Label>Seats / Licenses</Label>
                                        <Input
                                            type="number"
                                            min="1"
                                            value={form.data.seats_count}
                                            onChange={(e) =>
                                                handleSeatsOrPerSeatChange(
                                                    e.target.value,
                                                    form.data.cost_per_seat_dollars
                                                )
                                            }
                                            placeholder="e.g., 15"
                                            className="mt-1"
                                        />
                                    </div>
                                    <div>
                                        <Label>Cost per Seat</Label>
                                        <Input
                                            type="number"
                                            step="0.01"
                                            min="0"
                                            value={form.data.cost_per_seat_dollars}
                                            onChange={(e) =>
                                                handleSeatsOrPerSeatChange(
                                                    form.data.seats_count,
                                                    e.target.value
                                                )
                                            }
                                            placeholder="e.g., 12.00"
                                            className="mt-1"
                                        />
                                    </div>
                                </>
                            )}
                        </CardContent>
                    </Card>

                    {/* Alerts & Notes */}
                    <Card>
                        <CardHeader>
                            <CardTitle>Automated Alerts &amp; Renewal Notes</CardTitle>
                        </CardHeader>
                        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div className="space-y-3">
                                <div>
                                    <Label>Notification Recipient Email</Label>
                                    <Input
                                        type="email"
                                        value={form.data.recipient_email}
                                        onChange={(e) => form.setData('recipient_email', e.target.value)}
                                        required
                                        className="mt-1"
                                    />
                                    {form.errors.recipient_email && (
                                        <p className="mt-1 text-xs text-red-600">{form.errors.recipient_email}</p>
                                    )}
                                </div>

                                <div>
                                    <Label>Automated Advance Alert Days</Label>
                                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                                        {ALERT_DAY_OPTIONS.map((opt) => {
                                            const selected = form.data.notify_days_before.includes(opt.value);
                                            return (
                                                <button
                                                    key={opt.value}
                                                    type="button"
                                                    onClick={() => toggleAlertDay(opt.value)}
                                                    className={cn(
                                                        'rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                                                        selected
                                                            ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                                                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                                                    )}
                                                >
                                                    {opt.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>

                            <div>
                                <Label>Summary Notes &amp; Renewal Instructions</Label>
                                <Textarea
                                    value={form.data.notes}
                                    onChange={(e) => form.setData('notes', e.target.value)}
                                    placeholder="Renewal steps, required documents, cancellation terms, account manager contact..."
                                    rows={5}
                                    className="mt-1"
                                />
                            </div>
                        </CardContent>
                    </Card>

                    <div className="flex items-center justify-end gap-3">
                        <Link href="/app/renewals">
                            <Button type="button" variant="outline">
                                Cancel
                            </Button>
                        </Link>
                        <Button type="submit" disabled={form.processing}>
                            <CheckCircle2 className="h-4 w-4" />
                            {form.processing ? 'Saving...' : 'Create & Open Renewal View'}
                        </Button>
                    </div>
                </form>
            </div>
        </AppShellLayout>
    );
}
