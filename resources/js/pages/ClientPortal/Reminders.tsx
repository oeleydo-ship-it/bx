import React from 'react';
import { Head, Link } from '@inertiajs/react';
import { Bell, BellOff } from 'lucide-react';
import { ClientPortalLayout } from '@/layouts/ClientPortalLayout';
import { PageHeader, SummaryStrip, daysLeftLabel } from '@/components/PageSections';
import { Badge, Card } from '@/components/ui/primitives';
import { cn, formatDate, formatDateTime } from '@/lib/utils';

export default function Reminders({
    logs,
    activeRequests,
}: {
    logs: {
        id: string;
        recipient_email: string;
        status: string;
        sent_at: string;
        request: { id: string; title: string; client: { name: string } };
    }[];
    activeRequests: {
        id: string;
        title: string;
        due_date: string | null;
        reminder_enabled: boolean;
        client: { name: string; email: string };
    }[];
}) {
    const enabledCount = activeRequests.filter((r) => r.reminder_enabled).length;

    return (
        <ClientPortalLayout>
            <Head title="Automated Reminders" />

            <div className="page-body space-y-6">
                <PageHeader
                    title="Reminders"
                    description="Clients are reminded 3 days before the due date, on the day, and 3 days after. Reminders stop when a request is completed or cancelled."
                />

                <SummaryStrip
                    stats={[
                        { label: 'Reminders on', value: enabledCount, hint: 'Open requests' },
                        {
                            label: 'Paused',
                            value: activeRequests.length - enabledCount,
                            tone: activeRequests.length - enabledCount > 0 ? 'text-amber-600' : undefined,
                        },
                        { label: 'Recently sent', value: logs.length, hint: 'Latest deliveries' },
                    ]}
                />

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <Card className="p-6 lg:col-span-7">
                        <h2 className="text-2xl font-bold text-[#191823] dark:text-white">Open requests</h2>
                        <p className="mt-1 text-[15px] text-[#5B5966] dark:text-slate-400">
                            Pause or resume reminders from each request.
                        </p>
                        {activeRequests.length === 0 ? (
                            <p className="mt-5 text-sm text-[#5B5966] dark:text-slate-400">No open requests.</p>
                        ) : (
                            <ul className="mt-5 divide-y divide-[#ECEBF0] border-y border-[#ECEBF0] dark:divide-slate-800 dark:border-slate-800">
                                {activeRequests.map((r) => {
                                    const due = daysLeftLabel(r.due_date, false);
                                    return (
                                        <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                                            <div className="flex min-w-0 items-center gap-4">
                                                {r.reminder_enabled ? (
                                                    <Bell className="h-5 w-5 shrink-0 text-[#26065D] dark:text-blue-300" />
                                                ) : (
                                                    <BellOff className="h-5 w-5 shrink-0 text-[#5B5966]" />
                                                )}
                                                <div className="min-w-0">
                                                    <Link
                                                        href={`/app/client-portal/requests/${r.id}`}
                                                        className="text-[15px] font-semibold text-[#191823] hover:text-[#26065D] hover:underline dark:text-white"
                                                    >
                                                        {r.title}
                                                    </Link>
                                                    <div className="text-sm text-[#5B5966] dark:text-slate-400">
                                                        {r.client.name} ·{' '}
                                                        {r.due_date ? `Due ${formatDate(r.due_date)}` : 'No due date'}
                                                        {due && <span className={cn('ml-1 font-medium', due.tone)}>({due.label})</span>}
                                                    </div>
                                                </div>
                                            </div>
                                            <Badge variant={r.reminder_enabled ? 'green' : 'default'}>
                                                {r.reminder_enabled ? 'On' : 'Paused'}
                                            </Badge>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </Card>

                    <Card className="p-6 lg:col-span-5 lg:self-start">
                        <h2 className="text-xl font-bold text-[#191823] dark:text-white">Sent reminders</h2>
                        {logs.length === 0 ? (
                            <p className="mt-4 text-sm text-[#5B5966] dark:text-slate-400">No reminders sent yet.</p>
                        ) : (
                            <ul className="mt-4 divide-y divide-[#ECEBF0] text-sm dark:divide-slate-800">
                                {logs.map((log) => (
                                    <li key={log.id} className="py-3">
                                        <div className="flex items-center justify-between gap-3">
                                            <span className="truncate font-medium text-[#191823] dark:text-white">
                                                {log.request.title}
                                            </span>
                                            <span className="shrink-0 text-xs text-[#5B5966]">{formatDateTime(log.sent_at)}</span>
                                        </div>
                                        <div className="truncate text-[#5B5966] dark:text-slate-400">To {log.recipient_email}</div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Card>
                </div>
            </div>
        </ClientPortalLayout>
    );
}
