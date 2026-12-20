import React, { useMemo, useState } from 'react';
import { Head, Link, router } from '@inertiajs/react';
import { CheckCircle2, ChevronDown, ChevronRight, Download, Eye, FileText, Inbox, Search, Send, Users } from 'lucide-react';
import { ClientPortalLayout } from '@/layouts/ClientPortalLayout';
import { ActionMenu, MENU_ITEM_CLASS, PageHeader, SummaryStrip, UnderlineTabs, daysLeftLabel } from '@/components/PageSections';
import { Badge, Button, Card, EmptyState, Input } from '@/components/ui/primitives';
import { cn, formatBytes, formatDate, formatDateTime } from '@/lib/utils';
import {
    requestStatusLabel,
    requestStatusVariant,
    submissionStatusLabel,
    submissionStatusVariant,
} from './collectionStatus';

/** Shared columns so request rows and their file rows line up: name, dates, progress, status, actions. */
const ROW_GRID = 'md:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,0.8fr)_minmax(200px,auto)]';

interface SubmissionRow {
    id: string;
    status: string;
    submitted_at: string;
    document: {
        id: string;
        name: string;
        extension?: string;
        size_bytes: number;
        mime_type?: string;
    };
    item: {
        id?: string;
        name: string;
        request: {
            id: string;
            title: string;
            status?: string;
            created_at?: string;
            due_date?: string | null;
            client: {
                id: string;
                name: string;
                email?: string;
            };
        };
    };
}

interface RequestFolderGroup {
    requestId: string;
    requestTitle: string;
    requestStatus?: string;
    createdAt?: string;
    dueDate: string | null;
    clientId: string;
    clientName: string;
    clientEmail?: string;
    submissions: SubmissionRow[];
    approvedCount: number;
    pendingCount: number;
    actionRequiredCount: number;
    totalBytes: number;
    latestAt: string;
}

interface ClientFolderGroup {
    clientId: string;
    clientName: string;
    clientEmail?: string;
    requests: RequestFolderGroup[];
    totalFiles: number;
    approvedCount: number;
    pendingCount: number;
    actionRequiredCount: number;
    totalBytes: number;
}

