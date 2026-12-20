import React from 'react';
import { Link } from '@inertiajs/react';
import { Layers } from 'lucide-react';

export function AuthLayout({
    title,
    subtitle,
    children,
}: {
    title: string;
    subtitle?: string;
    children: React.ReactNode;
}) {
    return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12 dark:bg-slate-950">
            <div className="mb-8 flex flex-col items-center text-center">
                <Link href="/" className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
                        <Layers className="h-5 w-5" />
                    </div>
                    <span className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                        BoxDocuments
                    </span>
                </Link>
                <p className="mt-1.5 text-xs font-medium tracking-wide text-slate-500 uppercase dark:text-slate-400">
                    Collect. Organize. Manage. Automate.
                </p>
            </div>

            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-6">
                    <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                        {title}
                    </h1>
                    {subtitle && (
                        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>
                    )}
                </div>
                {children}
            </div>
        </div>
    );
}
