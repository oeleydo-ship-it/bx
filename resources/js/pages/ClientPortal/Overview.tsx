import React from 'react';
import { Head, Link } from '@inertiajs/react';
import {
    AlertTriangle,
    CheckCircle2,
    Clock,
    FileStack,
    Send,
    UserPlus,
    Users,
    XCircle,
} from 'lucide-react';
import { ClientPortalLayout } from '@/layouts/ClientPortalLayout';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@/components/ui/primitives';
import { formatDate, formatDateTime } from '@/lib/utils';

export default function ClientPortalOverview({
    stats,
    pendingReviews,
    upcomingDeadlines,
    recentActivity,
}: {
    stats: {
        total_clients: number;
        active_requests: number;
        pending_submissions: number;
        approved_documents: number;
        rejected_documents: number;
        overdue_requests: number;
    };
    pendingReviews: {
        id: string;
        submitted_at: string;
        document: { id: string; name: string };
        item: { name: string; request: { id: string; title: string; client: { name: string } } };
    }[];
    upcomingDeadlines: {
        id: string;
        title: string;
        status: string;
        due_date: string;
        client: { name: string };
    }[];
    recentActivity: {
        id: string;
        action: string;
        created_at: string;
        user?: { name: string } | null;
    }[];
}) {
    return (
        <ClientPortalLayout>
            <Head title="Client Portal Overview" />

            <div className="page-body space-y-4">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div>
                        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Client Portal Overview</h1>
                        <p className="text-xs text-slate-500">
                            Request, collect, review, and approve client documents securely.
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <Link href="/app/client-portal/requests">
                            <Button variant="purple">
                                <Send className="h-4 w-4" />
                                Create Document Request
                            </Button>
                        </Link>
                        <Link href="/app/client-portal/clients">
                            <Button variant="outline">
                                <UserPlus className="h-4 w-4" />
                                Add Client
                            </Button>
                        </Link>
                        <Link href="/app/client-portal/templates">
                            <Button variant="secondary">
                                <FileStack className="h-4 w-4" />
                                Templates
                            </Button>
                        </Link>
                    </div>
                </div>

                {/* KPI Grid */}
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
                    <Card className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>Clients</span>
                            <Users className="h-4 w-4 text-blue-600" />
                        </div>
                        <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                            {stats.total_clients}
                        </div>
                    </Card>
                    <Card className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>Active Requests</span>
                            <Send className="h-4 w-4 text-blue-600" />
                        </div>
                        <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                            {stats.active_requests}
                        </div>
                    </Card>
                    <Card className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>Awaiting Review</span>
                            <Clock className="h-4 w-4 text-amber-500" />
                        </div>
                        <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                            {stats.pending_submissions}
                        </div>
                    </Card>
                    <Card className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>Approved</span>
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        </div>
                        <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                            {stats.approved_documents}
                        </div>
                    </Card>
                    <Card className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>Rejected</span>
                            <XCircle className="h-4 w-4 text-red-500" />
                        </div>
                        <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                            {stats.rejected_documents}
                        </div>
                    </Card>
                    <Card className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>Overdue</span>
                            <AlertTriangle className="h-4 w-4 text-red-600" />
                        </div>
                        <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                            {stats.overdue_requests}
                        </div>
                    </Card>
                </div>

                {/* Review Queue & Deadlines */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between">
                            <CardTitle>Pending Review Queue</CardTitle>
                            <Link href="/app/client-portal/pending-reviews" className="text-xs text-blue-600 underline">
                                View all
                            </Link>
                        </CardHeader>
                        <CardContent className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
                            {pendingReviews.length === 0 ? (
                                <p className="p-5 text-xs text-slate-500">No submissions waiting for review.</p>
                            ) : (
                                pendingReviews.map((sub) => (
                                    <div key={sub.id} className="flex items-center justify-between px-5 py-3 text-xs">
                                        <div className="min-w-0 pr-3">
                                            <div className="truncate font-medium text-slate-900 dark:text-white">
                                                {sub.item.name} — {sub.item.request.client.name}
                                            </div>
                                            <div className="text-2xs text-slate-500">
                                                {sub.document.name} · {formatDateTime(sub.submitted_at)}
                                            </div>
                                        </div>
                                        <Link href={`/app/client-portal/requests/${sub.item.request.id}`}>
                                            <Button size="xs" variant="outline">Review</Button>
                                        </Link>
                                    </div>
                                ))
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between">
                            <CardTitle>Upcoming Deadlines</CardTitle>
                            <Link href="/app/client-portal/requests" className="text-xs text-blue-600 underline">
                                All requests
                            </Link>
                        </CardHeader>
                        <CardContent className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
                            {upcomingDeadlines.length === 0 ? (
                                <p className="p-5 text-xs text-slate-500">No upcoming request deadlines.</p>
                            ) : (
                                upcomingDeadlines.map((req) => (
                                    <Link
                                        key={req.id}
                                        href={`/app/client-portal/requests/${req.id}`}
                                        className="flex items-center justify-between px-5 py-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40"
                                    >
                                        <div>
                                            <div className="font-medium text-slate-900 dark:text-white">{req.title}</div>
                                            <div className="text-2xs text-slate-500">{req.client.name}</div>
                                        </div>
                                        <div className="text-right">
                                            <Badge variant={req.status === 'overdue' ? 'red' : 'purple'}>
                                                {req.status.replace('_', ' ')}
                                            </Badge>
                                            <div className="mt-0.5 text-2xs text-slate-500">
                                                Due {formatDate(req.due_date)}
                                            </div>
                                        </div>
                                    </Link>
                                ))
                            )}
                        </CardContent>
                    </Card>
                </div>

                {/* Recent Activity */}
                <Card>
                    <CardHeader>
                        <CardTitle>Recent Client Portal Activity</CardTitle>
                    </CardHeader>
                    <CardContent className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
                        {recentActivity.length === 0 ? (
                            <p className="p-5 text-xs text-slate-500">No activity recorded yet.</p>
                        ) : (
                            recentActivity.map((log) => (
                                <div key={log.id} className="flex items-center justify-between px-5 py-3 text-xs">
                                    <div>
                                        <Badge variant="default">{log.action}</Badge>
                                        {log.user && <span className="ml-2 text-slate-500">by {log.user.name}</span>}
                                    </div>
                                    <span className="text-slate-400">{formatDateTime(log.created_at)}</span>
                                </div>
                            ))
                        )}
                    </CardContent>
                </Card>
            </div>
        </ClientPortalLayout>
    );
}
