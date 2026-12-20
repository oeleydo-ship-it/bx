import React from 'react';
import { Head, Link } from '@inertiajs/react';
import { ArrowRight, CalendarClock, CheckCircle2, FileText, Inbox } from 'lucide-react';
import { AppShellLayout } from '@/layouts/AppShellLayout';
import { Badge, Button, Card, EmptyState } from '@/components/ui/primitives';
import { formatDate, formatDateTime } from '@/lib/utils';
import { TRIGGER_LABELS, TriggerType, WorkflowTabs } from './shared';

interface QueueStep {
    id: number;
    name: string;
    activated_at: string | null;
    due_at: string | null;
    is_overdue: boolean;
    run: {
        id: string;
        workflow_name: string;
        subject_name: string;
        document_id: string | null;
        document_request_id: string | null;
        trigger: TriggerType;
        created_at: string;
    };
}

export default function WorkflowQueue({ steps }: { steps: QueueStep[] }) {
    return (
        <AppShellLayout activeAppKey="workflow-automation">
            <Head title="My Reviews · Workflow Automation" />
            <div className="page-body space-y-4">
                <div>
                    <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Workflow Automation</h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Approvals waiting for your decision. Each item opens the run, where you can review the document and approve or reject.
                    </p>
                </div>

                <WorkflowTabs active="queue" />

                {steps.length === 0 ? (
                    <EmptyState
                        icon={CheckCircle2}
                        title="Nothing waiting for you"
                        description="When a workflow reaches a step assigned to you, it appears here and in your notifications."
                        action={
                            <Link href="/app/workflow-automation/runs">
                                <Button variant="outline">View all runs</Button>
                            </Link>
                        }
                    />
                ) : (
                    <Card className="divide-y divide-card-rule dark:divide-slate-800">
                        {steps.map((step) => (
                            <Link
                                key={step.id}
                                href={`/app/workflow-automation/runs/${step.run.id}`}
                                className="flex items-center gap-4 px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                            >
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-blue-50 text-blue-600 dark:bg-blue-950/50">
                                    {step.run.document_id ? <FileText className="h-4 w-4" /> : <Inbox className="h-4 w-4" />}
                                </div>
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                        {step.run.subject_name}
                                    </p>
                                    <p className="truncate text-xs text-slate-500">
                                        {step.run.workflow_name} · {step.name} · {TRIGGER_LABELS[step.run.trigger] ?? step.run.trigger}
                                    </p>
                                </div>
                                <div className="hidden text-right sm:block">
                                    {step.due_at ? (
                                        <Badge variant={step.is_overdue ? 'red' : 'default'}>
                                            <CalendarClock className="mr-1 h-3 w-3" />
                                            {step.is_overdue ? 'Overdue · ' : 'Due '}
                                            {formatDate(step.due_at)}
                                        </Badge>
                                    ) : (
                                        <span className="text-xs text-slate-400">No due date</span>
                                    )}
                                    <p className="mt-1 text-2xs text-slate-400">Assigned {formatDateTime(step.activated_at)}</p>
                                </div>
                                <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                            </Link>
                        ))}
                    </Card>
                )}
            </div>
        </AppShellLayout>
    );
}
