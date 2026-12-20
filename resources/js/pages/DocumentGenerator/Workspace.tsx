import React, { useMemo, useState } from 'react';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import { Download, ExternalLink, FilePlus, Plus } from 'lucide-react';
import { AppShellLayout } from '@/layouts/AppShellLayout';
import {
    Badge,
    Button,
    Card,
    CardContent,
    CardHeader,
    CardTitle,
    Input,
    Label,
    Modal,
    Select,
    Textarea,
} from '@/components/ui/primitives';
import { cn, formatBytes, formatDateTime } from '@/lib/utils';
import type { PageProps } from '@/types';

interface TemplateRow {
    id: string;
    name: string;
    category: string;
    description: string | null;
    body_content: string;
    variables: string[];
    is_system: boolean;
}

interface GeneratedRow {
    id: string;
    title: string;
    format: string;
    created_at: string;
    document?: { id: string; name: string; size_bytes: number; folder_id: string | null } | null;
    template?: { name: string } | null;
}

export default function DocumentGeneratorWorkspace({
    templates,
    generated,
    clients,
    folders,
}: {
    templates: TemplateRow[];
    generated: GeneratedRow[];
    clients: { id: string; name: string; email: string; company_name: string | null }[];
    folders: { id: string; name: string }[];
}) {
    const { currentOrganization } = usePage<PageProps>().props;
    const [activeTemplate, setActiveTemplate] = useState<TemplateRow | null>(templates[0] || null);
    const [title, setTitle] = useState(templates[0]?.name || '');
    const [format, setFormat] = useState<'pdf' | 'docx'>('pdf');
    const [folderId, setFolderId] = useState('');
    const [clientId, setClientId] = useState('');
    const [fieldValues, setFieldValues] = useState<Record<string, string>>({
        company_name: currentOrganization?.name || '',
        effective_date: new Date().toISOString().split('T')[0],
        invoice_date: new Date().toISOString().split('T')[0],
    });
    const [generating, setGenerating] = useState(false);

    const params = new URLSearchParams(usePage().url.split('?')[1]);
    const showHistoryOnly = params.get('view') === 'history';
    const [tplModalOpen, setTplModalOpen] = useState(params.get('action') === 'new-template');
    const tplForm = useForm({
        name: '',
        category: 'Business',
        description: '',
        body_content: 'Dear {{client_name}},\n\nWelcome to {{company_name}}.\n\nDate: {{effective_date}}',
    });

    const selectTemplate = (tpl: TemplateRow) => {
        setActiveTemplate(tpl);
        setTitle(tpl.name);
    };

    const autofillFromClient = (id: string) => {
        setClientId(id);
        const c = clients.find((x) => x.id === id);
        if (!c) return;
        setFieldValues((prev) => ({
            ...prev,
            client_name: c.name,
            client_company: c.company_name || c.name,
            client_email: c.email,
        }));
    };

    const previewText = useMemo(() => {
        if (!activeTemplate) return '';
        return activeTemplate.body_content.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => {
            return fieldValues[key]?.trim() ? fieldValues[key] : `[${key}]`;
        });
    }, [activeTemplate, fieldValues]);

    const submitGenerate = (e: React.FormEvent) => {
        e.preventDefault();
        if (!activeTemplate) return;
        setGenerating(true);
        router.post(
            '/app/document-generator/generate',
            {
                template_id: activeTemplate.id,
                title,
                format,
                folder_id: folderId || null,
                client_id: clientId || null,
                field_values: fieldValues,
            },
            { onFinish: () => setGenerating(false) }
        );
    };

    return (
        <AppShellLayout activeAppKey="document-generator">
            <Head title="Document Generator" />

            <div className="page-body space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                            <h1 className="text-xl font-bold text-slate-900 dark:text-white">Document Generator</h1>
                            <p className="text-xs text-slate-500">
                                Generate branded PDF and Word (.docx) business documents from dynamic templates.
                            </p>
                        </div>
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setTplModalOpen(true)}
                    >
                        <Plus className="h-4 w-4 text-blue-600" />
                        Create Custom Template
                    </Button>
                </div>

                <div className={cn('grid grid-cols-1 gap-4 lg:grid-cols-12', showHistoryOnly && 'hidden')}>
                    {/* Templates List */}
                    <Card className="lg:col-span-3 h-fit">
                        <CardHeader>
                            <CardTitle>Templates ({templates.length})</CardTitle>
                        </CardHeader>
                        <CardContent className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
                            {templates.map((tpl) => (
                                <button
                                    key={tpl.id}
                                    type="button"
                                    onClick={() => selectTemplate(tpl)}
                                    className={cn(
                                        'flex w-full flex-col items-start px-4 py-3 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer',
                                        activeTemplate?.id === tpl.id && 'bg-blue-50/70 dark:bg-blue-950/40'
                                    )}
                                >
                                    <div className="font-semibold text-slate-900 dark:text-white">{tpl.name}</div>
                                    <div className="mt-1 flex items-center gap-1.5">
                                        <Badge variant="default">{tpl.category}</Badge>
                                        {tpl.is_system && <Badge variant="blue">Built-in</Badge>}
                                    </div>
                                </button>
                            ))}
                        </CardContent>
                    </Card>

                    {/* Merge Fields Form */}
                    <Card className="lg:col-span-5">
                        <CardHeader>
                            <CardTitle>{activeTemplate?.name || 'Select a Template'}</CardTitle>
                        </CardHeader>
                        <CardContent>
                            {activeTemplate && (
                                <form onSubmit={submitGenerate} className="space-y-4">
                                    {clients.length > 0 && (
                                        <div>
                                            <Label>Auto-fill from Client (Optional)</Label>
                                            <Select
                                                value={clientId}
                                                onChange={(e) => autofillFromClient(e.target.value)}
                                                className="mt-1"
                                            >
                                                <option value="">— Choose a client —</option>
                                                {clients.map((c) => (
                                                    <option key={c.id} value={c.id}>
                                                        {c.name} ({c.email})
                                                    </option>
                                                ))}
                                            </Select>
                                        </div>
                                    )}

                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <div>
                                            <Label>Document Title</Label>
                                            <Input
                                                value={title}
                                                onChange={(e) => setTitle(e.target.value)}
                                                required
                                                className="mt-1"
                                            />
                                        </div>
                                        <div>
                                            <Label>Output Format</Label>
                                            <Select
                                                value={format}
                                                onChange={(e) => setFormat(e.target.value as 'pdf' | 'docx')}
                                                className="mt-1"
                                            >
                                                <option value="pdf">PDF Document (.pdf)</option>
                                                <option value="docx">Word Document (.docx)</option>
                                            </Select>
                                        </div>
                                    </div>

                                    <div>
                                        <Label>Save to Documents Folder</Label>
                                        <Select
                                            value={folderId}
                                            onChange={(e) => setFolderId(e.target.value)}
                                            className="mt-1"
                                        >
                                            <option value="">Root (My Files)</option>
                                            {folders.map((f) => (
                                                <option key={f.id} value={f.id}>
                                                    {f.name}
                                                </option>
                                            ))}
                                        </Select>
                                    </div>

                                    <div className="space-y-2.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                                        <Label>Dynamic Merge Fields</Label>
                                        {(activeTemplate.variables || []).map((varKey) => (
                                            <div key={varKey}>
                                                <Label className="capitalize text-2xs text-slate-500">
                                                    {varKey.replace(/_/g, ' ')}
                                                </Label>
                                                <Input
                                                    value={fieldValues[varKey] || ''}
                                                    onChange={(e) =>
                                                        setFieldValues((prev) => ({
                                                            ...prev,
                                                            [varKey]: e.target.value,
                                                        }))
                                                    }
                                                    placeholder={`Enter ${varKey.replace(/_/g, ' ')}...`}
                                                    className="mt-0.5"
                                                />
                                            </div>
                                        ))}
                                    </div>

                                    <Button
                                        type="submit"
                                        disabled={generating}
                                        className="w-full bg-blue-600 text-white hover:bg-blue-700"
                                    >
                                        <FilePlus className="h-4 w-4" />
                                        {generating
                                            ? 'Generating...'
                                            : `Generate ${format.toUpperCase()} & Save to Documents`}
                                    </Button>
                                </form>
                            )}
                        </CardContent>
                    </Card>

                    {/* Live Document Preview */}
                    <Card className="lg:col-span-4">
                        <CardHeader>
                            <CardTitle>Live Preview</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="min-h-[380px] whitespace-pre-wrap rounded-xl border border-slate-200 bg-white p-5 font-serif text-xs leading-relaxed text-slate-800 shadow-inner dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                                <div className="mb-1 font-sans text-2xs font-bold tracking-wider text-blue-600 uppercase">
                                    {currentOrganization?.name}
                                </div>
                                <div className="mb-3 border-b border-slate-200 pb-2 font-sans text-sm font-bold text-slate-900 dark:border-slate-800 dark:text-white">
                                    {title}
                                </div>
                                {previewText}
                            </div>
                        </CardContent>
                    </Card>
                </div>

                {/* Generated Documents History */}
                <Card>
                    <CardHeader>
                        <CardTitle>Recently Generated Documents ({generated.length})</CardTitle>
                    </CardHeader>
                    <CardContent className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
                        {generated.length === 0 ? (
                            <p className="p-5 text-xs text-slate-500">No documents generated yet.</p>
                        ) : (
                            generated.map((row) => (
                                <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs">
                                    <div>
                                        <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                                            <span>{row.title}</span>
                                            <Badge variant="blue">{row.format.toUpperCase()}</Badge>
                                        </div>
                                        <div className="text-2xs text-slate-500">
                                            {row.template?.name} · {formatBytes(row.document?.size_bytes || 0)} ·{' '}
                                            {formatDateTime(row.created_at)}
                                        </div>
                                    </div>
                                    {row.document && (
                                        <div className="flex items-center gap-2">
                                            <a href={`/app/documents/items/${row.document.id}/download`}>
                                                <Button size="xs" variant="outline">
                                                    <Download className="h-3 w-3" /> Download
                                                </Button>
                                            </a>
                                            <Link
                                                href={
                                                    row.document.folder_id
                                                        ? `/app/documents/files?folder=${row.document.folder_id}`
                                                        : '/app/documents/files'
                                                }
                                                className="inline-flex items-center gap-1 text-blue-600 underline"
                                            >
                                                View in Documents <ExternalLink className="h-3 w-3" />
                                            </Link>
                                        </div>
                                    )}
                                </div>
                            ))
                        )}
                    </CardContent>
                </Card>
            </div>

            <Modal
                open={tplModalOpen}
                onClose={() => setTplModalOpen(false)}
                title="Create Custom Document Template"
                description="Use {{variable_name}} placeholders for dynamic merge fields."
            >
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        tplForm.post('/app/document-generator/templates', {
                            onSuccess: () => {
                                tplForm.reset();
                                setTplModalOpen(false);
                            },
                        });
                    }}
                    className="space-y-3"
                >
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <Label>Template Name</Label>
                            <Input
                                value={tplForm.data.name}
                                onChange={(e) => tplForm.setData('name', e.target.value)}
                                required
                                className="mt-1"
                            />
                        </div>
                        <div>
                            <Label>Category</Label>
                            <Input
                                value={tplForm.data.category}
                                onChange={(e) => tplForm.setData('category', e.target.value)}
                                required
                                className="mt-1"
                            />
                        </div>
                    </div>
                    <div>
                        <Label>Template Body (use &#123;&#123;field_name&#125;&#125; for variables)</Label>
                        <Textarea
                            rows={7}
                            value={tplForm.data.body_content}
                            onChange={(e) => tplForm.setData('body_content', e.target.value)}
                            required
                            className="mt-1 font-mono text-xs"
                        />
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setTplModalOpen(false)}>
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={tplForm.processing}
                            className="bg-blue-600 text-white hover:bg-blue-700"
                        >
                            Save Template
                        </Button>
                    </div>
                </form>
            </Modal>
        </AppShellLayout>
    );
}
