import React, { useState } from 'react';
import { Head, Link, router, useForm } from '@inertiajs/react';
import { AlertTriangle, ArrowLeft, Check, ExternalLink, RotateCcw, X } from 'lucide-react';
import { AppShellLayout } from '@/layouts/AppShellLayout';
import { Button, Card, CardContent, CardHeader, CardTitle, Label, Modal, Textarea } from '@/components/ui/primitives';
import { cn, formatDate, formatDateTime } from '@/lib/utils';
import { RunStatus, RunStatusBadge, StepStatus, TRIGGER_LABELS, TriggerType } from './shared';

interface RunDetail {
    id: string;
    workflow_name: string;
    subject_name: string;
    trigger: TriggerType;
    status: RunStatus;
    error: string | null;
    created_at: string;
    completed_at: string | null;
    starter: { id: number; name: string } | null;
    workflow: { id: string; name: string; status: string } | null;
    document: { id: string; name: string; deleted_at: string | null } | null;
    document_request: { id: string; title: string; status: string } | null;
    steps: {
        id: number;
        position: number;
        name: string;
        approver_name: string;
        status: StepStatus;
        due_at: string | null;
        decided_at: string | null;
        comment: string | null;
    }[];
    events: { id: number; action: string; details: Record<string, string> | null; created_at: string; user: { id: number; name: string } | null }[];
}

const EVENT_LABELS: Record<string, string> = {
    'run.started': 'Run started',
    'run.retried': 'Run retried',
    'run.approved': 'Run approved',
    'run.rejected': 'Run rejected',
    'run.cancelled': 'Run cancelled',
    'run.failed': 'Run could not continue',
    'step.assigned': 'Step assigned',
    'step.approved': 'Step approved',
    'step.rejected': 'Step rejected',
};

const STEP_STYLES: Record<StepStatus, { label: string; dot: string }> = {
    pending: { label: 'Not started', dot: 'border-slate-300 bg-white dark:bg-slate-900' },
    waiting: { label: 'Waiting for decision', dot: 'border-blue-600 bg-blue-600' },
    approved: { label: 'Approved', dot: 'border-emerald-500 bg-emerald-500' },
    rejected: { label: 'Rejected', dot: 'border-red-500 bg-red-500' },
    skipped: { label: 'Skipped', dot: 'border-slate-300 bg-slate-300' },
};

