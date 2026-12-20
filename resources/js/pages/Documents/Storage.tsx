import React from 'react';
import { Head, Link } from '@inertiajs/react';
import { HardDrive } from 'lucide-react';
import { DocumentsLayout } from '@/layouts/DocumentsLayout';
import { Button, Card, CardContent, CardHeader, CardTitle } from '@/components/ui/primitives';
import { formatBytes } from '@/lib/utils';
import type { UsageSummary } from '@/types';

export default function DocumentsStorage({
    usage,
    activeStorage,
    localBytes,
    externalBytes,
    byType,
    largestDocuments,
}: {
    usage: UsageSummary;
    activeStorage: string;
    localBytes: number;
    externalBytes: number;
    byType: { extension: string; count: number; total_bytes: number }[];
    largestDocuments: { id: string; name: string; size_bytes: number; owner?: { name: string } | null }[];
}) {
    const remaining = usage.storage_limit_bytes - usage.storage_used_bytes;

    return (
        <DocumentsLayout>
            <Head title="Storage Usage" />

            <div className="page-body space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1 className="document-title">Storage Management</h1>
                        <p className="text-xs text-slate-500">
                            All document sources, saved versions and trashed files share your workspace quota.
                        </p>
                    </div>
                    <Link href="/settings/organization/billing">
                        <Button variant="outline" size="sm">Upgrade Storage</Button>
                    </Link>
                </div>

                <Card className="p-6">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60">
                                <HardDrive className="h-5 w-5" />
                            </div>
                            <div>
                                <div className="text-lg font-bold text-slate-900 dark:text-white">
                                    {formatBytes(usage.storage_used_bytes)} used
                                </div>
                                <div className="text-xs text-slate-500">
                                    of {formatBytes(usage.storage_limit_bytes)} ({usage.plan?.name} Plan)
                                </div>
                            </div>
                        </div>
                        <span className="text-sm font-semibold text-blue-600">{usage.storage_percent}%</span>
                    </div>
                    <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                            className="h-full rounded-full bg-blue-600"
                            style={{ width: `${Math.min(100, usage.storage_percent)}%` }}
                        />
                    </div>
                    <dl className="mt-5 grid grid-cols-2 gap-4 border-t pt-4 text-sm lg:grid-cols-4">
                        <div><dt className="text-slate-500">Local storage</dt><dd className="font-semibold">{formatBytes(localBytes)}</dd></div>
                        <div><dt className="text-slate-500">External storage</dt><dd className="font-semibold">{formatBytes(externalBytes)}</dd></div>
                        <div><dt className="text-slate-500">Available</dt><dd className="font-semibold">{formatBytes(Math.max(0, remaining))}</dd></div>
                        <div><dt className="text-slate-500">New files</dt><dd><Link className="document-link" href="/app/documents/settings">{activeStorage} storage</Link></dd></div>
                    </dl>
                    {remaining <= 0 && (
                        <p role="status" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                            Storage limit reached. Permanently delete unused files or upgrade before adding files, copies or versions.
                        </p>
                    )}
                </Card>

                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                    <Card>
                        <CardHeader>
                            <CardTitle>Current files by type</CardTitle>
                        </CardHeader>
                        <CardContent className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
                            {byType.length === 0 ? (
                                <p className="p-5 text-xs text-slate-500">No files stored yet.</p>
                            ) : (
                                byType.map((row) => (
                                    <div key={row.extension} className="flex items-center justify-between px-5 py-3 text-xs">
                                        <span className="font-semibold uppercase text-slate-800 dark:text-slate-200">
                                            .{row.extension || 'other'} ({row.count})
                                        </span>
                                        <span className="text-slate-600 dark:text-slate-400">
                                            {formatBytes(Number(row.total_bytes))}
                                        </span>
                                    </div>
                                ))
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle>Largest Documents</CardTitle>
                        </CardHeader>
                        <CardContent className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
                            {largestDocuments.length === 0 ? (
                                <p className="p-5 text-xs text-slate-500">No documents found.</p>
                            ) : (
                                largestDocuments.map((doc) => (
                                    <div key={doc.id} className="flex items-center justify-between px-5 py-3 text-xs">
                                        <span className="truncate pr-3 font-medium text-slate-900 dark:text-white">
                                            {doc.name}
                                        </span>
                                        <span className="shrink-0 text-slate-500">{formatBytes(doc.size_bytes)}</span>
                                    </div>
                                ))
                            )}
                        </CardContent>
                    </Card>
                </div>
            </div>
        </DocumentsLayout>
    );
}
