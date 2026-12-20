import React from 'react';
import { Head, router } from '@inertiajs/react';
import { AdminLayout } from '@/layouts/AdminLayout';
import { AppIcon } from '@/components/AppIcon';
import { Badge, Card, Select } from '@/components/ui/primitives';
import type { ApplicationItem } from '@/types';

export default function AdminApplications({
    applications,
}: {
    applications: (ApplicationItem & { is_visible: boolean })[];
}) {
    const updateApp = (
        app: ApplicationItem & { is_visible: boolean },
        patch: Partial<{ status: string; is_visible: boolean; sort_order: number }>
    ) => {
        router.put(`/admin/applications/${app.id}`, {
            status: patch.status ?? app.status,
            is_visible: patch.is_visible ?? app.is_visible,
            sort_order: patch.sort_order ?? app.sort_order,
        });
    };

    return (
        <AdminLayout>
            <Head title="Manage Applications" />

            <div className="page-body space-y-4">
                <div>
                    <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                        Application Registry Management
                    </h1>
                    <p className="text-xs text-slate-500">
                        Control application availability, Coming Soon states, visibility, and launcher order.
                    </p>
                </div>

                <Card className="overflow-hidden">
                    <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                            <tr>
                                <th className="px-4 py-3 font-medium">Application</th>
                                <th className="px-4 py-3 font-medium">Key / Route</th>
                                <th className="px-4 py-3 font-medium">Status</th>
                                <th className="px-4 py-3 font-medium">Visible</th>
                                <th className="px-4 py-3 font-medium">Order</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {applications.map((app) => (
                                <tr key={app.id}>
                                    <td className="px-4 py-3">
                                        <div className="flex items-center gap-3">
                                            <AppIcon icon={app.icon} size="sm" />
                                            <div>
                                                <div className="font-semibold text-slate-900 dark:text-white">
                                                    {app.name}
                                                </div>
                                                <div className="text-2xs text-slate-500">{app.description}</div>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-4 py-3 font-mono text-2xs text-slate-500">
                                        {app.key}
                                        <div>{app.route}</div>
                                    </td>
                                    <td className="px-4 py-3">
                                        <Select
                                            value={app.status}
                                            onChange={(e) => updateApp(app, { status: e.target.value })}
                                            className="w-44"
                                        >
                                            <option value="active">Active</option>
                                            <option value="coming_soon">Coming Soon</option>
                                            <option value="maintenance">Maintenance</option>
                                            <option value="disabled">Disabled</option>
                                        </Select>
                                    </td>
                                    <td className="px-4 py-3">
                                        <button
                                            type="button"
                                            onClick={() => updateApp(app, { is_visible: !app.is_visible })}
                                            className="cursor-pointer"
                                        >
                                            <Badge variant={app.is_visible ? 'green' : 'default'}>
                                                {app.is_visible ? 'Visible' : 'Hidden'}
                                            </Badge>
                                        </button>
                                    </td>
                                    <td className="px-4 py-3 font-mono text-slate-600">{app.sort_order}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </Card>
            </div>
        </AdminLayout>
    );
}