export default function WorkflowRunPage({
    run,
    decisionStepId,
    canCancel,
    canRetry,
}: {
    run: RunDetail;
    decisionStepId: number | null;
    canCancel: boolean;
    canRetry: boolean;
}) {
    const [cancelling, setCancelling] = useState(false);
    const decisionStep = run.steps.find((step) => step.id === decisionStepId);

    return (
        <AppShellLayout activeAppKey="workflow-automation">
            <Head title={`${run.subject_name} · ${run.workflow_name}`} />
            <div className="page-body space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                        <Link href="/app/workflow-automation/runs" className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-blue-700">
                            <ArrowLeft className="h-3.5 w-3.5" /> Runs
                        </Link>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                            <h1 className="truncate text-xl font-bold tracking-tight text-slate-900 dark:text-white">{run.subject_name}</h1>
                            <RunStatusBadge status={run.status} />
                        </div>
                        <p className="text-xs text-slate-500">
                            {run.workflow_name} · {TRIGGER_LABELS[run.trigger] ?? run.trigger} ·{' '}
                            {run.starter ? `started by ${run.starter.name}` : 'started by trigger'} on {formatDateTime(run.created_at)}
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {run.document && !run.document.deleted_at && (
                            <a href={`/app/documents/items/${run.document.id}/preview`} target="_blank" rel="noreferrer">
                                <Button variant="outline">
                                    <ExternalLink className="h-4 w-4" /> Open document
                                </Button>
                            </a>
                        )}
                        {run.document_request && (
                            <Link href={`/app/client-portal/requests/${run.document_request.id}`}>
                                <Button variant="outline">
                                    <ExternalLink className="h-4 w-4" /> Open request
                                </Button>
                            </Link>
                        )}
                        {canRetry && (
                            <Button variant="secondary" onClick={() => router.post(`/app/workflow-automation/runs/${run.id}/retry`, {}, { preserveScroll: true })}>
                                <RotateCcw className="h-4 w-4" /> Retry
                            </Button>
                        )}
                        {canCancel && (
                            <Button variant="danger" onClick={() => setCancelling(true)}>
                                Cancel run
                            </Button>
                        )}
                    </div>
                </div>

                {run.status === 'failed' && run.error && (
                    <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        <div>
                            <p className="font-medium">This run stopped and needs attention.</p>
                            <p className="text-xs">{run.error}</p>
                        </div>
                    </div>
                )}
                {run.document?.deleted_at && (
                    <p className="text-xs text-slate-500">The document for this run has been moved to the trash.</p>
                )}

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_360px]">
                    <div className="space-y-4">
                        {decisionStep && <DecisionCard runId={run.id} step={decisionStep} />}

                        <Card>
                            <CardHeader>
                                <CardTitle className="text-lg">Steps</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <ol className="relative space-y-5 border-l border-slate-200 pl-6 dark:border-slate-700">
                                    {run.steps.map((step) => (
                                        <li key={step.id} className="relative">
                                            <span className={cn('absolute -left-[31px] top-1 h-3.5 w-3.5 rounded-full border-2', STEP_STYLES[step.status].dot)} />
                                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                                                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                                    {step.position}. {step.name}
                                                </p>
                                                <span className="text-xs text-slate-500">{STEP_STYLES[step.status].label}</span>
                                            </div>
                                            <p className="text-xs text-slate-500">
                                                {step.approver_name}
                                                {step.due_at && step.status === 'waiting' && ` · due ${formatDate(step.due_at)}`}
                                                {step.decided_at && ` · ${formatDateTime(step.decided_at)}`}
                                            </p>
                                            {step.comment && (
                                                <p className="mt-1.5 rounded bg-slate-50 px-3 py-2 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                                    “{step.comment}”
                                                </p>
                                            )}
                                        </li>
                                    ))}
                                </ol>
                                {run.steps.length === 0 && <p className="text-sm text-slate-500">This run has no steps.</p>}
                            </CardContent>
                        </Card>
                    </div>

                    <Card>
                        <CardHeader>
                            <CardTitle className="text-lg">Audit trail</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <ul className="space-y-3">
                                {run.events.map((event) => (
                                    <li key={event.id} className="text-sm">
                                        <p className="font-medium text-slate-800 dark:text-slate-200">{EVENT_LABELS[event.action] ?? event.action}</p>
                                        <p className="text-xs text-slate-500">
                                            {event.user?.name ?? 'System'} · {formatDateTime(event.created_at)}
                                        </p>
                                        {event.details && Object.keys(event.details).length > 0 && (
                                            <p className="text-xs text-slate-500">
                                                {[event.details.step, event.details.approver, event.details.reason, event.details.error]
                                                    .filter(Boolean)
                                                    .join(' · ')}
                                            </p>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </CardContent>
                    </Card>
                </div>
            </div>

            {cancelling && <CancelModal runId={run.id} onClose={() => setCancelling(false)} />}
        </AppShellLayout>
    );
}

function DecisionCard({ runId, step }: { runId: string; step: RunDetail['steps'][number] }) {
    const form = useForm({ decision: '' as 'approve' | 'reject' | '', comment: '' });

    const decide = (decision: 'approve' | 'reject') => {
        form.transform((data) => ({ ...data, decision }));
        form.post(`/app/workflow-automation/runs/${runId}/steps/${step.id}/decision`, { preserveScroll: true });
    };

    return (
        <Card className="border-blue-200 dark:border-blue-900">
            <CardHeader>
                <CardTitle className="text-lg">Your decision: {step.name}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
                <div className="space-y-1.5">
                    <Label htmlFor="comment">Comment</Label>
                    <Textarea
                        id="comment"
                        rows={3}
                        value={form.data.comment}
                        onChange={(e) => form.setData('comment', e.target.value)}
                        placeholder="Optional when approving, required when rejecting"
                    />
                    {form.errors.comment && <p className="text-xs text-red-600">{form.errors.comment}</p>}
                </div>
                <div className="flex gap-2">
                    <Button onClick={() => decide('approve')} disabled={form.processing}>
                        <Check className="h-4 w-4" /> Approve
                    </Button>
                    <Button variant="danger" onClick={() => decide('reject')} disabled={form.processing}>
                        <X className="h-4 w-4" /> Reject
                    </Button>
                </div>
            </CardContent>
        </Card>
    );
}

function CancelModal({ runId, onClose }: { runId: string; onClose: () => void }) {
    const form = useForm({ reason: '' });

    return (
        <Modal
            open
            onClose={onClose}
            title="Cancel this run?"
            description="Remaining steps are skipped and approvers can no longer decide. The history is kept."
            footer={
                <div className="flex justify-end gap-2">
                    <Button variant="outline" onClick={onClose}>
                        Keep run
                    </Button>
                    <Button
                        variant="danger"
                        disabled={form.processing}
                        onClick={() => form.post(`/app/workflow-automation/runs/${runId}/cancel`, { onSuccess: onClose, preserveScroll: true })}
                    >
                        Cancel run
                    </Button>
                </div>
            }
        >
            <Label htmlFor="reason">Reason (optional)</Label>
            <Textarea id="reason" rows={2} value={form.data.reason} onChange={(e) => form.setData('reason', e.target.value)} />
        </Modal>
    );
}
