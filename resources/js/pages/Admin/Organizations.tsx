import React from 'react';
import { Head } from '@inertiajs/react';
import { AdminLayout } from '@/layouts/AdminLayout';
import { Badge, Card } from '@/components/ui/primitives';
import { formatBytes, formatDate } from '@/lib/utils';

export default function AdminOrganizations({
    organizations,
}: {
    organizations: {
        id: string;
        name: string;
        slug: string;
        members_count: number;
        documents_count: number;
        clients_count: number;
        document_requests_count: number;
        storage_used_bytes: number;
        created_at: string;
        active_subscription?: { plan?: { name: string } } | null;
    }[];
}) {
    return (
        <AdminLayout>
            <Head title="All Organizations" />
            <div className="page-body space-y-4">
                <div>
                    <h1 className="text-xl font-bold text-slate-900 dark:text-white">Organizations</h1>
                    <p className="text-xs text-slate-500">All tenant workspaces registered on BoxDocuments.</p>
                </div>

                <Card className="overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                                <tr>
                                    <th className="px-4 py-3 font-medium">Organization</th>
                                    <th className="px-4 py-3 font-medium">Plan</th>
                                    <th className="px-4 py-3 font-medium">Members</th>
                                    <th className="px-4 py-3 font-medium">Documents</th>
                                    <th className="px-4 py-3 font-medium">Clients / Requests</th>
                                    <th className="px-4 py-3 font-medium">Storage</th>
                                    <th className="px-4 py-3 font-medium">Created</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                {organizations.map((org) => (
                                    <tr key={org.id}>
                                        <td className="px-4 py-3">
                                            <div className="font-semibold text-slate-900 dark:text-white">{org.name}</div>
                                            <div className="font-mono text-2xs text-slate-500">{org.slug}</div>
                                        </td>
                                        <td className="px-4 py-3">
                                            <Badge variant="blue">
                                                {org.active_subscription?.plan?.name || 'Free'}
                                            </Badge>
                                        </td>
                                        <td className="px-4 py-3">{org.members_count}</td>
                                        <td className="px-4 py-3">{org.documents_count}</td>
                                        <td className="px-4 py-3">
                                            {org.clients_count} / {org.document_requests_count}
                                        </td>
                                        <td className="px-4 py-3">{formatBytes(org.storage_used_bytes)}</td>
                                        <td className="px-4 py-3 text-slate-500">{formatDate(org.created_at)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </Card>
            </div>
        </AdminLayout>
    );
}
