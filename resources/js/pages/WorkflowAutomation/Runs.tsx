import React from 'react';
import { Head, Link } from '@inertiajs/react';
import { GitBranch } from 'lucide-react';
import { AppShellLayout } from '@/layouts/AppShellLayout';
import { Button, Card, EmptyState } from '@/components/ui/primitives';
import { cn, formatDateTime } from '@/lib/utils';
import { RunStatus, RunStatusBadge, StepProgress, StepStatus, TRIGGER_LABELS, TriggerType, WorkflowTabs } from './shared';

interface RunRow {
    id: string;
    workflow_name: string;
    subject_name: string;
    trigger: TriggerType;
    status: RunStatus;
    error: string | null;
    created_at: string;
    completed_at: string | null;
    starter: { id: number; name: string } | null;
    steps: { id: number; position: number; name: string; approver_name: string; status: StepStatus }[];
}

const FILTERS: { key: string; label: string }[] = [
    { key: '', label: 'All' },
    { key: 'in_progress', label: 'In progress' },
    { key: 'failed', label: 'Needs attention' },
    { key: 'approved', label: 'Approved' },
    { key: 'rejected', label: 'Rejected' },
    { key: 'cancelled', label: 'Cancelled' },
];

export default function WorkflowRuns({
    runs,
    counts,
    status,
}: {
    runs: RunRow[];
    counts: Record<string, number>;
    status: string;
}) {
    const total = Object.values(counts).reduce((sum, value) => sum + Number(value), 0);

    return (
        <AppShellLayout activeAppKey="workflow-automation">
            <Head title="Runs · Workflow Automation" />
            <div className="page-body space-y-4">
                <div>
                    <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Workflow Automation</h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Every approval run in this workspace, with its current step and outcome.
                    </p>
                </div>

                <WorkflowTabs active="runs" />

                <div className="flex flex-wrap gap-2">
                    {FILTERS.map((filter) => {
                        const count = filter.key === '' ? total : Number(counts[filter.key] ?? 0);
                        return (
                            <Link
                                key={filter.key}
                                href={filter.key ? `/app/workflow-automation/runs?status=${filter.key}` : '/app/workflow-automation/runs'}
                                className={cn(
                                    'rounded-full border px-3 py-1 text-xs font-medium',
                                    status === filter.key
                                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                                        : 'border-card-line text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                                )}
                            >
                                {filter.label} <span className="text-slate-400">{count}</span>
                            </Link>
                        );
                    })}
                </div>

                {runs.length === 0 ? (
                    <EmptyState
                        icon={GitBranch}
                        title={status ? 'No runs with this status' : 'No runs yet'}
                        description="Runs appear when someone starts a workflow on a document, or when an active workflow's trigger fires."
                        action={
                            <Link href="/app/workflow-automation/workflows">
                                <Button variant="outline">Go to workflows</Button>
                            </Link>
                        }
                    />
                ) : (
                    <Card className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead className="border-b border-card-rule text-xs text-slate-500 dark:border-slate-800">
                                <tr>
                                    <th className="px-5 py-3 font-medium">Item</th>
                                    <th className="px-5 py-3 font-medium">Workflow</th>
                                    <th className="px-5 py-3 font-medium">Steps</th>
                                    <th className="px-5 py-3 font-medium">Status</th>
                                    <th className="px-5 py-3 font-medium">Started</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-card-rule dark:divide-slate-800">
                                {runs.map((run) => (
                                    <tr key={run.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                                        <td className="px-5 py-3">
                                            <Link
                                                href={`/app/workflow-automation/runs/${run.id}`}
                                                className="font-medium text-slate-900 hover:text-blue-700 dark:text-slate-100"
                                            >
                                                {run.subject_name}
                                            </Link>
                                            {run.status === 'failed' && run.error && (
                                                <p className="mt-0.5 max-w-md truncate text-xs text-amber-700 dark:text-amber-400">{run.error}</p>
                                            )}
                                        </td>
                                        <td className="px-5 py-3 text-slate-600 dark:text-slate-300">
                                            {run.workflow_name}
                                            <p className="text-xs text-slate-400">{TRIGGER_LABELS[run.trigger] ?? run.trigger}</p>
                                        </td>
                                        <td className="px-5 py-3">
                                            <StepProgress steps={run.steps} />
                                        </td>
                                        <td className="px-5 py-3">
                                            <RunStatusBadge status={run.status} />
                                        </td>
                                        <td className="px-5 py-3 text-xs text-slate-500">
                                            {formatDateTime(run.created_at)}
                                            <p>{run.starter ? `by ${run.starter.name}` : 'by trigger'}</p>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </Card>
                )}
            </div>
        </AppShellLayout>
    );
}
