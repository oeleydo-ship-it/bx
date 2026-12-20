import { Head, router } from '@inertiajs/react';
import { Download, FileCode2, RefreshCw, Search, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button, Card, CardContent, Input, Select } from '@/components/ui/primitives';
import { AdminLayout } from '@/layouts/AdminLayout';
import { formatBytes } from '@/lib/utils';

export default function PlatformLogs({
    entries,
    fileSize,
    filters,
}: {
    entries: string[];
    fileSize: number;
    filters: { level: string; search: string };
}) {
    const [level, setLevel] = useState(filters.level || 'ALL');
    const [search, setSearch] = useState(filters.search || '');

    const applyFilter = (nextLevel: string, nextSearch: string) => {
        router.get(
            '/admin/logs',
            { level: nextLevel, search: nextSearch || undefined },
            { preserveState: true, replace: true }
        );
    };

    return (
        <AdminLayout>
            <Head title="Platform Logs — Control Panel" />
            <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                            Platform Application Logs
                        </h1>
                        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                            Inspect recent server logs ({formatBytes(fileSize)} total on disk).
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => applyFilter(level, search)}
                        >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Refresh
                        </Button>
                        <a
                            href="/admin/logs/download"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                            <Download className="h-3.5 w-3.5" />
                            Download
                        </a>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                                if (confirm('Clear laravel.log?')) {
                                    router.delete('/admin/logs');
                                }
                            }}
                        >
                            <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                            Clear
                        </Button>
                    </div>
                </div>

                <Card>
                    <CardContent className="flex flex-wrap items-center gap-3 p-4">
                        <div className="relative min-w-[220px] flex-1">
                            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <Input
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') applyFilter(level, search);
                                }}
                                placeholder="Filter log entries..."
                                className="pl-9"
                            />
                        </div>
                        <Select
                            value={level}
                            onChange={(e) => {
                                setLevel(e.target.value);
                                applyFilter(e.target.value, search);
                            }}
                            className="w-40"
                        >
                            <option value="ALL">All Levels</option>
                            <option value="ERROR">ERROR</option>
                            <option value="WARNING">WARNING</option>
                            <option value="INFO">INFO</option>
                        </Select>
                        <Button variant="outline" size="sm" onClick={() => applyFilter(level, search)}>
                            Apply
                        </Button>
                    </CardContent>
                </Card>

                <Card>
                    <CardContent className="p-0">
                        {entries.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-12 text-center text-xs text-slate-400">
                                <FileCode2 className="mb-2 h-8 w-8 text-slate-300" />
                                No matching log entries found.
                            </div>
                        ) : (
                            <div className="max-h-[65vh] overflow-auto bg-slate-950 p-4 font-mono text-xs text-slate-200">
                                {entries.map((line, idx) => (
                                    <div
                                        key={idx}
                                        className="border-b border-slate-800/70 py-1.5 break-all"
                                    >
                                        {line}
                                    </div>
                                ))}
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>
        </AdminLayout>
    );
}
