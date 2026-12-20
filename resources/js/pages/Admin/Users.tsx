import React from 'react';
import { Head } from '@inertiajs/react';
import { AdminLayout } from '@/layouts/AdminLayout';
import { Badge, Card } from '@/components/ui/primitives';
import { formatDate } from '@/lib/utils';

export default function AdminUsers({
    users,
}: {
    users: {
        id: number;
        name: string;
        email: string;
        is_super_admin: boolean;
        email_verified_at: string | null;
        organizations_count: number;
        created_at: string;
    }[];
}) {
    return (
        <AdminLayout>
            <Head title="Platform Users" />
            <div className="page-body space-y-4">
                <div>
                    <h1 className="text-xl font-bold text-slate-900 dark:text-white">Platform Users</h1>
                    <p className="text-xs text-slate-500">All user accounts across BoxDocuments.</p>
                </div>

                <Card className="overflow-hidden">
                    <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                            <tr>
                                <th className="px-4 py-3 font-medium">User</th>
                                <th className="px-4 py-3 font-medium">Role</th>
                                <th className="px-4 py-3 font-medium">Workspaces</th>
                                <th className="px-4 py-3 font-medium">Verified</th>
                                <th className="px-4 py-3 font-medium">Joined</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {users.map((u) => (
                                <tr key={u.id}>
                                    <td className="px-4 py-3">
                                        <div className="font-semibold text-slate-900 dark:text-white">{u.name}</div>
                                        <div className="text-2xs text-slate-500">{u.email}</div>
                                    </td>
                                    <td className="px-4 py-3">
                                        {u.is_super_admin ? (
                                            <Badge variant="purple">Super Admin</Badge>
                                        ) : (
                                            <Badge variant="default">User</Badge>
                                        )}
                                    </td>
                                    <td className="px-4 py-3">{u.organizations_count}</td>
                                    <td className="px-4 py-3">
                                        <Badge variant={u.email_verified_at ? 'green' : 'amber'}>
                                            {u.email_verified_at ? 'Verified' : 'Pending'}
                                        </Badge>
                                    </td>
                                    <td className="px-4 py-3 text-slate-500">{formatDate(u.created_at)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </Card>
            </div>
        </AdminLayout>
    );
}
