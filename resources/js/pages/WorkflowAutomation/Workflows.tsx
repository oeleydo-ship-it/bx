import React, { useEffect, useState } from 'react';
import { Head, Link, router, useForm } from '@inertiajs/react';
import { Check, FileText, Folder, Loader2, Pause, Pencil, Play, Plus, Rocket, Search, Workflow as WorkflowIcon } from 'lucide-react';
import { AppShellLayout } from '@/layouts/AppShellLayout';
import { Button, Card, EmptyState, Input, Label, Modal } from '@/components/ui/primitives';
import { cn, formatDate } from '@/lib/utils';
import { TRIGGER_LABELS, TriggerType, WorkflowStatus, WorkflowStatusBadge, WorkflowTabs } from './shared';

interface WorkflowRow {
    id: string;
    name: string;
    description: string | null;
    status: WorkflowStatus;
    trigger_type: TriggerType;
    condition_extensions: string[] | null;
    condition_folder: { id: string; name: string } | null;
    runs_count: number;
    open_runs_count: number;
    steps: { id: number; position: number; name: string; due_in_days: number | null; approver: { id: number; name: string } | null }[];
}

export default function WorkflowList({ workflows, canManage }: { workflows: WorkflowRow[]; canManage: boolean }) {
    const [starting, setStarting] = useState<WorkflowRow | null>(null);

    const changeStatus = (workflow: WorkflowRow, status: 'active' | 'paused') => {
        router.patch(`/app/workflow-automation/workflows/${workflow.id}/status`, { status }, { preserveScroll: true });
    };

    return (
        <AppShellLayout activeAppKey="workflow-automation">
            <Head title="Workflows · Workflow Automation" />
            <div className="page-body space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Workflow Automation</h1>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Approval workflows for this workspace. New workflows start as drafts and only run once activated.
                        </p>
                    </div>
                    {canManage && (
                        <Link href="/app/workflow-automation/workflows/create">
                            <Button>
                                <Plus className="h-4 w-4" />
                                New workflow
                            </Button>
                        </Link>
                    )}
                </div>

                <WorkflowTabs active="workflows" />

                {workflows.length === 0 ? (
                    <EmptyState
                        icon={WorkflowIcon}
                        title="No workflows yet"
                        description={
                            canManage
                                ? 'Create an approval workflow: choose how it starts, then add the people who approve, in order.'
                                : 'A workspace owner or administrator can create approval workflows here.'
                        }
                        action={
                            canManage ? (
                                <Link href="/app/workflow-automation/workflows/create">
                                    <Button>
                                        <Plus className="h-4 w-4" />
                                        New workflow
                                    </Button>
                                </Link>
                            ) : undefined
                        }
                    />
                ) : (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        {workflows.map((workflow) => (
                            <Card key={workflow.id} className="flex flex-col p-5">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <h2 className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">{workflow.name}</h2>
                                        <p className="text-xs text-slate-500">{TRIGGER_LABELS[workflow.trigger_type]}</p>
                                    </div>
                                    <WorkflowStatusBadge status={workflow.status} />
                                </div>

                                {workflow.description && (
                                    <p className="mt-2 line-clamp-2 text-sm text-slate-600 dark:text-slate-300">{workflow.description}</p>
                                )}

                                {(workflow.condition_folder || workflow.condition_extensions?.length) && (
                                    <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-500">
                                        {workflow.condition_folder && (
                                            <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 dark:bg-slate-800">
                                                <Folder className="h-3 w-3" /> {workflow.condition_folder.name}
                                            </span>
                                        )}
                                        {workflow.condition_extensions?.map((extension) => (
                                            <span key={extension} className="rounded bg-slate-100 px-2 py-0.5 uppercase dark:bg-slate-800">
                                                {extension}
                                            </span>
                                        ))}
                                    </div>
                                )}

                                <ol className="mt-4 space-y-1.5">
                                    {workflow.steps.map((step) => (
                                        <li key={step.id} className="flex items-center gap-2 text-sm">
                                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 text-2xs font-semibold text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                                                {step.position}
                                            </span>
                                            <span className="truncate text-slate-800 dark:text-slate-200">{step.name}</span>
                                            <span className="truncate text-xs text-slate-500">
                                                · {step.approver?.name ?? 'Removed user'}
                                                {step.due_in_days ? ` · ${step.due_in_days}d` : ''}
                                            </span>
                                        </li>
                                    ))}
                                </ol>

                                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-card-rule pt-4 dark:border-slate-800">
                                    <Link
                                        href={`/app/workflow-automation/runs`}
                                        className="text-xs text-slate-500 hover:text-blue-700"
                                    >
                                        {workflow.open_runs_count} open · {workflow.runs_count} total runs
                                    </Link>
                                    <div className="flex flex-wrap gap-2">
                                        {workflow.status === 'active' && workflow.trigger_type !== 'request_completed' && (
                                            <Button size="sm" variant="outline" onClick={() => setStarting(workflow)}>
                                                <Rocket className="h-3.5 w-3.5" />
                                                Start on a document
                                            </Button>
                                        )}
                                        {canManage && (
                                            <>
                                                <Link href={`/app/workflow-automation/workflows/${workflow.id}/edit`}>
                                                    <Button size="sm" variant="ghost">
                                                        <Pencil className="h-3.5 w-3.5" />
                                                        Edit
                                                    </Button>
                                                </Link>
                                                {workflow.status === 'active' ? (
                                                    <Button size="sm" variant="secondary" onClick={() => changeStatus(workflow, 'paused')}>
                                                        <Pause className="h-3.5 w-3.5" />
                                                        Pause
                                                    </Button>
                                                ) : (
                                                    <Button size="sm" onClick={() => changeStatus(workflow, 'active')}>
                                                        <Play className="h-3.5 w-3.5" />
                                                        {workflow.status === 'draft' ? 'Activate' : 'Resume'}
                                                    </Button>
                                                )}
                                            </>
                                        )}
                                    </div>
                                </div>
                            </Card>
                        ))}
                    </div>
                )}
            </div>

            {starting && <StartRunModal workflow={starting} onClose={() => setStarting(null)} />}
        </AppShellLayout>
    );
}

