import { Head, router } from '@inertiajs/react';
import { CheckCircle2, DownloadCloud, History, Lock, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, CardContent } from '@/components/ui/primitives';
import { AdminLayout } from '@/layouts/AdminLayout';
import { formatBytes, formatDateTime } from '@/lib/utils';

interface UpdatesProps {
    currentVersion: string;
    isServerConfigured: boolean;
    lastCheckedAt: string | null;
    availableUpdate: {
        version: string;
        release_date?: string;
        changelog?: string;
        checksum_sha256?: string | null;
    } | null;
    updateHistory: {
        from_version: string;
        to_version: string;
        installed_at: string;
        status: string;
        bytes?: number;
    }[];
}

export default function PlatformUpdates({
    currentVersion,
    isServerConfigured,
    lastCheckedAt,
    availableUpdate,
    updateHistory,
}: UpdatesProps) {
    const [checking, setChecking] = useState(false);
    const [installing, setInstalling] = useState(false);

    const handleCheck = () => {
        setChecking(true);
        router.post('/admin/updates/check', {}, { onFinish: () => setChecking(false) });
    };

    const handleInstall = () => {
        setInstalling(true);
        router.post('/admin/updates/install', {}, { onFinish: () => setInstalling(false) });
    };

    return (
        <AdminLayout>
            <Head title="Platform Version & Updates — Control Panel" />
            <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                            Platform Version &amp; Server Updates
                        </h1>
                        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                            Check and download verified platform updates from the protected update server.
                        </p>
                    </div>
                    <Button variant="primary" size="sm" onClick={handleCheck} disabled={checking}>
                        <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
                        {checking ? 'Checking...' : 'Check for Updates'}
                    </Button>
                </div>

                <Card>
                    <CardContent className="p-6">
                        <div className="flex flex-wrap items-center justify-between gap-4">
                            <div>
                                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                                    Installed Platform Version
                                </div>
                                <div className="mt-1 flex items-center gap-2.5">
                                    <span className="text-2xl font-bold text-slate-900 dark:text-white">
                                        v{currentVersion}
                                    </span>
                                    <Badge variant="success">Active</Badge>
                                </div>
                                {lastCheckedAt && (
                                    <div className="mt-1 text-xs text-slate-500">
                                        Last checked: {formatDateTime(lastCheckedAt)}
                                    </div>
                                )}
                            </div>
                            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
                                <Lock className="h-3.5 w-3.5 text-slate-400" />
                                <span>
                                    Hidden Update Server:{' '}
                                    <strong className="text-slate-900 dark:text-white">
                                        {isServerConfigured ? 'Configured' : 'Not Configured'}
                                    </strong>
                                </span>
                            </div>
                        </div>

                        {availableUpdate ? (
                            <div className="mt-5 rounded-xl border border-purple-200 bg-purple-50/60 p-4 dark:border-purple-800 dark:bg-purple-950/20">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <span className="text-sm font-bold text-slate-900 dark:text-white">
                                                Update Available: v{availableUpdate.version}
                                            </span>
                                            {availableUpdate.release_date && (
                                                <Badge variant="purple">{availableUpdate.release_date}</Badge>
                                            )}
                                        </div>
                                        {availableUpdate.changelog && (
                                            <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300">
                                                {availableUpdate.changelog}
                                            </p>
                                        )}
                                    </div>
                                    <Button
                                        variant="primary"
                                        size="sm"
                                        onClick={handleInstall}
                                        disabled={installing}
                                    >
                                        <DownloadCloud className="h-4 w-4" />
                                        {installing ? 'Downloading...' : 'Download & Install Update'}
                                    </Button>
                                </div>
                            </div>
                        ) : (
                            <div className="mt-5 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
                                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                                No pending update queued. Click &ldquo;Check for Updates&rdquo; to query the platform server.
                            </div>
                        )}
                    </CardContent>
                </Card>

                <Card>
                    <CardContent className="p-6">
                        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                            <History className="h-4 w-4 text-slate-400" />
                            Update History
                        </h2>
                        {updateHistory.length === 0 ? (
                            <p className="mt-3 text-xs text-slate-500">No updates installed yet.</p>
                        ) : (
                            <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                                {updateHistory.map((item, idx) => (
                                    <li key={idx} className="flex items-center justify-between py-2.5">
                                        <div>
                                            <span className="font-semibold text-slate-900 dark:text-white">
                                                v{item.from_version} → v{item.to_version}
                                            </span>
                                            {item.bytes && (
                                                <span className="ml-2 text-slate-400">
                                                    ({formatBytes(item.bytes)})
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <Badge variant="success">{item.status}</Badge>
                                            <span className="text-slate-500">
                                                {formatDateTime(item.installed_at)}
                                            </span>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </CardContent>
                </Card>
            </div>
        </AdminLayout>
    );
}
