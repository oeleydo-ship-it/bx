import React from 'react';
import { Head, Link, useForm } from '@inertiajs/react';
import { ArrowDown, ArrowLeft, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { AppShellLayout } from '@/layouts/AppShellLayout';
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select, Textarea } from '@/components/ui/primitives';
import { TRIGGER_LABELS, TriggerType } from './shared';

interface StepInput {
    name: string;
    approver_id: number | '';
    due_in_days: number | '';
}

interface ExistingWorkflow {
    id: string;
    name: string;
    description: string | null;
    status: string;
    trigger_type: TriggerType;
    condition_folder_id: string | null;
    condition_extensions: string[] | null;
    steps: { name: string; approver_id: number; due_in_days: number | null }[];
}

const emptyStep = (): StepInput => ({ name: '', approver_id: '', due_in_days: '' });

export default function WorkflowForm({
    workflow,
    approvers,
    folders,
}: {
    workflow: ExistingWorkflow | null;
    approvers: { id: number; name: string; email: string }[];
    folders: { id: string; name: string }[];
}) {
    const form = useForm({
        name: workflow?.name ?? '',
        description: workflow?.description ?? '',
        trigger_type: (workflow?.trigger_type ?? 'manual') as TriggerType,
        condition_folder_id: workflow?.condition_folder_id ?? '',
        extensions_text: (workflow?.condition_extensions ?? []).join(', '),
        steps: workflow?.steps.length
            ? workflow.steps.map((step): StepInput => ({ name: step.name, approver_id: step.approver_id, due_in_days: step.due_in_days ?? '' }))
            : [emptyStep()],
    });
    const errors = form.errors as Record<string, string>;
    const usesDocumentConditions = form.data.trigger_type !== 'request_completed';

    const updateStep = (index: number, changes: Partial<StepInput>) => {
        form.setData('steps', form.data.steps.map((step, i) => (i === index ? { ...step, ...changes } : step)));
    };

    const moveStep = (index: number, direction: -1 | 1) => {
        const steps = [...form.data.steps];
        [steps[index], steps[index + direction]] = [steps[index + direction], steps[index]];
        form.setData('steps', steps);
    };

    const submit = (event: React.FormEvent) => {
        event.preventDefault();
        form.transform(({ extensions_text, ...data }) => ({
            ...data,
            condition_folder_id: usesDocumentConditions ? data.condition_folder_id || null : null,
            condition_extensions: usesDocumentConditions
                ? extensions_text
                      .split(/[\s,]+/)
                      .map((value) => value.replace(/^\./, '').trim().toLowerCase())
                      .filter(Boolean)
                : [],
            steps: data.steps.map((step) => ({ ...step, due_in_days: step.due_in_days === '' ? null : step.due_in_days })),
        }));

        if (workflow) {
            form.put(`/app/workflow-automation/workflows/${workflow.id}`);
        } else {
            form.post('/app/workflow-automation/workflows');
        }
    };

    return (
        <AppShellLayout activeAppKey="workflow-automation">
            <Head title={workflow ? `Edit ${workflow.name}` : 'New workflow'} />
            <form onSubmit={submit} className="page-body mx-auto max-w-3xl space-y-4">
                <div>
                    <Link href="/app/workflow-automation/workflows" className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-blue-700">
                        <ArrowLeft className="h-3.5 w-3.5" /> Workflows
                    </Link>
                    <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                        {workflow ? 'Edit workflow' : 'New workflow'}
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        {workflow
                            ? 'Changes apply to runs started from now on. Runs already in progress keep the steps they started with.'
                            : 'The workflow is saved as a draft. It starts no runs until you activate it.'}
                    </p>
                </div>

                <Card>
                    <CardHeader>
                        <CardTitle className="text-lg">Details</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="name">Name</Label>
                            <Input id="name" value={form.data.name} onChange={(e) => form.setData('name', e.target.value)} placeholder="Contract approval" />
                            {errors.name && <p className="text-xs text-red-600">{errors.name}</p>}
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="description">Description</Label>
                            <Textarea
                                id="description"
                                rows={2}
                                value={form.data.description}
                                onChange={(e) => form.setData('description', e.target.value)}
                                placeholder="What this workflow is for and when to use it"
                            />
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle className="text-lg">How it starts</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="trigger">Trigger</Label>
                            <Select
                                id="trigger"
                                value={form.data.trigger_type}
                                onChange={(e) => form.setData('trigger_type', e.target.value as TriggerType)}
                            >
                                {(Object.keys(TRIGGER_LABELS) as TriggerType[]).map((key) => (
                                    <option key={key} value={key}>
                                        {TRIGGER_LABELS[key]}
                                    </option>
                                ))}
                            </Select>
                            <p className="text-xs text-slate-500">
                                {form.data.trigger_type === 'manual' && 'Someone starts it on a document from the Workflows page.'}
                                {form.data.trigger_type === 'document_uploaded' &&
                                    'Starts for each file uploaded in Documents or through the Client Portal that matches the conditions below. It can also be started manually.'}
                                {form.data.trigger_type === 'request_completed' &&
                                    'Starts once when a Client Portal document request is completed.'}
                            </p>
                        </div>

                        {usesDocumentConditions && (
                            <div className="grid gap-4 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <Label htmlFor="folder">Only documents in folder (optional)</Label>
                                    <Select
                                        id="folder"
                                        value={form.data.condition_folder_id}
                                        onChange={(e) => form.setData('condition_folder_id', e.target.value)}
                                    >
                                        <option value="">Any folder</option>
                                        {folders.map((folder) => (
                                            <option key={folder.id} value={folder.id}>
                                                {folder.name}
                                            </option>
                                        ))}
                                    </Select>
                                    {errors.condition_folder_id && <p className="text-xs text-red-600">{errors.condition_folder_id}</p>}
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="extensions">Only file types (optional)</Label>
                                    <Input
                                        id="extensions"
                                        value={form.data.extensions_text}
                                        onChange={(e) => form.setData('extensions_text', e.target.value)}
                                        placeholder="pdf, docx"
                                    />
                                    {Object.entries(errors)
                                        .filter(([key]) => key.startsWith('condition_extensions'))
                                        .slice(0, 1)
                                        .map(([key, message]) => (
                                            <p key={key} className="text-xs text-red-600">
                                                {message}
                                            </p>
                                        ))}
                                </div>
                            </div>
                        )}
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle className="text-lg">Approval steps</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        <p className="text-xs text-slate-500">
                            Steps run in order. Each approver must approve before the next is asked; a rejection ends the run.
                        </p>
                        {approvers.length === 0 && (
                            <p className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                                No workspace members can approve yet. Approvers need permission to view documents.
                            </p>
                        )}
                        {errors.steps && <p className="text-xs text-red-600">{errors.steps}</p>}

                        {form.data.steps.map((step, index) => (
                            <div key={index} className="rounded-md border border-card-line p-3 dark:border-slate-700">
                                <div className="mb-2 flex items-center justify-between">
                                    <span className="text-xs font-semibold text-slate-500">Step {index + 1}</span>
                                    <div className="flex gap-1">
                                        <Button type="button" size="xs" variant="ghost" disabled={index === 0} onClick={() => moveStep(index, -1)} aria-label="Move step up">
                                            <ArrowUp className="h-3.5 w-3.5" />
                                        </Button>
                                        <Button
                                            type="button"
                                            size="xs"
                                            variant="ghost"
                                            disabled={index === form.data.steps.length - 1}
                                            onClick={() => moveStep(index, 1)}
                                            aria-label="Move step down"
                                        >
                                            <ArrowDown className="h-3.5 w-3.5" />
                                        </Button>
                                        <Button
                                            type="button"
                                            size="xs"
                                            variant="ghost"
                                            disabled={form.data.steps.length === 1}
                                            onClick={() => form.setData('steps', form.data.steps.filter((_, i) => i !== index))}
                                            aria-label="Remove step"
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                    </div>
                                </div>
                                <div className="grid gap-3 sm:grid-cols-[1fr_1fr_110px]">
                                    <div className="space-y-1">
                                        <Input value={step.name} onChange={(e) => updateStep(index, { name: e.target.value })} placeholder="Step name, e.g. Legal review" />
                                        {errors[`steps.${index}.name`] && <p className="text-xs text-red-600">{errors[`steps.${index}.name`]}</p>}
                                    </div>
                                    <div className="space-y-1">
                                        <Select
                                            value={step.approver_id === '' ? '' : String(step.approver_id)}
                                            onChange={(e) => updateStep(index, { approver_id: e.target.value === '' ? '' : Number(e.target.value) })}
                                        >
                                            <option value="">Choose approver</option>
                                            {approvers.map((approver) => (
                                                <option key={approver.id} value={approver.id}>
                                                    {approver.name} ({approver.email})
                                                </option>
                                            ))}
                                        </Select>
                                        {errors[`steps.${index}.approver_id`] && (
                                            <p className="text-xs text-red-600">{errors[`steps.${index}.approver_id`]}</p>
                                        )}
                                    </div>
                                    <div className="space-y-1">
                                        <Input
                                            type="number"
                                            min={1}
                                            max={365}
                                            value={step.due_in_days}
                                            onChange={(e) => updateStep(index, { due_in_days: e.target.value === '' ? '' : Number(e.target.value) })}
                                            placeholder="Due (days)"
                                            aria-label="Due in days"
                                        />
                                        {errors[`steps.${index}.due_in_days`] && (
                                            <p className="text-xs text-red-600">{errors[`steps.${index}.due_in_days`]}</p>
                                        )}
                                    </div>
                                </div>
                            </div>
                        ))}

                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={form.data.steps.length >= 10}
                            onClick={() => form.setData('steps', [...form.data.steps, emptyStep()])}
                        >
                            <Plus className="h-3.5 w-3.5" /> Add step
                        </Button>
                    </CardContent>
                </Card>

                <div className="flex justify-end gap-2">
                    <Link href="/app/workflow-automation/workflows">
                        <Button type="button" variant="outline">
                            Cancel
                        </Button>
                    </Link>
                    <Button type="submit" disabled={form.processing}>
                        {workflow ? 'Save changes' : 'Save as draft'}
                    </Button>
                </div>
            </form>
        </AppShellLayout>
    );
}
