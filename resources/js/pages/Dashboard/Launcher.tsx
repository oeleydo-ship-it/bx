import React, { useState } from 'react';
import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    ArrowRight,
    CalendarClock,
    CheckCircle2,
    ClipboardCheck,
    FileSignature,
    FolderInput,
    Lock,
    PenLine,
    Search,
    Send,
    Upload,
} from 'lucide-react';
import { AppShellLayout } from '@/layouts/AppShellLayout';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from '@/components/ui/primitives';
import { QuotaMeters, UsageMeter, type PlanQuota } from '@/components/PlanUsage';
import { cn, formatBytes, formatCurrency, formatDateTime } from '@/lib/utils';
import type { ApplicationItem, PageProps } from '@/types';

interface AuditItem {
    id: string;
    action: string;
    created_at: string;
    user?: { name: string; email: string } | null;
}

interface AttentionItem {
    key: string;
    label: string;
    description: string;
    count: number;
    href: string;
}

interface QuickAction {
    key: string;
    label: string;
    description: string;
    href: string;
}

const ATTENTION_ICON: Record<string, typeof Lock> = {
    pending_reviews: ClipboardCheck,
    awaiting_signature: FileSignature,
    document_requests: FolderInput,
    expiring_soon: CalendarClock,
};

const ACTION_ICON: Record<string, typeof Lock> = {
    upload: Upload,
    document_request: Send,
    signature_request: PenLine,
};

const LINK = 'text-sm text-blue-600 underline dark:text-blue-300';