export default function Reviews({
    filter,
    submissions,
}: {
    filter: string;
    submissions: SubmissionRow[];
}) {
    const [groupBy, setGroupBy] = useState<'client' | 'request'>('client');
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [collapsedKeys, setCollapsedKeys] = useState<Record<string, boolean>>({});

    const filteredSubmissions = useMemo(() => {
        const q = search.trim().toLowerCase();
        return submissions.filter((sub) => {
            if (statusFilter === 'approved' && sub.status !== 'approved') {
                return false;
            }
            if (statusFilter === 'pending' && !['uploaded', 'under_review'].includes(sub.status)) {
                return false;
            }
            if (
                statusFilter === 'action_required' &&
                !['rejected', 'resubmission_required'].includes(sub.status)
            ) {
                return false;
            }
            if (!q) {
                return true;
            }
            const haystack = [
                sub.document.name,
                sub.item.name,
                sub.item.request.title,
                sub.item.request.client.name,
            ]
                .join(' ')
                .toLowerCase();
            return haystack.includes(q);
        });
    }, [submissions, search, statusFilter]);

    const { clientFolders, requestFolders } = useMemo(() => {
        const reqMap = new Map<string, RequestFolderGroup>();

        for (const sub of filteredSubmissions) {
            const req = sub.item.request;
            const client = req.client;
            let reqGroup = reqMap.get(req.id);
            if (!reqGroup) {
                reqGroup = {
                    requestId: req.id,
                    requestTitle: req.title,
                    requestStatus: req.status,
                    createdAt: req.created_at,
                    dueDate: req.due_date ?? null,
                    clientId: client.id,
                    clientName: client.name,
                    clientEmail: client.email,
                    submissions: [],
                    approvedCount: 0,
                    pendingCount: 0,
                    actionRequiredCount: 0,
                    totalBytes: 0,
                    latestAt: sub.submitted_at,
                };
                reqMap.set(req.id, reqGroup);
            }

            reqGroup.submissions.push(sub);
            reqGroup.totalBytes += sub.document.size_bytes || 0;
            if (sub.status === 'approved') {
                reqGroup.approvedCount += 1;
            } else if (['uploaded', 'under_review'].includes(sub.status)) {
                reqGroup.pendingCount += 1;
            } else {
                reqGroup.actionRequiredCount += 1;
            }
            if (sub.submitted_at > reqGroup.latestAt) {
                reqGroup.latestAt = sub.submitted_at;
            }
        }

        const reqList = Array.from(reqMap.values()).sort((a, b) =>
            b.latestAt.localeCompare(a.latestAt)
        );

        const clientMap = new Map<string, ClientFolderGroup>();
        for (const reqGroup of reqList) {
            let clientGroup = clientMap.get(reqGroup.clientId);
            if (!clientGroup) {
                clientGroup = {
                    clientId: reqGroup.clientId,
                    clientName: reqGroup.clientName,
                    clientEmail: reqGroup.clientEmail,
                    requests: [],
                    totalFiles: 0,
                    approvedCount: 0,
                    pendingCount: 0,
                    actionRequiredCount: 0,
                    totalBytes: 0,
                };
                clientMap.set(reqGroup.clientId, clientGroup);
            }
            clientGroup.requests.push(reqGroup);
            clientGroup.totalFiles += reqGroup.submissions.length;
            clientGroup.approvedCount += reqGroup.approvedCount;
            clientGroup.pendingCount += reqGroup.pendingCount;
            clientGroup.actionRequiredCount += reqGroup.actionRequiredCount;
            clientGroup.totalBytes += reqGroup.totalBytes;
        }

        const clientList = Array.from(clientMap.values()).sort((a, b) =>
            a.clientName.localeCompare(b.clientName)
        );

        return { clientFolders: clientList, requestFolders: reqList };
    }, [filteredSubmissions]);

    const toggleFolder = (key: string) => {
        setCollapsedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
    };

    const setAllCollapsed = (collapsed: boolean) => {
        if (!collapsed) {
            setCollapsedKeys({});
            return;
        }
        const next: Record<string, boolean> = {};
        clientFolders.forEach((c) => {
            next[`client:${c.clientId}`] = true;
            c.requests.forEach((r) => {
                next[`req:${r.requestId}`] = true;
            });
        });
        setCollapsedKeys(next);
    };

    const statusCounts = useMemo(
        () => ({
            all: submissions.length,
            pending: submissions.filter((s) => ['uploaded', 'under_review'].includes(s.status)).length,
            approved: submissions.filter((s) => s.status === 'approved').length,
            action_required: submissions.filter((s) => ['rejected', 'resubmission_required'].includes(s.status)).length,
        }),
        [submissions]
    );
    const isPendingQueue = filter === 'pending';
    const clientCount = new Set(submissions.map((s) => s.item.request.client.id)).size;
    const requestCount = new Set(submissions.map((s) => s.item.request.id)).size;

    const renderFileRow = (sub: SubmissionRow) => (
        <li
            key={sub.id}
            className={cn(
                'grid grid-cols-1 items-center gap-x-6 gap-y-2 py-3 pr-6 pl-6 hover:bg-[#F7F6F9] dark:hover:bg-slate-800/40',
                ROW_GRID
            )}
        >
            <div className="flex min-w-0 items-center gap-3 md:pl-[52px]">
                <FileText className="h-5 w-5 shrink-0 text-[#5B5966] dark:text-slate-400" />
                <div className="min-w-0">
                    <a
                        href={`/app/documents/items/${sub.document.id}/view`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={sub.document.name}
                        className="block truncate text-[15px] font-medium text-[#191823] hover:text-[#26065D] hover:underline dark:text-white"
                    >
                        {sub.document.name}
                    </a>
                    <div className="truncate text-sm text-[#5B5966] dark:text-slate-400">
                        {sub.item.name} · {formatBytes(sub.document.size_bytes)}
                    </div>
                </div>
            </div>
            <div className="text-sm text-[#353342] dark:text-slate-300">
                <span className="text-[#5B5966] md:hidden">Uploaded </span>
                {formatDateTime(sub.submitted_at)}
            </div>
            <div className="hidden md:block" />
            <div>
                <Badge variant={submissionStatusVariant(sub.status)}>{submissionStatusLabel(sub.status)}</Badge>
            </div>
            <div className="flex items-center gap-2 md:justify-end">
                {sub.status !== 'approved' && (
                    <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                            router.post(
                                `/app/client-portal/submissions/${sub.id}/review`,
                                { decision: 'approved' },
                                { preserveScroll: true }
                            )
                        }
                    >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve
                    </Button>
                )}
                <ActionMenu label={`More actions for ${sub.document.name}`}>
                    {(close) => (
                        <>
                            <a
                                href={`/app/documents/items/${sub.document.id}/view`}
                                target="_blank"
                                rel="noopener noreferrer"
                                role="menuitem"
                                className={MENU_ITEM_CLASS}
                                onClick={close}
                            >
                                <Eye className="h-4 w-4 text-[#5B5966]" />
                                Open file
                            </a>
                            <a
                                href={`/app/documents/items/${sub.document.id}/download`}
                                role="menuitem"
                                className={MENU_ITEM_CLASS}
                                onClick={close}
                            >
                                <Download className="h-4 w-4 text-[#5B5966]" />
                                Download
                            </a>
                            <Link
                                href={`/app/client-portal/requests/${sub.item.request.id}`}
                                role="menuitem"
                                className={MENU_ITEM_CLASS}
                            >
                                <Send className="h-4 w-4 text-[#5B5966]" />
                                Open request to reject or ask again
                            </Link>
                        </>
                    )}
                </ActionMenu>
            </div>
        </li>
    );

    const groupSummary = (approved: number, pending: number, actionRequired: number) => (
        <span className="flex flex-wrap items-center gap-1.5">
            {pending > 0 && <Badge variant="amber">{pending} to review</Badge>}
            {actionRequired > 0 && <Badge variant="red">{actionRequired} sent back</Badge>}
            {approved > 0 && <Badge variant="green">{approved} approved</Badge>}
        </span>
    );

    const requestColumnHeader = (
        <div
            className={cn(
                'hidden border-t border-[#E3E1E8] first:border-t-0 bg-[#F7F6F9] py-2.5 pr-6 pl-6 text-xs font-semibold tracking-wide text-[#5B5966] uppercase md:grid dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-400',
                ROW_GRID
            )}
        >
            <span className="pl-[52px]">Request</span>
            <span>Created</span>
            <span>Review progress</span>
            <span>Status</span>
            <span className="sr-only">Actions</span>
        </div>
    );

    const renderRequestFolder = (reqGroup: RequestFolderGroup, nested: boolean) => {
        const key = `req:${reqGroup.requestId}`;
        const isCollapsed = !!collapsedKeys[key];
        const fileCount = reqGroup.submissions.length;
        const requestHref = `/app/client-portal/requests/${reqGroup.requestId}`;
        const isClosed = reqGroup.requestStatus === 'completed' || reqGroup.requestStatus === 'cancelled';
        const due = daysLeftLabel(reqGroup.dueDate, isClosed);
        const share = (count: number) => `${fileCount > 0 ? (count / fileCount) * 100 : 0}%`;

        return (
            <div key={reqGroup.requestId} className="border-t border-[#ECEBF0] dark:border-slate-800">
                <div
                    className={cn(
                        'grid grid-cols-1 items-center gap-x-6 gap-y-3 py-4 pr-6 pl-6',
                        ROW_GRID,
                        !isCollapsed && 'bg-[#FBFAFC] dark:bg-slate-900/60'
                    )}
                >
                    <div className="flex min-w-0 items-center gap-3">
                        <button
                            type="button"
                            aria-expanded={!isCollapsed}
                            aria-label={`${isCollapsed ? 'Show' : 'Hide'} files for ${reqGroup.requestTitle}`}
                            onClick={() => toggleFolder(key)}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] text-[#5B5966] hover:bg-[#ECEBF0] cursor-pointer dark:hover:bg-slate-800"
                        >
                            {isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                        </button>
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#E3E1E8] bg-white text-[#26065D] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            <Send className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                            <Link
                                href={requestHref}
                                className="block truncate text-[15px] font-semibold text-[#191823] hover:text-[#26065D] hover:underline dark:text-white"
                            >
                                {reqGroup.requestTitle}
                            </Link>
                            <div className="truncate text-sm text-[#5B5966] dark:text-slate-400">
                                {!nested && `${reqGroup.clientName} · `}
                                {fileCount} {fileCount === 1 ? 'file' : 'files'} · {formatBytes(reqGroup.totalBytes)} · last
                                upload {formatDate(reqGroup.latestAt)}
                            </div>
                        </div>
                    </div>

                    <div className="text-sm">
                        <div className="text-[#191823] dark:text-slate-100">
                            {reqGroup.createdAt ? formatDate(reqGroup.createdAt) : '—'}
                        </div>
                        <div className="text-[#5B5966] dark:text-slate-400">
                            {reqGroup.dueDate ? `Due ${formatDate(reqGroup.dueDate)}` : 'No due date'}
                        </div>
                        {due && <div className={cn('font-medium', due.tone)}>{due.label}</div>}
                    </div>

                    <div className="min-w-0">
                        <div className="text-sm text-[#353342] dark:text-slate-300">
                            {reqGroup.approvedCount} of {fileCount} approved
                        </div>
                        <div
                            className="mt-1.5 flex h-2 w-full max-w-[220px] overflow-hidden rounded-full bg-[#ECEBF0] dark:bg-slate-800"
                            role="img"
                            aria-label={`${reqGroup.approvedCount} approved, ${reqGroup.pendingCount} to review, ${reqGroup.actionRequiredCount} sent back`}
                        >
                            <span className="h-full bg-emerald-600" style={{ width: share(reqGroup.approvedCount) }} />
                            <span className="h-full bg-amber-500" style={{ width: share(reqGroup.pendingCount) }} />
                            <span className="h-full bg-red-500" style={{ width: share(reqGroup.actionRequiredCount) }} />
                        </div>
                        {(reqGroup.pendingCount > 0 || reqGroup.actionRequiredCount > 0) && (
                            <div className="mt-1 flex flex-wrap gap-x-3 text-xs font-medium">
                                {reqGroup.pendingCount > 0 && (
                                    <span className="text-amber-600">{reqGroup.pendingCount} to review</span>
                                )}
                                {reqGroup.actionRequiredCount > 0 && (
                                    <span className="text-red-600">{reqGroup.actionRequiredCount} sent back</span>
                                )}
                            </div>
                        )}
                    </div>

                    <div>
                        {reqGroup.requestStatus && (
                            <Badge variant={requestStatusVariant(reqGroup.requestStatus)}>
                                {requestStatusLabel(reqGroup.requestStatus)}
                            </Badge>
                        )}
                    </div>

                    <div className="flex items-center gap-2 md:justify-end">
                        {reqGroup.pendingCount > 0 && (
                            <Link href={requestHref}>
                                <Button size="sm">Review files</Button>
                            </Link>
                        )}
                        <ActionMenu label={`More actions for ${reqGroup.requestTitle}`}>
                            {(close) => (
                                <>
                                    <Link href={requestHref} role="menuitem" className={MENU_ITEM_CLASS}>
                                        <Send className="h-4 w-4 text-[#5B5966]" />
                                        Open request
                                    </Link>
                                    <a
                                        href={`${requestHref}/download-zip`}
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
                </div>

                {!isCollapsed && (
                    <ul className="divide-y divide-[#ECEBF0] border-t border-[#ECEBF0] dark:divide-slate-800 dark:border-slate-800">
                        {reqGroup.submissions.map(renderFileRow)}
                    </ul>
                )}
            </div>
        );
    };

    return (
        <ClientPortalLayout>
            <Head title={isPendingQueue ? 'Pending Reviews' : 'Submissions'} />

            <div className="page-body space-y-6">
                <PageHeader
                    title={isPendingQueue ? 'Pending reviews' : 'Submissions'}
                    description={
                        isPendingQueue
                            ? 'Files clients have uploaded that are waiting for your approval.'
                            : 'Every file clients have uploaded, grouped by client or by request.'
                    }
                />

                <SummaryStrip
                    stats={
                        isPendingQueue
                            ? [
                                  {
                                      label: 'Files to review',
                                      value: submissions.length,
                                      tone: submissions.length > 0 ? 'text-amber-600' : undefined,
                                  },
                                  { label: 'Clients', value: clientCount },
                                  { label: 'Requests', value: requestCount },
                              ]
                            : [
                                  { label: 'All files', value: statusCounts.all, onClick: () => setStatusFilter('all') },
                                  {
                                      label: 'Needs review',
                                      value: statusCounts.pending,
                                      tone: statusCounts.pending > 0 ? 'text-amber-600' : undefined,
                                      onClick: () => setStatusFilter('pending'),
                                  },
                                  {
                                      label: 'Approved',
                                      value: statusCounts.approved,
                                      tone: statusCounts.approved > 0 ? 'text-emerald-600' : undefined,
                                      onClick: () => setStatusFilter('approved'),
                                  },
                                  {
                                      label: 'Sent back',
                                      value: statusCounts.action_required,
                                      hint: 'Rejected or asked to resubmit',
                                      tone: statusCounts.action_required > 0 ? 'text-red-600' : undefined,
                                      onClick: () => setStatusFilter('action_required'),
                                  },
                              ]
                    }
                />

                {!isPendingQueue && (
                    <UnderlineTabs
                        tabs={[
                            { key: 'all', label: 'All files', count: statusCounts.all },
                            { key: 'pending', label: 'Needs review', count: statusCounts.pending },
                            { key: 'approved', label: 'Approved', count: statusCounts.approved },
                            { key: 'action_required', label: 'Sent back', count: statusCounts.action_required },
                        ]}
                        active={statusFilter as 'all' | 'pending' | 'approved' | 'action_required'}
                        onSelect={setStatusFilter}
                    />
                )}

                {submissions.length > 0 && (
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                        <div className="relative flex-1 md:max-w-md">
                            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B5966]" />
                            <Input
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Search by client, request or file"
                                aria-label="Search submissions"
                                className="pl-9"
                            />
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                            <div
                                role="group"
                                aria-label="Group files"
                                className="inline-flex rounded-[4px] border border-[#767483] bg-white p-0.5 dark:border-slate-600 dark:bg-slate-900"
                            >
                                {(
                                    [
                                        ['client', 'By client', Users],
                                        ['request', 'By request', Send],
                                    ] as const
                                ).map(([key, label, Icon]) => (
                                    <button
                                        key={key}
                                        type="button"
                                        aria-pressed={groupBy === key}
                                        onClick={() => setGroupBy(key)}
                                        className={cn(
                                            'inline-flex items-center gap-1.5 rounded-[3px] px-3 py-1.5 text-sm font-medium cursor-pointer',
                                            groupBy === key
                                                ? 'bg-[#26065D] text-white dark:bg-blue-500'
                                                : 'text-[#353342] hover:bg-[#F7F6F9] dark:text-slate-300 dark:hover:bg-slate-800'
                                        )}
                                    >
                                        <Icon className="h-4 w-4" />
                                        {label}
                                    </button>
                                ))}
                            </div>
                            <button
                                type="button"
                                onClick={() => setAllCollapsed(Object.keys(collapsedKeys).length === 0)}
                                className="text-[15px] font-medium text-[#26065D] hover:underline cursor-pointer dark:text-blue-300"
                            >
                                {Object.keys(collapsedKeys).length === 0 ? 'Collapse all' : 'Expand all'}
                            </button>
                        </div>
                    </div>
                )}

                {filteredSubmissions.length === 0 ? (
                    <EmptyState
                        icon={Inbox}
                        title={submissions.length > 0 ? 'No files match' : 'All caught up'}
                        description={
                            submissions.length > 0
                                ? 'Try a different search or status.'
                                : isPendingQueue
                                  ? 'No uploads are waiting for review.'
                                  : 'Files appear here once clients upload them.'
                        }
                    />
                ) : groupBy === 'client' ? (
                    <div className="space-y-4">
                        {clientFolders.map((clientGroup) => {
                            const clientKey = `client:${clientGroup.clientId}`;
                            const isCollapsed = !!collapsedKeys[clientKey];

                            return (
                                <Card key={clientGroup.clientId} className="overflow-visible">
                                    <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
                                        <button
                                            type="button"
                                            aria-expanded={!isCollapsed}
                                            onClick={() => toggleFolder(clientKey)}
                                            className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                                        >
                                            {isCollapsed ? (
                                                <ChevronRight className="h-4 w-4 shrink-0 text-[#5B5966]" />
                                            ) : (
                                                <ChevronDown className="h-4 w-4 shrink-0 text-[#5B5966]" />
                                            )}
                                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#E3E1E8] bg-[#F7F6F9] text-[#26065D] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                                <Users className="h-5 w-5" />
                                            </span>
                                            <span className="min-w-0">
                                                <span className="block truncate text-lg font-bold text-[#191823] dark:text-white">
                                                    {clientGroup.clientName}
                                                </span>
                                                <span className="block text-sm text-[#5B5966] dark:text-slate-400">
                                                    {clientGroup.requests.length}{' '}
                                                    {clientGroup.requests.length === 1 ? 'request' : 'requests'} ·{' '}
                                                    {clientGroup.totalFiles} {clientGroup.totalFiles === 1 ? 'file' : 'files'}
                                                    {clientGroup.clientEmail ? ` · ${clientGroup.clientEmail}` : ''}
                                                </span>
                                            </span>
                                        </button>
                                        <div className="flex flex-wrap items-center gap-3">
                                            {groupSummary(
                                                clientGroup.approvedCount,
                                                clientGroup.pendingCount,
                                                clientGroup.actionRequiredCount
                                            )}
                                            <Link
                                                href={`/app/client-portal/clients/${clientGroup.clientId}`}
                                                className="text-[15px] font-medium text-[#26065D] hover:underline dark:text-blue-300"
                                            >
                                                Client profile
                                            </Link>
                                        </div>
                                    </div>

                                    {!isCollapsed && (
                                        <>
                                            {requestColumnHeader}
                                            {clientGroup.requests.map((reqGroup) => renderRequestFolder(reqGroup, true))}
                                        </>
                                    )}
                                </Card>
                            );
                        })}
                    </div>
                ) : (
                    <Card className="overflow-visible">
                        {requestColumnHeader}
                        {requestFolders.map((reqGroup) => renderRequestFolder(reqGroup, false))}
                    </Card>
                )}
            </div>
        </ClientPortalLayout>
    );
}
