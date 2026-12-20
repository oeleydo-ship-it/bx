import React from 'react';
import { Link } from '@inertiajs/react';
import { Badge } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

export type RunStatus = 'in_progress' | 'approved' | 'rejected' | 'cancelled' | 'failed';
export type StepStatus = 'pending' | 'waiting' | 'approved' | 'rejected' | 'skipped';
export type WorkflowStatus = 'draft' | 'active' | 'paused';
export type TriggerType = 'manual' | 'document_uploaded' | 'request_completed';

export const TRIGGER_LABELS: Record<TriggerType, string> = {
    manual: 'Started manually',
    document_uploaded: 'When a document is uploaded',
    request_completed: 'When a document request completes',
};

const RUN_BADGES: Record<RunStatus, { label: string; variant: 'blue' | 'green' | 'red' | 'default' | 'amber' }> = {
    in_progress: { label: 'In progress', variant: 'blue' },
    approved: { label: 'Approved', variant: 'green' },
    rejected: { label: 'Rejected', variant: 'red' },
    cancelled: { label: 'Cancelled', variant: 'default' },
    failed: { label: 'Needs attention', variant: 'amber' },
};

const WORKFLOW_BADGES: Record<WorkflowStatus, { label: string; variant: 'green' | 'amber' | 'default' }> = {
    draft: { label: 'Draft', variant: 'default' },
    active: { label: 'Active', variant: 'green' },
    paused: { label: 'Paused', variant: 'amber' },
};

export function RunStatusBadge({ status }: { status: RunStatus }) {
    const badge = RUN_BADGES[status] ?? RUN_BADGES.in_progress;

    return <Badge variant={badge.variant}>{badge.label}</Badge>;
}

export function WorkflowStatusBadge({ status }: { status: WorkflowStatus }) {
    const badge = WORKFLOW_BADGES[status] ?? WORKFLOW_BADGES.draft;

    return <Badge variant={badge.variant}>{badge.label}</Badge>;
}

const STEP_DOT: Record<StepStatus, string> = {
    pending: 'bg-slate-200 dark:bg-slate-700',
    waiting: 'bg-blue-600 ring-4 ring-blue-100 dark:ring-blue-950',
    approved: 'bg-emerald-500',
    rejected: 'bg-red-500',
    skipped: 'bg-slate-300 dark:bg-slate-600',
};

/** A compact row of dots, one per step, for list views. */
export function StepProgress({ steps }: { steps: { id: number; name: string; status: StepStatus; approver_name: string }[] }) {
    return (
        <div className="flex items-center gap-1.5">
            {steps.map((step) => (
                <span
                    key={step.id}
                    title={`${step.name} · ${step.approver_name} · ${step.status}`}
                    className={cn('h-2 w-2 rounded-full', STEP_DOT[step.status])}
                />
            ))}
        </div>
    );
}

/** The tabs shared by the three Workflow Automation pages. */
export function WorkflowTabs({ active }: { active: 'queue' | 'runs' | 'workflows' }) {
    const tabs = [
        { key: 'queue', label: 'My reviews', href: '/app/workflow-automation' },
        { key: 'runs', label: 'Runs', href: '/app/workflow-automation/runs' },
        { key: 'workflows', label: 'Workflows', href: '/app/workflow-automation/workflows' },
    ] as const;

    return (
        <div className="flex gap-5 border-b border-card-rule dark:border-slate-800">
            {tabs.map((tab) => (
                <Link
                    key={tab.key}
                    href={tab.href}
                    className={cn(
                        '-mb-px border-b-2 pb-2 text-sm font-medium',
                        active === tab.key
                            ? 'border-blue-600 text-blue-700 dark:text-blue-400'
                            : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    )}
                >
                    {tab.label}
                </Link>
            ))}
        </div>
    );
}
