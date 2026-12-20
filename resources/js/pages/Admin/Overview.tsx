import React from 'react';
import { Head } from '@inertiajs/react';
import {
    Building2,
    CreditCard,
    DollarSign,
    FileText,
    HardDrive,
    Send,
    Server,
    Users,
} from 'lucide-react';
import { AdminLayout } from '@/layouts/AdminLayout';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@/components/ui/primitives';
import { formatBytes, formatCurrency, formatDate } from '@/lib/utils';

export default function AdminOverview({
    metrics,
    recentOrganizations,
    systemHealth,
}: {
    metrics: {
        total_organizations: number;
        total_users: number;
        active_subscriptions: number;
        mrr_cents: number;
        total_documents: number;
        total_storage_bytes: number;
        active_document_requests: number;
    };
    recentOrganizations: {
        id: string;
        name: string;
        members_count: number;
        documents_count: number;
        storage_used_bytes: number;
        created_at: string;
        active_subscription?: { plan?: { name: string } } | null;
    }[];
    systemHealth: {
        database: string;
        php_version: string;
        laravel_version: string;
        storage_disk: string;
        queue_connection: string;
    };
}) {
    return (
        <AdminLayout>
            <Head title="Super Admin Overview" />

            <div className="page-body space-y-4">
                <div>
                    <h1 className="text-xl font-bold text-slate-900 dark:text-white">Platform Overview</h1>
                    <p className="text-xs text-slate-500">Live production telemetry across all BoxDocuments tenants.</p>
                </div>

                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                    <Card className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>Organizations</span>
                            <Building2 className="h-4 w-4 text-blue-600" />
                        </div>
                        <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                            {metrics.total_organizations}
                        </div>
                    </Card>
                    <Card className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>Total Users</span>
                            <Users className="h-4 w-4 text-blue-600" />
                        </div>
                        <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                            {metrics.total_users}
                        </div>
                    </Card>
                    <Card className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>Active Subscriptions</span>
                            <CreditCard className="h-4 w-4 text-emerald-600" />
                        </div>
                        <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                            {metrics.active_subscriptions}
                        </div>
                    </Card>
                    <Card className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>Monthly Recurring Revenue</span>
                            <DollarSign className="h-4 w-4 text-emerald-600" />
                        </div>
                        <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                            {formatCurrency(metrics.mrr_cents)}
                        </div>
                    </Card>
                    <Card className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>Stored Documents</span>
                            <FileText className="h-4 w-4 text-blue-600" />
                        </div>
                        <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                            {metrics.total_documents}
                        </div>
                    </Card>
                    <Card className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>Total Storage Used</span>
                            <HardDrive className="h-4 w-4 text-amber-600" />
                        </div>
                        <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                            {formatBytes(metrics.total_storage_bytes)}
                        </div>
                    </Card>
                    <Card className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>Active Client Requests</span>
                            <Send className="h-4 w-4 text-blue-600" />
                        </div>
                        <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                            {metrics.active_document_requests}
                        </div>
                    </Card>
                    <Card className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>System Health</span>
                            <Server className="h-4 w-4 text-emerald-600" />
                        </div>
                        <div className="mt-2 text-sm font-semibold text-emerald-600">Healthy</div>
                        <div className="text-2xs text-slate-500">
                            PHP {systemHealth.php_version} · {systemHealth.database}
                        </div>
                    </Card>
                </div>

                <Card>
                    <CardHeader>
                        <CardTitle>Recent Organizations</CardTitle>
                    </CardHeader>
                    <CardContent className="p-0">
                        <table className="w-full text-left text-xs">
                            <thead className="border-y border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                                <tr>
                                    <th className="px-5 py-3 font-medium">Organization</th>
                                    <th className="px-5 py-3 font-medium">Plan</th>
                                    <th className="px-5 py-3 font-medium">Members</th>
                                    <th className="px-5 py-3 font-medium">Documents</th>
                                    <th className="px-5 py-3 font-medium">Storage</th>
                                    <th className="px-5 py-3 font-medium">Created</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                {recentOrganizations.map((org) => (
                                    <tr key={org.id}>
                                        <td className="px-5 py-3 font-medium text-slate-900 dark:text-white">
                                            {org.name}
                                        </td>
                                        <td className="px-5 py-3">
                                            <Badge variant="blue">
                                                {org.active_subscription?.plan?.name || 'Free'}
                                            </Badge>
                                        </td>
                                        <td className="px-5 py-3">{org.members_count}</td>
                                        <td className="px-5 py-3">{org.documents_count}</td>
                                        <td className="px-5 py-3">{formatBytes(org.storage_used_bytes)}</td>
                                        <td className="px-5 py-3 text-slate-500">{formatDate(org.created_at)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </CardContent>
                </Card>
            </div>
        </AdminLayout>
    );
}
