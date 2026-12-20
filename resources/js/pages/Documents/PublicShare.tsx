import React from 'react';
import { Head, useForm } from '@inertiajs/react';
import { Download, Layers, Lock, ShieldCheck } from 'lucide-react';
import { Button, Card, CardContent, Input, Label } from '@/components/ui/primitives';
import { formatBytes, formatDate } from '@/lib/utils';

export default function PublicShare({
    token,
    requiresPassword,
    organizationName,
    allowDownload,
    expiresAt,
    document,
}: {
    token: string;
    requiresPassword: boolean;
    organizationName: string;
    allowDownload: boolean;
    expiresAt: string | null;
    document: {
        id: string;
        name: string;
        mime_type: string;
        extension: string;
        size_bytes: number;
        is_previewable: boolean;
    } | null;
}) {
    const form = useForm({ password: '' });

    const header = (
        <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#26065D] text-white">
                <Layers className="h-5 w-5" />
            </div>
            <div className="min-w-0">
                <div className="truncate text-sm font-bold text-[#191823] dark:text-white">{organizationName}</div>
                <div className="text-xs text-[#5B5966] dark:text-slate-400">Shared securely via BoxDocuments</div>
            </div>
        </div>
    );

    if (requiresPassword || !document) {
        return (
            <div className="min-h-screen bg-slate-50 px-4 py-10 dark:bg-slate-950">
                <Head title="Shared Document" />
                <div className="mx-auto max-w-md space-y-6">
                    {header}
                    {requiresPassword && (
                        <Card>
                            <CardContent className="p-7">
                                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                                    <Lock className="h-5 w-5" />
                                </div>
                                <h1 className="text-base font-semibold text-slate-900 dark:text-white">
                                    Password Protected Document
                                </h1>
                                <p className="mt-1 text-xs text-slate-500">
                                    Enter the password provided by {organizationName} to view this document.
                                </p>
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        form.post(`/s/${token}/unlock`);
                                    }}
                                    className="mt-4 space-y-3"
                                >
                                    <div>
                                        <Label htmlFor="share-pass">Password</Label>
                                        <Input
                                            id="share-pass"
                                            type="password"
                                            value={form.data.password}
                                            onChange={(e) => form.setData('password', e.target.value)}
                                            required
                                            className="mt-1"
                                        />
                                        {form.errors.password && (
                                            <p className="mt-1 text-xs text-red-600">{form.errors.password}</p>
                                        )}
                                    </div>
                                    <Button type="submit" disabled={form.processing} className="w-full">
                                        Unlock Document
                                    </Button>
                                </form>
                            </CardContent>
                        </Card>
                    )}
                </div>
            </div>
        );
    }

    const isPdf = document.mime_type === 'application/pdf';
    const previewUrl = `/s/${token}/preview${isPdf ? '#view=FitH' : ''}`;

    return (
        <div className="flex h-screen flex-col bg-slate-100 dark:bg-slate-950">
            <Head title={document.name} />

            <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-[#E3E1E8] bg-white px-4 py-3 sm:px-6 dark:border-slate-800 dark:bg-slate-900">
                {header}
                <div className="flex min-w-0 flex-1 items-center justify-end gap-4">
                    <div className="min-w-0 text-right">
                        <h1 className="truncate text-[15px] font-semibold text-[#191823] dark:text-white" title={document.name}>
                            {document.name}
                        </h1>
                        <p className="text-xs text-[#5B5966] dark:text-slate-400">
                            {formatBytes(document.size_bytes)} · {document.extension.toUpperCase()}
                            {expiresAt ? ` · Link expires ${formatDate(expiresAt)}` : ''}
                        </p>
                    </div>
                    {allowDownload && (
                        <a href={`/s/${token}/download`} className="shrink-0">
                            <Button>
                                <Download className="h-4 w-4" />
                                Download
                            </Button>
                        </a>
                    )}
                </div>
            </header>

            <main className="min-h-0 flex-1">
                {document.is_previewable ? (
                    document.mime_type.startsWith('image/') ? (
                        <div className="flex h-full w-full items-center justify-center overflow-auto p-4">
                            <img
                                src={`/s/${token}/preview`}
                                alt={document.name}
                                className="max-h-full max-w-full object-contain shadow-sm"
                            />
                        </div>
                    ) : (
                        <iframe src={previewUrl} title={document.name} className="block h-full w-full border-0 bg-white" />
                    )
                ) : (
                    <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                        <ShieldCheck className="h-10 w-10 text-[#26065D] dark:text-blue-300" />
                        <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
                            A preview isn't available for this file type.
                            {allowDownload ? ' Use Download to open it.' : ''}
                        </p>
                    </div>
                )}
            </main>
        </div>
    );
}