function StartRunModal({ workflow, onClose }: { workflow: WorkflowRow; onClose: () => void }) {
    const form = useForm({ document_id: '' });

    const submit = (event: React.FormEvent) => {
        event.preventDefault();
        form.post(`/app/workflow-automation/workflows/${workflow.id}/runs`, { onSuccess: onClose });
    };

    return (
        <Modal
            open
            onClose={onClose}
            title={`Start "${workflow.name}"`}
            description="The first approver is notified in the app. Nothing is emailed or shared outside the workspace."
            footer={
                <div className="flex justify-end gap-2">
                    <Button variant="outline" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button onClick={submit} disabled={!form.data.document_id || form.processing}>
                        Start run
                    </Button>
                </div>
            }
        >
            <form onSubmit={submit} className="space-y-2">
                <Label>Document</Label>
                <DocumentPicker selectedId={form.data.document_id} onSelect={(id) => form.setData('document_id', id)} />
                {form.errors.document_id && <p className="text-xs text-red-600">{form.errors.document_id}</p>}
            </form>
        </Modal>
    );
}

interface PickerDocument {
    id: string;
    name: string;
    extension: string | null;
    updated_at: string | null;
    folder: { id: string; name: string } | null;
}

/** Searches this workspace's documents of any file type through the workflow module's own endpoint. */
function DocumentPicker({ selectedId, onSelect }: { selectedId: string; onSelect: (id: string) => void }) {
    const [query, setQuery] = useState('');
    const [documents, setDocuments] = useState<PickerDocument[]>([]);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        const timer = window.setTimeout(async () => {
            setLoading(true);
            setFailed(false);
            try {
                const params = new URLSearchParams({ limit: '12' });
                if (query.trim() !== '') {
                    params.set('q', query.trim());
                }
                const response = await fetch(`/app/workflow-automation/documents/search?${params}`, {
                    headers: { Accept: 'application/json' },
                    signal: controller.signal,
                });
                if (!response.ok) {
                    throw new Error(String(response.status));
                }
                setDocuments(((await response.json()) as { documents: PickerDocument[] }).documents);
            } catch (error) {
                if ((error as Error).name !== 'AbortError') {
                    setFailed(true);
                }
            } finally {
                setLoading(false);
            }
        }, 250);

        return () => {
            controller.abort();
            window.clearTimeout(timer);
        };
    }, [query]);

    return (
        <div className="space-y-2">
            <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search documents by name" className="pl-9" />
                {loading && <Loader2 className="absolute right-3 top-2.5 h-4 w-4 animate-spin text-blue-600" />}
            </div>
            <div className="max-h-64 divide-y divide-card-rule overflow-y-auto rounded-md border border-card-line dark:divide-slate-800 dark:border-slate-700">
                {failed && <p className="px-3 py-4 text-sm text-red-600">Documents could not be loaded. Try again.</p>}
                {!failed && !loading && documents.length === 0 && (
                    <p className="px-3 py-4 text-sm text-slate-500">
                        {query.trim() ? `No documents match "${query.trim()}".` : 'This workspace has no documents yet.'}
                    </p>
                )}
                {documents.map((document) => (
                    <button
                        key={document.id}
                        type="button"
                        onClick={() => onSelect(document.id)}
                        className={cn(
                            'flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50',
                            selectedId === document.id && 'bg-blue-50 dark:bg-blue-950/40'
                        )}
                    >
                        <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                        <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm text-slate-900 dark:text-slate-100">{document.name}</span>
                            <span className="block truncate text-xs text-slate-500">
                                {document.folder?.name ?? 'No folder'} · {formatDate(document.updated_at)}
                            </span>
                        </span>
                        {selectedId === document.id && <Check className="h-4 w-4 shrink-0 text-blue-600" />}
                    </button>
                ))}
            </div>
        </div>
    );
}
