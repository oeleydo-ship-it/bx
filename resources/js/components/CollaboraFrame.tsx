import { AlertTriangle, Download, ExternalLink, RefreshCw, Terminal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/primitives';

export interface CollaboraLaunchConfig {
    enabled: boolean;
    reachable: boolean;
    collabora_url: string;
    wopi_src: string;
    action_url: string;
    access_token: string;
    access_token_ttl: number;
    can_write: boolean;
    mode: 'view' | 'edit';
}

interface CollaboraFrameProps {
    config: CollaboraLaunchConfig;
    documentName: string;
    downloadUrl: string;
}

export default function CollaboraFrame({ config, documentName, downloadUrl }: CollaboraFrameProps) {
    const formRef = useRef<HTMLFormElement>(null);
    const [forceLoad, setForceLoad] = useState(false);
    const [loading, setLoading] = useState(true);
    const frameName = 'boxdocuments_collabora_frame';

    const shouldRenderIframe = config.enabled && (config.reachable || forceLoad);

    useEffect(() => {
        if (!shouldRenderIframe) {
            return;
        }
        setLoading(true);
        const timer = window.setTimeout(() => {
            formRef.current?.submit();
        }, 30);
        return () => window.clearTimeout(timer);
    }, [shouldRenderIframe, config.action_url, config.access_token]);

    if (!config.enabled) {
        return (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                    <AlertTriangle className="h-7 w-7" />
                </div>
                <div className="max-w-md space-y-1.5">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                        Collabora Online is disabled
                    </h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                        Set <code className="rounded bg-slate-200 px-1.5 py-0.5 text-xs dark:bg-slate-800">COLLABORA_ENABLED=true</code> and{' '}
                        <code className="rounded bg-slate-200 px-1.5 py-0.5 text-xs dark:bg-slate-800">COLLABORA_URL</code> in your environment to view and edit Office files online.
                    </p>
                </div>
                <a href={downloadUrl}>
                    <Button>
                        <Download className="h-4 w-4" />
                        Download {documentName}
                    </Button>
                </a>
            </div>
        );
    }

    if (!shouldRenderIframe) {
        return (
            <div className="flex flex-1 flex-col items-center justify-center p-6">
                <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-start gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                            <AlertTriangle className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                                Collabora Online server is not reachable
                            </h2>
                            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                                BoxDocuments could not reach{' '}
                                <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                                    {config.collabora_url}/hosting/discovery
                                </code>
                                . Start the Collabora Online Development Edition (CODE) container to view and edit Word, Excel, and PowerPoint files directly in your browser.
                            </p>
                        </div>
                    </div>

                    <div className="mt-4 rounded-xl border border-slate-200 bg-slate-950 p-3.5 text-xs text-slate-200 dark:border-slate-800">
                        <div className="mb-1.5 flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wide text-slate-400">
                            <Terminal className="h-3.5 w-3.5" /> Quick Start with Docker
                        </div>
                        <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-emerald-300">
{`docker compose up -d collabora`}
                        </pre>
                        <p className="mt-2 text-[11px] text-slate-400">
                            Ensure <code className="text-slate-200">COLLABORA_URL=http://localhost:9980</code> and{' '}
                            <code className="text-slate-200">COLLABORA_WOPI_HOST=http://host.docker.internal:8090</code> are set in <code className="text-slate-200">.env</code>.
                        </p>
                    </div>

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <Button
                                variant="primary"
                                size="sm"
                                onClick={() => window.location.reload()}
                            >
                                <RefreshCw className="h-3.5 w-3.5" />
                                Retry Connection
                            </Button>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setForceLoad(true)}
                            >
                                <ExternalLink className="h-3.5 w-3.5" />
                                Try Loading Anyway
                            </Button>
                        </div>
                        <a href={downloadUrl}>
                            <Button variant="ghost" size="sm">
                                <Download className="h-3.5 w-3.5" />
                                Download File
                            </Button>
                        </a>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="relative flex min-h-0 flex-1 flex-col bg-slate-100 dark:bg-slate-950">
            {loading && (
                <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-slate-100/80 dark:bg-slate-950/80">
                    <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-slate-700 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                        Loading {documentName} in Collabora Online...
                    </div>
                </div>
            )}

            <form
                ref={formRef}
                action={config.action_url}
                method="POST"
                target={frameName}
                className="hidden"
            >
                <input type="hidden" name="access_token" value={config.access_token} />
                <input type="hidden" name="access_token_ttl" value={String(config.access_token_ttl)} />
            </form>

            <iframe
                name={frameName}
                title={`Collabora Online - ${documentName}`}
                className="h-full w-full flex-1 border-0 bg-white"
                allow="clipboard-read; clipboard-write; fullscreen"
                allowFullScreen
                onLoad={() => setLoading(false)}
            />
        </div>
    );
}
