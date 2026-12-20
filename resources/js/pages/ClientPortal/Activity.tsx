import React from 'react';
import { Head } from '@inertiajs/react';
import { ClientPortalLayout } from '@/layouts/ClientPortalLayout';
import { Badge, Card } from '@/components/ui/primitives';
import { formatDateTime } from '@/lib/utils';

export default function Activity({
    logs,
}: {
    logs: { id: string; action: string; created_at: string; user?: { name: string; email: string } | null }[];
}) {
    return (
        <ClientPortalLayout>
            <Head title="Client Portal Activity" />

            <div className="page-body space-y-4">
                <div>
                    <h1 className="text-xl font-bold text-slate-900 dark:text-white">Client Portal Activity</h1>
                    <p className="text-xs text-slate-500">Complete audit history of requests, uploads, and reviews.</p>
                </div>

                <Card className="divide-y divide-slate-100 dark:divide-slate-800">
                    {logs.length === 0 ? (
                        <p className="p-6 text-xs text-slate-500">No activity recorded yet.</p>
                    ) : (
                        logs.map((log) => (
                            <div key={log.id} className="flex items-center justify-between px-5 py-3 text-xs">
                                <div className="flex items-center gap-2">
                                    <Badge variant="purple">{log.action}</Badge>
                                    <span className="text-slate-600 dark:text-slate-400">
                                        {log.user ? log.user.name : 'External Client'}
                                    </span>
                                </div>
                                <span className="text-slate-400">{formatDateTime(log.created_at)}</span>
                            </div>
                        ))
                    )}
                </Card>
            </div>
        </ClientPortalLayout>
    );
}
