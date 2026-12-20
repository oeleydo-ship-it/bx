import React from 'react';
import { Head, Link } from '@inertiajs/react';
import { AppShellLayout } from '@/layouts/AppShellLayout';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@/components/ui/primitives';
import { formatDateTime } from '@/lib/utils';

interface AuditRow {
    id: string;
    action: string;
    ip_address: string | null;
    metadata: Record<string, unknown> | null;
    created_at: string;
    user: { name: string; email: string } | null;
}

export default function AuditLogs({
    logs,
    historyDays = null,
}: {
    historyDays?: number | null;
    logs: {
        data: AuditRow[];
        links: { url: string | null; label: string; active: boolean }[];
    };
}) {
    return (
        <AppShellLayout>
            <Head title="Audit Logs" />

            <div className="page-body">
                <div className="mb-6">
                    <h1 className="text-xl font-bold text-slate-900 dark:text-white">Organization Audit Logs</h1>
                    <p className="text-xs text-slate-500">
                        Immutable trail of security, document, client portal, and billing activity.
                        {historyDays !== null &&
                            ` Your plan shows the last ${historyDays} days; upgrade in Plan and Billing for longer history.`}
                    </p>
                </div>

                <Card>
                    <CardHeader>
                        <CardTitle>Activity Events</CardTitle>
                    </CardHeader>
                    <CardContent className="p-0">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                                <thead className="border-y border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                                    <tr>
                                        <th className="px-5 py-3 font-medium">Action</th>
                                        <th className="px-5 py-3 font-medium">Actor</th>
                                        <th className="px-5 py-3 font-medium">IP Address</th>
                                        <th className="px-5 py-3 font-medium">Timestamp</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                    {logs.data.map((log) => (
                                        <tr key={log.id}>
                                            <td className="px-5 py-3">
                                                <Badge variant="default">{log.action}</Badge>
                                            </td>
                                            <td className="px-5 py-3 text-slate-700 dark:text-slate-300">
                                                {log.user ? `${log.user.name} (${log.user.email})` : 'System / External'}
                                            </td>
                                            <td className="px-5 py-3 font-mono text-slate-500">
                                                {log.ip_address ?? '—'}
                                            </td>
                                            <td className="px-5 py-3 text-slate-500">
                                                {formatDateTime(log.created_at)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        {logs.links.length > 3 && (
                            <div className="flex justify-end gap-1 border-t border-slate-100 p-4 dark:border-slate-800">
                                {logs.links.map((link, i) =>
                                    link.url ? (
                                        <Link
                                            key={i}
                                            href={link.url}
                                            className={`rounded-md px-2.5 py-1 text-xs ${
                                                link.active
                                                    ? 'bg-blue-600 text-white'
                                                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400'
                                            }`}
                                            dangerouslySetInnerHTML={{ __html: link.label }}
                                        />
                                    ) : null
                                )}
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>
        </AppShellLayout>
    );
}
