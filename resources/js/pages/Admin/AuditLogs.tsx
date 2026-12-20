import React from 'react';
import { Head } from '@inertiajs/react';
import { AdminLayout } from '@/layouts/AdminLayout';
import { Badge, Card } from '@/components/ui/primitives';
import { formatDateTime } from '@/lib/utils';

export default function AdminAuditLogs({
    logs,
}: {
    logs: {
        id: string;
        action: string;
        ip_address: string | null;
        created_at: string;
        user?: { name: string; email: string } | null;
        organization?: { name: string } | null;
    }[];
}) {
    return (
        <AdminLayout>
            <Head title="Platform Audit Logs" />
            <div className="page-body space-y-4">
                <div>
                    <h1 className="text-xl font-bold text-slate-900 dark:text-white">Platform Audit Logs</h1>
                    <p className="text-xs text-slate-500">Cross-tenant audit stream for platform security & compliance.</p>
                </div>

                <Card className="overflow-hidden">
                    <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                            <tr>
                                <th className="px-4 py-3 font-medium">Action</th>
                                <th className="px-4 py-3 font-medium">Organization</th>
                                <th className="px-4 py-3 font-medium">Actor</th>
                                <th className="px-4 py-3 font-medium">Time</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {logs.map((log) => (
                                <tr key={log.id}>
                                    <td className="px-4 py-3">
                                        <Badge variant="default">{log.action}</Badge>
                                    </td>
                                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                                        {log.organization?.name || 'Platform'}
                                    </td>
                                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                                        {log.user?.email || 'System / External'}
                                    </td>
                                    <td className="px-4 py-3 text-slate-500">{formatDateTime(log.created_at)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </Card>
            </div>
        </AdminLayout>
    );
}
