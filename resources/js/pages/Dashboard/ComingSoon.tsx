import React from 'react';
import { Head, Link } from '@inertiajs/react';
import { ArrowLeft, CheckCircle2, Wrench } from 'lucide-react';
import { AppShellLayout } from '@/layouts/AppShellLayout';
import { AppIcon } from '@/components/AppIcon';
import { Badge, Button, Card, CardContent } from '@/components/ui/primitives';
import type { ApplicationItem } from '@/types';

export default function ComingSoon({
    application,
    isMaintenance = false,
}: {
    application: ApplicationItem;
    isMaintenance?: boolean;
}) {
    const capabilities = application.metadata?.capabilities ?? [];

    return (
        <AppShellLayout>
            <Head title={application.name} />

            <div className="page-body">
                <Card>
                    <CardContent className="p-8">
                        <div className="flex items-center justify-between">
                            <AppIcon icon={application.icon} size="lg" />
                            <Badge variant={isMaintenance ? 'amber' : 'default'}>
                                {isMaintenance ? (
                                    <>
                                        <Wrench className="h-3 w-3" /> Under Maintenance
                                    </>
                                ) : (
                                    'Coming Soon'
                                )}
                            </Badge>
                        </div>

                        <h1 className="mt-6 text-2xl font-bold text-slate-900 dark:text-white">
                            {application.name}
                        </h1>
                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                            {isMaintenance
                                ? `${application.name} is temporarily unavailable while we perform scheduled maintenance.`
                                : application.description}
                        </p>

                        {capabilities.length > 0 && !isMaintenance && (
                            <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-950/60">
                                <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                    Planned Capabilities
                                </h2>
                                <ul className="mt-3 space-y-2.5">
                                    {capabilities.map((cap, idx) => (
                                        <li
                                            key={idx}
                                            className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300"
                                        >
                                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                                            <span>{cap}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        <div className="mt-8 flex items-center gap-3">
                            <Link href="/dashboard">
                                <Button variant="outline">
                                    <ArrowLeft className="h-4 w-4" />
                                    Back to Applications
                                </Button>
                            </Link>
                        </div>
                    </CardContent>
                </Card>
            </div>
        </AppShellLayout>
    );
}