export default function Launcher({
    activeApplications,
    upcomingApplications,
    recentAuditLogs,
    needsAttention = [],
    quickActions = [],
    planQuotas = [],
    canManageBilling = false,
}: {
    activeApplications: ApplicationItem[];
    upcomingApplications: ApplicationItem[];
    recentAuditLogs: AuditItem[];
    needsAttention?: AttentionItem[];
    quickActions?: QuickAction[];
    planQuotas?: PlanQuota[];
    canManageBilling?: boolean;
}) {
    const { usage } = usePage<PageProps>().props;
    const [searchTerm, setSearchTerm] = useState('');
    const openQueues = needsAttention.filter((item) => item.count > 0);

    const submitSearch = (e: React.FormEvent) => {
        e.preventDefault();
        if (searchTerm.trim()) {
            router.get('/search', { q: searchTerm.trim() });
        }
    };

    return (
        <AppShellLayout>
            <Head title="Home" />

            <div className="page-body grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_350px] xl:gap-8">
                <div className="space-y-4">
                    {needsAttention.length > 0 && (
                        <Card>
                            <CardHeader>
                                <CardTitle>Needs Attention</CardTitle>
                            </CardHeader>
                            <CardContent className="py-2">
                                {openQueues.length === 0 ? (
                                    <div className="flex items-center gap-3 px-0 py-4 text-sm sm:px-4">
                                        <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                                        <div>
                                            <p className="font-semibold">You're all caught up</p>
                                            <p className="text-slate-600 dark:text-slate-400">
                                                Nothing is waiting for review, signature, a client or a renewal.
                                            </p>
                                        </div>
                                    </div>
                                ) : (
                                    <ul className="divide-y divide-slate-200 dark:divide-slate-700">
                                        {openQueues.map((item) => {
                                            const Icon = ATTENTION_ICON[item.key] ?? ClipboardCheck;
                                            return (
                                                <li key={item.key}>
                                                    <Link
                                                        href={item.href}
                                                        className="group flex items-center gap-4 px-0 py-3 hover:bg-slate-50 sm:px-4 dark:hover:bg-slate-800/60"
                                                    >
                                                        <Icon className="h-5 w-5 shrink-0 text-slate-500" />
                                                        <span className="min-w-0 flex-1">
                                                            <span className="block text-sm font-semibold group-hover:underline">
                                                                {item.label}
                                                            </span>
                                                            <span className="block text-sm text-slate-600 dark:text-slate-400">
                                                                {item.description}
                                                            </span>
                                                        </span>
                                                        <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-slate-900 px-2 text-xs font-bold text-white dark:bg-white dark:text-slate-900">
                                                            {item.count}
                                                        </span>
                                                        <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-slate-700" />
                                                    </Link>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </CardContent>
                        </Card>
                    )}

                    <Card>
                        <CardHeader>
                            <CardTitle>Find a Document or Client</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <form onSubmit={submitSearch}>
                                <Label htmlFor="workspace-search">Search your workspace</Label>
                                <div className="mt-1 flex gap-2">
                                    <div className="relative max-w-xl flex-1">
                                        <Search className="pointer-events-none absolute top-1/2 left-2.5 h-5 w-5 -translate-y-1/2 text-field" />
                                        <Input
                                            id="workspace-search"
                                            value={searchTerm}
                                            onChange={(e) => setSearchTerm(e.target.value)}
                                            placeholder="Enter keyword"
                                            className="pl-10"
                                        />
                                    </div>
                                    <Button type="submit" variant="outline" disabled={!searchTerm.trim()}>
                                        Search
                                    </Button>
                                </div>
                            </form>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle>Applications</CardTitle>
                        </CardHeader>
                        <CardContent className="py-2">
                            <ul className="divide-y divide-slate-200 dark:divide-slate-700">
                                {activeApplications.map((app) => (
                                    <li key={app.key} className="px-0 py-3 sm:px-4">
                                        <div className="flex items-start justify-between gap-4 text-sm">
                                            <span>{app.metadata?.category ?? 'Application'}</span>
                                            {app.usage_summary && (
                                                <span className="text-right">{app.usage_summary}</span>
                                            )}
                                        </div>
                                        <h3 className="mt-3 flex flex-wrap items-center gap-2 text-base font-semibold">
                                            {app.name}
                                            {app.requires_upgrade && (
                                                <Badge variant="amber">
                                                    <Lock className="h-3 w-3" />
                                                    Upgrade Plan
                                                </Badge>
                                            )}
                                        </h3>
                                        <p className="mt-3 max-w-[760px] text-sm">{app.description}</p>
                                        <Link
                                            href={app.route}
                                            className="mt-5 mb-1 inline-flex h-8 items-center rounded-md border border-field px-2 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                                        >
                                            {app.requires_upgrade
                                                ? 'View Upgrade Options'
                                                : app.metadata?.action_label || `Open ${app.name}`}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </CardContent>
                    </Card>
                </div>

                <div className="space-y-4">
                    {quickActions.length > 0 && (
                        <Card>
                            <CardHeader>
                                <CardTitle>Quick Actions</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-2">
                                {quickActions.map((action) => {
                                    const Icon = ACTION_ICON[action.key] ?? ArrowRight;
                                    return (
                                        <Link
                                            key={action.key}
                                            href={action.href}
                                            className="flex items-center gap-3 rounded-md border border-field px-3 py-2.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                                        >
                                            <Icon className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-300" />
                                            <span className="min-w-0">
                                                <span className="block text-sm font-semibold">{action.label}</span>
                                                <span className="block text-xs text-slate-600 dark:text-slate-400">
                                                    {action.description}
                                                </span>
                                            </span>
                                        </Link>
                                    );
                                })}
                            </CardContent>
                        </Card>
                    )}

                    {usage && (
                        <Card>
                            <CardHeader>
                                <CardTitle>Workspace Usage</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-4 text-sm">
                                <div className="flex items-start justify-between gap-3 rounded-md bg-[#F7F6F9] px-3 py-2.5 dark:bg-slate-900">
                                    <div className="min-w-0">
                                        <p className="font-semibold text-[#191823] dark:text-white">
                                            {usage.plan ? `${usage.plan.name} plan` : 'No active plan'}
                                        </p>
                                        {usage.plan && (
                                            <p className="text-xs text-[#5B5966] dark:text-slate-400">
                                                {usage.plan.monthly_price_cents === 0
                                                    ? 'Free'
                                                    : usage.billing_cycle === 'annual'
                                                      ? `${formatCurrency(usage.plan.annual_price_cents)} / year`
                                                      : `${formatCurrency(usage.plan.monthly_price_cents)} / month`}
                                            </p>
                                        )}
                                    </div>
                                    {canManageBilling && (
                                        <Link href="/settings/organization/billing" className={cn(LINK, 'shrink-0 text-xs')}>
                                            Plan and Billing
                                        </Link>
                                    )}
                                </div>
                                <UsageMeter
                                    label={
                                        <Link href="/app/documents/storage" className={LINK}>
                                            Storage
                                        </Link>
                                    }
                                    used={usage.storage_used_bytes}
                                    limit={usage.storage_limit_bytes}
                                    usedText={formatBytes(usage.storage_used_bytes)}
                                    limitText={formatBytes(usage.storage_limit_bytes)}
                                />
                                <UsageMeter
                                    label={
                                        <Link href="/settings/organization/members" className={LINK}>
                                            Team seats
                                        </Link>
                                    }
                                    used={usage.members_used}
                                    limit={usage.members_limit}
                                />
                                {usage.active_requests_limit > 0 && (
                                    <UsageMeter
                                        label="Active client requests"
                                        used={usage.active_requests_used}
                                        limit={usage.active_requests_limit}
                                    />
                                )}
                                <QuotaMeters quotas={planQuotas} />
                            </CardContent>
                        </Card>
                    )}

                    {recentAuditLogs.length > 0 && (
                        <Card>
                            <CardHeader>
                                <CardTitle>Recent Activity</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                {recentAuditLogs.map((log) => (
                                    <div key={log.id} className="text-sm">
                                        <p className="font-medium break-words">{log.action}</p>
                                        <p>
                                            {log.user ? `${log.user.name}, ` : ''}
                                            {formatDateTime(log.created_at)}
                                        </p>
                                    </div>
                                ))}
                                <Link href="/settings/organization/audit-logs" className={LINK}>
                                    View all audit logs
                                </Link>
                            </CardContent>
                        </Card>
                    )}

                    {upcomingApplications.length > 0 && (
                        <Card>
                            <CardHeader>
                                <CardTitle>Coming Soon</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                {upcomingApplications.map((app) => (
                                    <div key={app.key}>
                                        <Link href={app.route} className={LINK}>
                                            {app.name}
                                        </Link>
                                        <p className="text-sm">{app.description}</p>
                                    </div>
                                ))}
                            </CardContent>
                        </Card>
                    )}
                </div>
            </div>
        </AppShellLayout>
    );
}
