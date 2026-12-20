import React, { useState } from 'react';
import { Head, Link, router, useForm } from '@inertiajs/react';
import { File, FileStack, Plus, Send, Trash2 } from 'lucide-react';
import { ClientPortalLayout } from '@/layouts/ClientPortalLayout';
import { PageHeader, SummaryStrip } from '@/components/PageSections';
import { Badge, Button, Card, EmptyState, Input, Label, Modal, Textarea } from '@/components/ui/primitives';

export default function Templates({
    templates,
}: {
    templates: {
        id: string;
        name: string;
        description: string | null;
        default_due_days: number;
        is_system: boolean;
        items: { id: string; name: string; is_required: boolean }[];
    }[];
}) {
    const [open, setOpen] = useState(false);
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
    const form = useForm({
        name: '',
        description: '',
        default_due_days: 7,
        items: [{ name: '', description: '', is_required: true }],
    });

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.post('/app/client-portal/templates', {
            onSuccess: () => {
                form.reset();
                setOpen(false);
            },
        });
    };

    const customCount = templates.filter((tpl) => !tpl.is_system).length;

    return (
        <ClientPortalLayout>
            <Head title="Request Templates" />

            <div className="page-body space-y-6">
                <PageHeader
                    title="Templates"
                    description="Reusable document checklists for onboarding, compliance and accounting."
                    actions={
                        <Button size="lg" onClick={() => setOpen(true)}>
                            <Plus className="h-4 w-4" />
                            New template
                        </Button>
                    }
                />

                <SummaryStrip
                    stats={[
                        { label: 'Templates', value: templates.length },
                        { label: 'Your templates', value: customCount },
                        { label: 'Built-in', value: templates.length - customCount },
                    ]}
                />

                {templates.length === 0 ? (
                    <EmptyState
                        icon={FileStack}
                        title="No templates yet"
                        description="Save a checklist you send often, then start new requests from it."
                        action={
                            <Button onClick={() => setOpen(true)}>
                                <Plus className="h-4 w-4" />
                                New template
                            </Button>
                        }
                    />
                ) : (
                    <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
                        {templates.map((tpl) => (
                            <Card key={tpl.id} className="flex flex-col p-6">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#E3E1E8] bg-[#F7F6F9] text-[#26065D] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                        <FileStack className="h-5 w-5" />
                                    </div>
                                    <Badge variant="default">{tpl.is_system ? 'Built-in' : 'Yours'}</Badge>
                                </div>
                                <h2 className="mt-4 text-xl font-bold text-[#191823] dark:text-white">{tpl.name}</h2>
                                {tpl.description && (
                                    <p className="mt-1 text-sm text-[#5B5966] dark:text-slate-400">{tpl.description}</p>
                                )}
                                <ul className="mt-4 divide-y divide-[#ECEBF0] border-y border-[#ECEBF0] dark:divide-slate-800 dark:border-slate-800">
                                    {tpl.items.map((item) => (
                                        <li key={item.id} className="flex items-center gap-3 py-2.5 text-[15px] text-[#191823] dark:text-slate-200">
                                            <File className="h-4 w-4 shrink-0 text-[#5B5966]" />
                                            <span className="min-w-0 flex-1 truncate">{item.name}</span>
                                            {!item.is_required && <span className="text-xs text-[#5B5966]">Optional</span>}
                                        </li>
                                    ))}
                                </ul>
                                <p className="mt-3 text-sm text-[#5B5966] dark:text-slate-400">
                                    {tpl.items.length} {tpl.items.length === 1 ? 'document' : 'documents'} · due in{' '}
                                    {tpl.default_due_days} {tpl.default_due_days === 1 ? 'day' : 'days'}
                                </p>
                                <div className="mt-auto flex items-center justify-between pt-5">
                                    <Link href={`/app/client-portal/requests?template=${tpl.id}`}>
                                        <Button variant="outline">
                                            <Send className="h-4 w-4" />
                                            Use template
                                        </Button>
                                    </Link>
                                    {!tpl.is_system &&
                                        (confirmDeleteId === tpl.id ? (
                                            <span className="flex items-center gap-2">
                                                <Button size="sm" variant="outline" onClick={() => setConfirmDeleteId(null)}>
                                                    Keep
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="danger"
                                                    onClick={() => router.delete(`/app/client-portal/templates/${tpl.id}`)}
                                                >
                                                    Delete
                                                </Button>
                                            </span>
                                        ) : (
                                            <button
                                                type="button"
                                                aria-label={`Delete ${tpl.name}`}
                                                onClick={() => setConfirmDeleteId(tpl.id)}
                                                className="rounded-[4px] p-2 text-[#5B5966] hover:bg-[#ECEBF0] hover:text-red-600 cursor-pointer dark:hover:bg-slate-800"
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </button>
                                        ))}
                                </div>
                            </Card>
                        ))}
                    </div>
                )}
            </div>

            <Modal open={open} onClose={() => setOpen(false)} title="Create Custom Request Template">
                <form onSubmit={submit} className="space-y-3">
                    <div>
                        <Label htmlFor="tpl-name">Template Name</Label>
                        <Input
                            id="tpl-name"
                            value={form.data.name}
                            onChange={(e) => form.setData('name', e.target.value)}
                            required
                            className="mt-1"
                        />
                    </div>
                    <div>
                        <Label htmlFor="tpl-desc">Description</Label>
                        <Textarea
                            id="tpl-desc"
                            value={form.data.description}
                            onChange={(e) => form.setData('description', e.target.value)}
                            className="mt-1"
                        />
                    </div>
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <Label>Checklist Items</Label>
                            <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                onClick={() =>
                                    form.setData('items', [
                                        ...form.data.items,
                                        { name: '', description: '', is_required: true },
                                    ])
                                }
                            >
                                <Plus className="h-3 w-3" /> Add Item
                            </Button>
                        </div>
                        {form.data.items.map((item, idx) => (
                            <div key={idx} className="flex gap-2">
                                <Input
                                    value={item.name}
                                    onChange={(e) => {
                                        const copy = [...form.data.items];
                                        copy[idx].name = e.target.value;
                                        form.setData('items', copy);
                                    }}
                                    placeholder="Document name"
                                    required
                                />
                                {form.data.items.length > 1 && (
                                    <Button
                                        type="button"
                                        size="icon"
                                        variant="ghost"
                                        onClick={() =>
                                            form.setData(
                                                'items',
                                                form.data.items.filter((_, i) => i !== idx)
                                            )
                                        }
                                    >
                                        <Trash2 className="h-4 w-4 text-slate-400" />
                                    </Button>
                                )}
                            </div>
                        ))}
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                        <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" variant="primary" disabled={form.processing}>
                            Save Template
                        </Button>
                    </div>
                </form>
            </Modal>
        </ClientPortalLayout>
    );
}
