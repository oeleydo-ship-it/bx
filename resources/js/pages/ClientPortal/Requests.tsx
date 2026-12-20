import React, { useEffect, useState } from 'react';
import { Head, Link, router, useForm } from '@inertiajs/react';
import { Bell, Download, Eye, Plus, Search, Send, Trash2 } from 'lucide-react';
import { ClientPortalLayout } from '@/layouts/ClientPortalLayout';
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
import { cn, formatDate } from '@/lib/utils';
import {
    ActionMenu,
    MENU_ITEM_CLASS,
    PageHeader,
    SummaryStrip,
    UnderlineTabs,
    daysLeftLabel,
    rowClickHandler,
    type UnderlineTab,
} from '@/components/PageSections';
import { requestStatusLabel, requestStatusVariant } from './collectionStatus';

interface RequestRow {
    id: string;
    title: string;
    status: string;
    due_date: string | null;
    items_count: number;
    approved_items_count: number;
    client: { id: string; name: string; email: string };
    assignee?: { name: string } | null;
    portal_form?: { id: string; name: string } | null;
}

interface TemplateRow {
    id: string;
    name: string;
    default_due_days: number;
    items: { name: string; description: string | null; is_required: boolean; allow_multiple: boolean }[];
}

export default function Requests({
    requests,
    clients,
    templates,
    forms = [],
    orgMembers,
    statusCounts = { all: 0, open: 0, review: 0, overdue: 0, completed: 0, cancelled: 0 },
    filters = { status: '', search: '', template: '', client: '' },
}: {
    requests: RequestRow[];
    clients: { id: string; name: string; email: string }[];
    templates: TemplateRow[];
    forms?: { id: string; name: string; description: string | null; fields_count: number }[];
    orgMembers: { id: number; name: string }[];
    statusCounts?: Record<'all' | 'open' | 'review' | 'overdue' | 'completed' | 'cancelled', number>;
    filters?: { status: string; search: string; template: string; client?: string };
}) {
    const initialParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const initialFormId = initialParams?.get('form') ?? '';
    const [open, setOpen] = useState(Boolean(initialFormId) || initialParams?.get('new') === '1');
    const [search, setSearch] = useState(filters.search || '');

    const form = useForm({
        client_id: clients[0]?.id ?? '',
        title: '',
        description: '',
        portal_theme: '',
        portal_form_id: initialFormId,
        due_date: '',
        assigned_to: orgMembers[0]?.id ?? '',
        reminder_enabled: true,
        otp_required: false,
        send_now: true,
        items: [{ name: 'Trade License', description: 'Valid copy', is_required: true, allow_multiple: false }],
    });

    const applyTemplate = (templateId: string) => {
        const tpl = templates.find((t) => t.id === templateId);
        if (!tpl) return;
        const due = new Date();
        due.setDate(due.getDate() + tpl.default_due_days);
        form.setData({
            ...form.data,
            title: tpl.name,
            due_date: due.toISOString().split('T')[0],
            items: tpl.items.map((i) => ({
                name: i.name,
                description: i.description || '',
                is_required: i.is_required,
                allow_multiple: i.allow_multiple,
            })),
        });
    };

    useEffect(() => {
        if (filters.template && clients.length > 0) {
            applyTemplate(filters.template);
            setOpen(true);
        } else if (filters.client && clients.some((c) => c.id === filters.client)) {
            form.setData('client_id', filters.client);
            setOpen(true);
        }
    }, [filters.template, filters.client]);

    const applyListFilter = (overrides: Record<string, string>) => {
        router.get(
            '/app/client-portal/requests',
            { search, status: filters.status, ...overrides },
            { preserveState: true }
        );
    };

    const addItem = () => {
        form.setData('items', [
            ...form.data.items,
            { name: '', description: '', is_required: true, allow_multiple: false },
        ]);
    };

    const removeItem = (idx: number) => {
        form.setData(
            'items',
            form.data.items.filter((_, i) => i !== idx)
        );
    };

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.post('/app/client-portal/requests', {
            onSuccess: () => setOpen(false),
        });
    };

    type StatusTab = 'all' | 'open' | 'review' | 'overdue' | 'completed' | 'cancelled';
    const activeTab: StatusTab = (
        ['open', 'review', 'overdue', 'completed', 'cancelled'] as const
    ).includes(filters.status as never)
        ? (filters.status as StatusTab)
        : 'all';
    const hasSearch = Boolean(filters.search);
    const tabs: UnderlineTab<StatusTab>[] = [
        { key: 'all', label: 'All requests', count: statusCounts.all },
        { key: 'open', label: 'Waiting on client', count: statusCounts.open },
        { key: 'review', label: 'Needs review', count: statusCounts.review },
        { key: 'overdue', label: 'Overdue', count: statusCounts.overdue },
        { key: 'completed', label: 'Completed', count: statusCounts.completed },
        { key: 'cancelled', label: 'Cancelled', count: statusCounts.cancelled },
    ];

    return (
        <ClientPortalLayout>
            <Head title="Document Requests" />

            <div className="page-body space-y-6">
                <PageHeader
                    title="Document requests"
                    description="Ask clients for documents with a secure upload link and track each one to approval."
                    actions={
                        <Button size="lg" onClick={() => setOpen(true)} disabled={clients.length === 0}>
                            <Plus className="h-4 w-4" />
                            New request
                        </Button>
                    }
                />

                <SummaryStrip
                    stats={[
                        {
                            label: 'Waiting on client',
                            value: statusCounts.open,
                            hint: 'Sent, not yet submitted',
                            onClick: () => applyListFilter({ status: 'open' }),
                        },
                        {
                            label: 'Needs review',
                            value: statusCounts.review,
                            hint: 'Uploads to check',
                            tone: statusCounts.review > 0 ? 'text-amber-600' : undefined,
                            onClick: () => applyListFilter({ status: 'review' }),
                        },
                        {
                            label: 'Overdue',
                            value: statusCounts.overdue,
                            hint: statusCounts.overdue > 0 ? 'Past the due date' : 'Nothing overdue',
                            tone: statusCounts.overdue > 0 ? 'text-red-600' : undefined,
                            onClick: () => applyListFilter({ status: 'overdue' }),
                        },
                        {
                            label: 'Completed',
                            value: statusCounts.completed,
                            hint: 'All documents approved',
                            tone: statusCounts.completed > 0 ? 'text-emerald-600' : undefined,
                            onClick: () => applyListFilter({ status: 'completed' }),
                        },
                    ]}
                />

                <UnderlineTabs
                    tabs={tabs}
                    active={activeTab}
                    onSelect={(key) => applyListFilter({ status: key === 'all' ? '' : key })}
                />

                <div className="flex flex-col gap-3 md:flex-row md:items-center">
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            applyListFilter({});
                        }}
                        className="relative flex-1 md:max-w-md"
                    >
                        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B5966]" />
                        <Input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search by request or client"
                            aria-label="Search requests"
                            className="pl-9"
                        />
                    </form>
                    {hasSearch && (
                        <button
                            type="button"
                            onClick={() => {
                                setSearch('');
                                applyListFilter({ search: '' });
                            }}
                            className="text-[15px] font-medium text-[#26065D] hover:underline cursor-pointer dark:text-blue-300"
                        >
                            Clear search
                        </button>
                    )}
                </div>

                {requests.length === 0 ? (
                    activeTab !== 'all' || hasSearch ? (
                        <Card className="px-6 py-12 text-center">
                            <p className="text-[15px] font-semibold text-[#191823] dark:text-white">
                                No requests here
                            </p>
                            <button
                                type="button"
                                onClick={() => {
                                    setSearch('');
                                    applyListFilter({ status: '', search: '' });
                                }}
                                className="mt-2 text-[15px] font-medium text-[#26065D] hover:underline cursor-pointer dark:text-blue-300"
                            >
                                Show all requests
                            </button>
                        </Card>
                    ) : (
                        <EmptyState
                            icon={Send}
                            title="No document requests yet"
                            description={
                                clients.length === 0
                                    ? 'Add a client first, then send your first document request.'
                                    : 'Create a request from scratch or start from a template.'
                            }
                            action={
                                clients.length > 0 ? (
                                    <Button onClick={() => setOpen(true)}>
                                        <Plus className="h-4 w-4" />
                                        New request
                                    </Button>
                                ) : (
                                    <Link href="/app/client-portal/clients">
                                        <Button>Add a client</Button>
                                    </Link>
                                )
                            }
                        />
                    )
                ) : (
                    <Card className="overflow-visible">
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[860px] text-left">
                                <thead>
                                    <tr className="border-b border-[#E3E1E8] text-sm text-[#5B5966] dark:border-slate-700 dark:text-slate-400">
                                        <th className="px-6 py-3.5 font-medium">Request</th>
                                        <th className="px-4 py-3.5 font-medium">Client</th>
                                        <th className="px-4 py-3.5 font-medium">Progress</th>
                                        <th className="px-4 py-3.5 font-medium">Due date</th>
                                        <th className="px-4 py-3.5 font-medium">Status</th>
                                        <th className="px-6 py-3.5">
                                            <span className="sr-only">Actions</span>
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-[#ECEBF0] dark:divide-slate-800">
                                    {requests.map((req) => {
                                        const closed = req.status === 'completed' || req.status === 'cancelled';
                                        const due = daysLeftLabel(req.due_date, closed);
                                        const percent =
                                            req.items_count > 0
                                                ? Math.round((req.approved_items_count / req.items_count) * 100)
                                                : 0;
                                        const href = `/app/client-portal/requests/${req.id}`;

                                        return (
                                            <tr
                                                key={req.id}
                                                onClick={rowClickHandler(() => router.visit(href))}
                                                className="cursor-pointer hover:bg-[#F7F6F9] dark:hover:bg-slate-800/40"
                                            >
                                                <td className="px-6 py-4">
                                                    <div className="flex items-center gap-4">
                                                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#E3E1E8] bg-[#F7F6F9] text-[#26065D] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                                            <Send className="h-5 w-5" />
                                                        </div>
                                                        <div className="min-w-0">
                                                            <Link
                                                                href={href}
                                                                className="text-[15px] font-semibold text-[#191823] hover:text-[#26065D] hover:underline dark:text-white"
                                                            >
                                                                {req.title}
                                                            </Link>
                                                            <div className="text-sm text-[#5B5966] dark:text-slate-400">
                                                                {req.items_count}{' '}
                                                                {req.items_count === 1 ? 'document' : 'documents'}
                                                                {req.portal_form ? ` · ${req.portal_form.name}` : ''}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-4">
                                                    <div className="text-[15px] text-[#191823] dark:text-slate-100">
                                                        {req.client.name}
                                                    </div>
                                                    <div className="text-sm text-[#5B5966] dark:text-slate-400">
                                                        {req.client.email}
                                                    </div>
                                                </td>
                                                <td className="px-4 py-4">
                                                    <div className="w-36">
                                                        <div className="text-sm text-[#353342] dark:text-slate-300">
                                                            {req.approved_items_count} of {req.items_count} approved
                                                        </div>
                                                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#ECEBF0] dark:bg-slate-800">
                                                            <div
                                                                className="h-full rounded-full bg-emerald-600"
                                                                style={{ width: `${percent}%` }}
                                                            />
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-4">
                                                    <div className="text-[15px] text-[#191823] dark:text-white">
                                                        {req.due_date ? formatDate(req.due_date) : 'No due date'}
                                                    </div>
                                                    {due && <div className={cn('text-sm font-medium', due.tone)}>{due.label}</div>}
                                                </td>
                                                <td className="px-4 py-4">
                                                    <Badge variant={requestStatusVariant(req.status)} className="text-xs">
                                                        {requestStatusLabel(req.status)}
                                                    </Badge>
                                                </td>
                                                <td className="px-6 py-4">
                                                    <div className="flex items-center justify-end">
                                                        <ActionMenu label={`More actions for ${req.title}`}>
                                                            {(close) => (
                                                                <>
                                                                    <Link href={href} role="menuitem" className={MENU_ITEM_CLASS}>
                                                                        <Eye className="h-4 w-4 text-[#5B5966]" />
                                                                        Open request
                                                                    </Link>
                                                                    {!closed && (
                                                                        <button
                                                                            type="button"
                                                                            role="menuitem"
                                                                            className={MENU_ITEM_CLASS}
                                                                            onClick={() => {
                                                                                close();
                                                                                router.post(
                                                                                    `/app/client-portal/requests/${req.id}/remind`,
                                                                                    {},
                                                                                    { preserveScroll: true }
                                                                                );
                                                                            }}
                                                                        >
                                                                            <Bell className="h-4 w-4 text-[#5B5966]" />
                                                                            Send reminder now
                                                                        </button>
                                                                    )}
                                                                    <a
                                                                        href={`/app/client-portal/requests/${req.id}/download-zip`}
                                                                        role="menuitem"
                                                                        className={MENU_ITEM_CLASS}
                                                                        onClick={close}
                                                                    >
                                                                        <Download className="h-4 w-4 text-[#5B5966]" />
                                                                        Download all as ZIP
                                                                    </a>
                                                                </>
                                                            )}
                                                        </ActionMenu>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                )}
            </div>

            <Modal
                open={open}
                onClose={() => setOpen(false)}
                title="Create Document Request"
                description="Specify required documents or load a reusable template."
                maxWidth="max-w-2xl"
            >
                <form onSubmit={submit} className="max-h-[75vh] space-y-4 overflow-y-auto pr-1">
                    {templates.length > 0 && (
                        <div>
                            <Label htmlFor="tpl-select">Load from Template (Optional)</Label>
                            <Select
                                id="tpl-select"
                                defaultValue=""
                                onChange={(e) => applyTemplate(e.target.value)}
                                className="mt-1"
                            >
                                <option value="">Choose a template...</option>
                                {templates.map((t) => (
                                    <option key={t.id} value={t.id}>
                                        {t.name} ({t.items.length} documents)
                                    </option>
                                ))}
                            </Select>
                        </div>
                    )}

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                            <Label htmlFor="req-client">Client</Label>
                            <Select
                                id="req-client"
                                value={form.data.client_id}
                                onChange={(e) => form.setData('client_id', e.target.value)}
                                required
                                className="mt-1"
                            >
                                {clients.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.name} ({c.email})
                                    </option>
                                ))}
                            </Select>
                        </div>
                        <div>
                            <Label htmlFor="req-due">Due Date</Label>
                            <Input
                                id="req-due"
                                type="date"
                                value={form.data.due_date}
                                onChange={(e) => form.setData('due_date', e.target.value)}
                                className="mt-1"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                            <Label htmlFor="req-title">Request Title</Label>
                            <Input
                                id="req-title"
                                value={form.data.title}
                                onChange={(e) => form.setData('title', e.target.value)}
                                placeholder="e.g., Q4 VAT & Accounting Documents"
                                required
                                className="mt-1"
                            />
                        </div>
                        <div>
                            <Label htmlFor="req-theme">Portal Design Style</Label>
                            <Select
                                id="req-theme"
                                value={form.data.portal_theme}
                                onChange={(e) => form.setData('portal_theme', e.target.value)}
                                className="mt-1"
                            >
                                <option value="">Workspace Default</option>
                                <option value="step_by_step">Guided Step-by-Step (1 per page)</option>
                                <option value="split_sidebar">Split-Screen Workspace</option>
                                <option value="card_grid">Executive Card Grid</option>
                                <option value="classic_checklist">Classic Checklist</option>
                            </Select>
                        </div>
                    </div>

                    <div>
                        <Label htmlFor="req-form">Connected Collection Form (Optional)</Label>
                        <Select
                            id="req-form"
                            value={form.data.portal_form_id}
                            onChange={(e) => form.setData('portal_form_id', e.target.value)}
                            className="mt-1"
                        >
                            <option value="">No custom form (document checklist only)</option>
                            {forms.map((f) => (
                                <option key={f.id} value={f.id}>
                                    {f.name} ({f.fields_count} fields)
                                </option>
                            ))}
                        </Select>
                    </div>

                    <div>
                        <Label htmlFor="req-desc">Instructions for Client</Label>
                        <Textarea
                            id="req-desc"
                            value={form.data.description}
                            onChange={(e) => form.setData('description', e.target.value)}
                            placeholder="Please upload clear PDF or image copies..."
                            className="mt-1"
                        />
                    </div>

                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <Label>Required Documents ({form.data.items.length})</Label>
                            <Button type="button" size="xs" variant="outline" onClick={addItem}>
                                <Plus className="h-3.5 w-3.5" /> Add Document
                            </Button>
                        </div>

                        {form.data.items.map((item, idx) => (
                            <div
                                key={idx}
                                className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950"
                            >
                                <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
                                    <Input
                                        value={item.name}
                                        onChange={(e) => {
                                            const copy = [...form.data.items];
                                            copy[idx].name = e.target.value;
                                            form.setData('items', copy);
                                        }}
                                        placeholder="Document name (e.g., Emirates ID)"
                                        required
                                    />
                                    <Input
                                        value={item.description}
                                        onChange={(e) => {
                                            const copy = [...form.data.items];
                                            copy[idx].description = e.target.value;
                                            form.setData('items', copy);
                                        }}
                                        placeholder="Instructions (optional)"
                                    />
                                </div>
                                {form.data.items.length > 1 && (
                                    <Button
                                        type="button"
                                        size="icon"
                                        variant="ghost"
                                        onClick={() => removeItem(idx)}
                                    >
                                        <Trash2 className="h-4 w-4 text-slate-400 hover:text-red-600" />
                                    </Button>
                                )}
                            </div>
                        ))}
                    </div>

                    <div className="flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-400">
                        <label className="flex items-center gap-2">
                            <input
                                type="checkbox"
                                checked={form.data.reminder_enabled}
                                onChange={(e) => form.setData('reminder_enabled', e.target.checked)}
                            />
                            Enable automated reminders
                        </label>
                        <label className="flex items-center gap-2">
                            <input
                                type="checkbox"
                                checked={form.data.otp_required}
                                onChange={(e) => form.setData('otp_required', e.target.checked)}
                            />
                            Require email OTP verification
                        </label>
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                        <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" variant="purple" disabled={form.processing}>
                            Create & Generate Portal Link
                        </Button>
                    </div>
                </form>
            </Modal>
        </ClientPortalLayout>
    );
}
