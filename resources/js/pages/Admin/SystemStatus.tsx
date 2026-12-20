import { Head, router } from '@inertiajs/react';
import {
    Activity,
    CheckCircle2,
    Database,
    HardDrive,
    RefreshCw,
    Server,
    XCircle,
} from 'lucide-react';
import { Badge, Button, Card, CardContent } from '@/components/ui/primitives';
import { AdminLayout } from '@/layouts/AdminLayout';
import { formatBytes } from '@/lib/utils';

interface SystemStatusProps {
    status: {
        platform_version: string;
        php_version: string;
        laravel_version: string;
        environment: string;
        debug_mode: boolean;
        database: {
            connection: string;
            ok: boolean;
            latency_ms: number | null;
            error: string | null;
        };
        cache: {
            driver: string;
            ok: boolean;
        };
        queue_driver: string;
        session_driver: string;
        disk: {
            free_bytes: number;
            total_bytes: number;
            writable: boolean;
        };
        php_limits: {
            upload_max_filesize: string;
            post_max_size: string;
            memory_limit: string;
            max_execution_time: string;
        };
        extensions: { name: string; loaded: boolean }[];
    };
}

export default function SystemStatus({ status }: SystemStatusProps) {
    const usedBytes = Math.max(0, status.disk.total_bytes - status.disk.free_bytes);
    const usedPct =
        status.disk.total_bytes > 0
            ? Math.round((usedBytes / status.disk.total_bytes) * 100)
            : 0;

    return (
        <AdminLayout>
            <Head title="System Status — Control Panel" />
            <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                            System Status &amp; Diagnostics
                        </h1>
                        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                            Live infrastructure health, database connectivity, disk capacity, and PHP runtime diagnostics.
                        </p>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => router.reload()}>
                        <RefreshCw className="h-3.5 w-3.5" />
                        Refresh Checks
                    </Button>
                </div>

                <div className="grid gap-4 md:grid-cols-3">
                    <Card>
                        <CardContent className="p-5">
                            <div className="flex items-center justify-between">
                                <span className="flex items-center gap-2 text-xs font-semibold uppercase text-slate-500">
                                    <Database className="h-4 w-4" />
                                    Database ({status.database.connection})
                                </span>
                                <Badge variant={status.database.ok ? 'success' : 'red'}>
                                    {status.database.ok ? 'Healthy' : 'Error'}
                                </Badge>
                            </div>
                            <div className="mt-3 text-lg font-bold text-slate-900 dark:text-white">
                                {status.database.ok ? `${status.database.latency_ms} ms` : 'Disconnected'}
                            </div>
                            {status.database.error && (
                                <p className="mt-1 text-xs text-rose-600">{status.database.error}</p>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardContent className="p-5">
                            <div className="flex items-center justify-between">
                                <span className="flex items-center gap-2 text-xs font-semibold uppercase text-slate-500">
                                    <Activity className="h-4 w-4" />
                                    Cache ({status.cache.driver})
                                </span>
                                <Badge variant={status.cache.ok ? 'success' : 'red'}>
                                    {status.cache.ok ? 'Operational' : 'Error'}
                                </Badge>
                            </div>
                            <div className="mt-3 text-sm text-slate-600 dark:text-slate-300">
                                Queue: <strong className="text-slate-900 dark:text-white">{status.queue_driver}</strong>
                                {' · '}
                                Session: <strong className="text-slate-900 dark:text-white">{status.session_driver}</strong>
                            </div>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardContent className="p-5">
                            <div className="flex items-center justify-between">
                                <span className="flex items-center gap-2 text-xs font-semibold uppercase text-slate-500">
                                    <HardDrive className="h-4 w-4" />
                                    Storage Disk
                                </span>
                                <Badge variant={status.disk.writable ? 'success' : 'red'}>
                                    {status.disk.writable ? 'Writable' : 'Read-Only'}
                                </Badge>
                            </div>
                            <div className="mt-3 text-lg font-bold text-slate-900 dark:text-white">
                                {formatBytes(status.disk.free_bytes)} free
                            </div>
                            <div className="mt-1 text-xs text-slate-500">
                                {usedPct}% used of {formatBytes(status.disk.total_bytes)}
                            </div>
                        </CardContent>
                    </Card>
                </div>

                <div className="grid gap-6 md:grid-cols-2">
                    <Card>
                        <CardContent className="space-y-3 p-6">
                            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                                <Server className="h-4 w-4 text-slate-400" />
                                Runtime &amp; PHP Limits
                            </h2>
                            <dl className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
                                <div className="flex justify-between py-2">
                                    <dt className="text-slate-500">Platform Version</dt>
                                    <dd className="font-semibold text-slate-900 dark:text-white">
                                        v{status.platform_version}
                                    </dd>
                                </div>
                                <div className="flex justify-between py-2">
                                    <dt className="text-slate-500">PHP / Laravel</dt>
                                    <dd className="font-semibold text-slate-900 dark:text-white">
                                        {status.php_version} / {status.laravel_version}
                                    </dd>
                                </div>
                                <div className="flex justify-between py-2">
                                    <dt className="text-slate-500">Environment</dt>
                                    <dd className="font-semibold text-slate-900 dark:text-white">
                                        {status.environment} {status.debug_mode ? '(Debug ON)' : ''}
                                    </dd>
                                </div>
                                <div className="flex justify-between py-2">
                                    <dt className="text-slate-500">Upload / POST Max</dt>
                                    <dd className="font-semibold text-slate-900 dark:text-white">
                                        {status.php_limits.upload_max_filesize} / {status.php_limits.post_max_size}
                                    </dd>
                                </div>
                                <div className="flex justify-between py-2">
                                    <dt className="text-slate-500">Memory Limit</dt>
                                    <dd className="font-semibold text-slate-900 dark:text-white">
                                        {status.php_limits.memory_limit}
                                    </dd>
                                </div>
                            </dl>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardContent className="space-y-3 p-6">
                            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                                PHP Extensions
                            </h2>
                            <div className="grid grid-cols-2 gap-2">
                                {status.extensions.map((ext) => (
                                    <div
                                        key={ext.name}
                                        className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                                    >
                                        <span className="font-mono text-slate-700 dark:text-slate-200">
                                            {ext.name}
                                        </span>
                                        {ext.loaded ? (
                                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                                        ) : (
                                            <XCircle className="h-4 w-4 text-rose-500" />
                                        )}
                                    </div>
                                ))}
                            </div>
                        </CardContent>
                    </Card>
                </div>
            </div>
        </AdminLayout>
    );
}
