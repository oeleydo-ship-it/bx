import { Head, Link, router } from '@inertiajs/react';
import {
    AlignLeft,
    ArrowLeft,
    ArrowUpDown,
    Calendar,
    Check,
    CheckSquare,
    ChevronDown,
    ChevronUp,
    CircleDot,
    Clock,
    CloudUpload,
    Copy,
    ExternalLink,
    Eye,
    FileText,
    Globe,
    GripVertical,
    Hash,
    Heading,
    Link2,
    ListFilter,
    Mail,
    Minus,
    PenTool,
    Phone,
    Plus,
    Save,
    Settings2,
    Sliders,
    Star,
    ToggleLeft,
    Trash2,
} from 'lucide-react';
import React, { useState } from 'react';
import { PortalFormRenderer } from '@/components/PortalFormRenderer';
import { Badge, Button, Card, CardContent, Input, Label, Select } from '@/components/ui/primitives';
import { FormsLayout } from '@/layouts/FormsLayout';
import { cn, formatDateTime } from '@/lib/utils';
import {
    type BuilderField,
    createDefaultField,
    FIELD_CATALOG,
    FORM_TEMPLATE_DESIGNS,
    type FormFieldType,
    type FormTemplateDesign,
    type PortalFormRecord,
} from './types';

const FIELD_ICON_MAP: Record<FormFieldType, React.ReactNode> = {
    text: <FileText className="h-3.5 w-3.5" />,
    textarea: <AlignLeft className="h-3.5 w-3.5" />,
    email: <Mail className="h-3.5 w-3.5" />,
    phone: <Phone className="h-3.5 w-3.5" />,
    number: <Hash className="h-3.5 w-3.5" />,
    url: <Globe className="h-3.5 w-3.5" />,
    date: <Calendar className="h-3.5 w-3.5" />,
    time: <Clock className="h-3.5 w-3.5" />,
    select: <ListFilter className="h-3.5 w-3.5" />,
    radio: <CircleDot className="h-3.5 w-3.5" />,
    checkbox: <CheckSquare className="h-3.5 w-3.5" />,
    toggle: <ToggleLeft className="h-3.5 w-3.5" />,
    rating: <Star className="h-3.5 w-3.5" />,
    file_upload: <CloudUpload className="h-3.5 w-3.5" />,
    signature: <PenTool className="h-3.5 w-3.5" />,
    heading: <Heading className="h-3.5 w-3.5" />,
    divider: <Minus className="h-3.5 w-3.5" />,
};

const EXTENSION_PRESETS: { label: string; exts: string[] }[] = [
    { label: 'PDF Only', exts: ['pdf'] },
    { label: 'Images', exts: ['jpg', 'jpeg', 'png', 'webp'] },
    { label: 'Office Docs', exts: ['pdf', 'doc', 'docx', 'xls', 'xlsx'] },
    { label: 'All Common', exts: ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx', 'xls', 'xlsx', 'csv'] },
];

function normalizeField(raw: Partial<BuilderField>, idx: number): BuilderField {
    const base = createDefaultField((raw.type as FormFieldType) ?? 'text', idx);
    return {
        ...base,
        ...raw,
        id: raw.id ?? base.id,
        field_key: raw.field_key ?? base.field_key,
        label: raw.label ?? base.label,
        placeholder: raw.placeholder ?? '',
        help_text: raw.help_text ?? '',
        default_value: raw.default_value ?? '',
        is_required: Boolean(raw.is_required),
        width: raw.width === 'half' ? 'half' : 'full',
        options: Array.isArray(raw.options) ? raw.options : base.options,
        validation_rules: { ...base.validation_rules, ...(raw.validation_rules ?? {}) },
        upload_config: { ...base.upload_config, ...(raw.upload_config ?? {}) },
        conditional_logic: { ...base.conditional_logic, ...(raw.conditional_logic ?? {}) },
    };
}

interface SubmissionItem {
    id: string;
    submitted_by_name: string | null;
    submitted_by_email: string | null;
    submitted_at: string;
    responses: Record<string, unknown>;
    document_request?: { id: string; title: string } | null;
}

export default function FormBuilderEditor({
    form,
}: {
    form: (PortalFormRecord & { submissions?: SubmissionItem[] }) | null;
}) {
    const [name, setName] = useState(form?.name ?? 'Client Onboarding & Document Form');
    const [description, setDescription] = useState(
        form?.description ?? 'Collect structured client details and drag-and-drop supporting documents.'
    );
    const [status, setStatus] = useState<'draft' | 'published' | 'archived'>(
        form?.status ?? 'published'
    );
    const [submitButtonLabel, setSubmitButtonLabel] = useState(
        form?.submit_button_label ?? 'Submit Form & Documents'
    );
    const [successMessage, setSuccessMessage] = useState(
        form?.success_message ?? 'Thank you! Your form and documents have been received.'
    );
    const [templateDesign, setTemplateDesign] = useState<FormTemplateDesign>(
        form?.settings?.template_design ?? 'classic_card'
    );
    const [accentColor, setAccentColor] = useState<string>(
        form?.settings?.accent_color ?? '#4F46E5'
    );
    const [copiedPublicUrl, setCopiedPublicUrl] = useState(false);

    const [fields, setFields] = useState<BuilderField[]>(() =>
        form?.fields?.length
            ? form.fields.map((f, idx) => normalizeField(f, idx))
            : [
                  createDefaultField('heading', 0),
                  createDefaultField('text', 1),
                  createDefaultField('email', 2),
                  createDefaultField('file_upload', 3),
              ]
    );

    const [selectedFieldId, setSelectedFieldId] = useState<string | null>(
        () => fields[0]?.id ?? null
    );
    const [mode, setMode] = useState<'build' | 'preview' | 'submissions'>('build');
    const [inspectorTab, setInspectorTab] = useState<'field' | 'form'>('field');
    const [saving, setSaving] = useState(false);

    // Drag & Drop state
    const [dragPaletteType, setDragPaletteType] = useState<FormFieldType | null>(null);
    const [dragFieldIndex, setDragFieldIndex] = useState<number | null>(null);
    const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);

    const selectedField = fields.find((f) => f.id === selectedFieldId) ?? null;

    const addFieldAt = (type: FormFieldType, index?: number) => {
        const newField = createDefaultField(type, fields.length);
        setFields((prev) => {
            const next = [...prev];
            if (typeof index === 'number' && index >= 0 && index <= next.length) {
                next.splice(index, 0, newField);
            } else {
                next.push(newField);
            }
            return next;
        });
        setSelectedFieldId(newField.id);
        setInspectorTab('field');
    };

    const updateSelectedField = (patch: Partial<BuilderField>) => {
        if (!selectedField) return;
        setFields((prev) =>
            prev.map((f) => (f.id === selectedField.id ? { ...f, ...patch } : f))
        );
    };

    const moveField = (fromIdx: number, toIdx: number) => {
        if (fromIdx === toIdx || toIdx < 0 || toIdx >= fields.length) return;
        setFields((prev) => {
            const next = [...prev];
            const [moved] = next.splice(fromIdx, 1);
            next.splice(toIdx, 0, moved);
            return next;
        });
    };

    const duplicateField = (idx: number) => {
        const source = fields[idx];
        const copy: BuilderField = {
            ...JSON.parse(JSON.stringify(source)),
            id: `fld_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            field_key: `${source.field_key}_copy`,
            label: `${source.label} (Copy)`,
        };
        setFields((prev) => {
            const next = [...prev];
            next.splice(idx + 1, 0, copy);
            return next;
        });
        setSelectedFieldId(copy.id);
    };

    const removeField = (id: string) => {
        setFields((prev) => {
            const next = prev.filter((f) => f.id !== id);
            if (selectedFieldId === id) {
                setSelectedFieldId(next[0]?.id ?? null);
            }
            return next;
        });
    };

    const handleDropOnIndex = (e: React.DragEvent, targetIndex: number) => {
        e.preventDefault();
        e.stopPropagation();
        if (dragPaletteType) {
            addFieldAt(dragPaletteType, targetIndex);
        } else if (dragFieldIndex !== null && dragFieldIndex !== targetIndex) {
            const adjusted = dragFieldIndex < targetIndex ? targetIndex - 1 : targetIndex;
            moveField(dragFieldIndex, adjusted);
        }
        setDragPaletteType(null);
        setDragFieldIndex(null);
        setDropTargetIndex(null);
    };

    const handleSave = () => {
        setSaving(true);
        const payload = {
            name,
            description,
            status,
            submit_button_label: submitButtonLabel,
            success_message: successMessage,
            is_active: true,
            settings: {
                ...(form?.settings ?? {}),
                template_design: templateDesign,
                accent_color: accentColor,
            },
            fields: fields.map((f) => ({
                field_key: f.field_key,
                type: f.type,
                label: f.label,
                placeholder: f.placeholder,
                help_text: f.help_text,
                default_value: f.default_value,
                is_required: f.is_required,
                width: f.width,
                options: f.options,
                validation_rules: f.validation_rules,
                upload_config: f.upload_config,
                conditional_logic: f.conditional_logic,
            })),
        };

        if (form?.id) {
            router.put(`/app/forms/${form.id}`, payload as never, {
                onFinish: () => setSaving(false),
            });
        } else {
            router.post('/app/forms', payload as never, {
                onFinish: () => setSaving(false),
            });
        }
    };

    const categories: ('Basic Inputs' | 'Choice & Rating' | 'Upload & Layout')[] = [
        'Basic Inputs',
        'Choice & Rating',
        'Upload & Layout',
    ];

    return (
        <FormsLayout collapseSidebar>
            <Head title={`${name} — Form Builder`} />
            <div className="flex h-full flex-col">
                {/* Top Builder Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex min-w-0 items-center gap-3">
                        <Link
                            href="/app/forms/list"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                            <ArrowLeft className="h-3.5 w-3.5" />
                            Forms
                        </Link>
                        <div className="min-w-0">
                            <input
                                type="text"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                className="w-64 truncate border-0 bg-transparent p-0 text-sm font-bold text-slate-900 focus:outline-none focus:ring-0 sm:w-80 dark:text-white"
                                placeholder="Untitled Form"
                            />
                            <div className="flex items-center gap-2 text-2xs text-slate-500">
                                <span>{fields.length} fields</span>
                                <span>·</span>
                                <span className="capitalize">{status}</span>
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
                            <button
                                type="button"
                                onClick={() => setMode('build')}
                                className={cn(
                                    'rounded-md px-3 py-1 text-xs font-medium transition',
                                    mode === 'build'
                                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                                )}
                            >
                                Builder
                            </button>
                            <button
                                type="button"
                                onClick={() => setMode('preview')}
                                className={cn(
                                    'inline-flex items-center gap-1 rounded-md px-3 py-1 text-xs font-medium transition',
                                    mode === 'preview'
                                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                                )}
                            >
                                <Eye className="h-3 w-3" />
                                Live Preview
                            </button>
                            {form && (
                                <button
                                    type="button"
                                    onClick={() => setMode('submissions')}
                                    className={cn(
                                        'rounded-md px-3 py-1 text-xs font-medium transition',
                                        mode === 'submissions'
                                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                                            : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                                    )}
                                >
                                    Submissions ({form.submissions?.length ?? 0})
                                </button>
                            )}
                        </div>

                        <Select
                            value={status}
                            onChange={(e) =>
                                setStatus(e.target.value as 'draft' | 'published' | 'archived')
                            }
                            className="h-8 w-32 text-xs"
                        >
                            <option value="published">Published</option>
                            <option value="draft">Draft</option>
                            <option value="archived">Archived</option>
                        </Select>

                        <Button variant="primary" size="sm" onClick={handleSave} disabled={saving}>
                            <Save className="h-3.5 w-3.5" />
                            {saving ? 'Saving...' : 'Save Form'}
                        </Button>
                    </div>
                </div>

                {mode === 'preview' ? (
                    <div className="flex-1 overflow-y-auto bg-slate-50 p-6 dark:bg-slate-950">
                        <Card
                            className={cn(
                                'mx-auto max-w-3xl',
                                templateDesign === 'classic_card' && 'border-t-4',
                                templateDesign === 'minimal_flat' &&
                                    'border-0 bg-transparent shadow-none'
                            )}
                            style={
                                templateDesign === 'classic_card'
                                    ? { borderTopColor: accentColor }
                                    : undefined
                            }
                        >
                            <CardContent
                                className={cn(templateDesign === 'minimal_flat' ? 'p-0' : 'p-6')}
                            >
                                <PortalFormRenderer
                                    formName={name}
                                    formDescription={description}
                                    submitButtonLabel={submitButtonLabel}
                                    fields={fields}
                                    brandColor={accentColor}
                                    templateDesign={templateDesign}
                                    isPreview
                                />
                            </CardContent>
                        </Card>
                    </div>
                ) : mode === 'submissions' && form ? (
                    <div className="flex-1 overflow-y-auto bg-slate-50 p-6 dark:bg-slate-950">
                        <div className="mx-auto max-w-4xl space-y-4">
                            {(form.submissions ?? []).length === 0 ? (
                                <Card>
                                    <CardContent className="py-12 text-center text-sm text-slate-500">
                                        No client submissions yet. Attach this form to a Document Request in Client Portal to start collecting responses.
                                    </CardContent>
                                </Card>
                            ) : (
                                (form.submissions ?? []).map((sub) => (
                                    <Card key={sub.id}>
                                        <CardContent className="p-5">
                                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                                                <div>
                                                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                                                        {sub.submitted_by_name ?? 'Client'}{' '}
                                                        {sub.submitted_by_email && (
                                                            <span className="font-normal text-slate-500">
                                                                ({sub.submitted_by_email})
                                                            </span>
                                                        )}
                                                    </div>
                                                    {sub.document_request && (
                                                        <Link
                                                            href={`/app/client-portal/requests/${sub.document_request.id}`}
                                                            className="text-xs text-purple-600 underline"
                                                        >
                                                            Request: {sub.document_request.title}
                                                        </Link>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-3">
                                                    <span className="text-xs text-slate-500">
                                                        {formatDateTime(sub.submitted_at)}
                                                    </span>
                                                    <Link
                                                        href={`/app/forms/submissions/${sub.id}`}
                                                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                                                    >
                                                        <ExternalLink className="h-3 w-3" />
                                                        View Details
                                                    </Link>
                                                </div>
                                            </div>
                                            <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                                                {Object.entries(sub.responses ?? {}).map(([key, val]) => (
                                                    <div key={key} className="rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-800/50">
                                                        <dt className="font-medium text-slate-500">{key}</dt>
                                                        <dd className="mt-1 text-slate-900 dark:text-white">
                                                            {Array.isArray(val)
                                                                ? val
                                                                      .map((item) =>
                                                                          typeof item === 'object' && item !== null && 'name' in item
                                                                              ? String((item as { name: string }).name)
                                                                              : String(item)
                                                                      )
                                                                      .join(', ')
                                                                : typeof val === 'boolean'
                                                                ? val
                                                                    ? 'Yes'
                                                                    : 'No'
                                                                : String(val ?? '—')}
                                                        </dd>
                                                    </div>
                                                ))}
                                            </dl>
                                        </CardContent>
                                    </Card>
                                ))
                            )}
                        </div>
                    </div>
                ) : (
                    /* 3-Pane Drag-and-Drop Builder */
                    <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
                        {/* Left Pane: Field Palette */}
                        <aside className="overflow-y-auto border-r border-slate-200 bg-white p-4 lg:col-span-3 dark:border-slate-800 dark:bg-slate-900">
                            <div className="mb-3 flex items-center justify-between">
                                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                                    Field Palette
                                </h2>
                                <span className="text-2xs text-slate-400">Drag or Click</span>
                            </div>
                            <div className="space-y-4">
                                {categories.map((cat) => (
                                    <div key={cat}>
                                        <div className="mb-2 text-2xs font-semibold uppercase tracking-wider text-slate-400">
                                            {cat}
                                        </div>
                                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-1">
                                            {FIELD_CATALOG.filter((item) => item.category === cat).map(
                                                (item) => (
                                                    <button
                                                        key={item.type}
                                                        type="button"
                                                        draggable
                                                        onDragStart={() => {
                                                            setDragPaletteType(item.type);
                                                            setDragFieldIndex(null);
                                                        }}
                                                        onDragEnd={() => {
                                                            setDragPaletteType(null);
                                                            setDropTargetIndex(null);
                                                        }}
                                                        onClick={() => addFieldAt(item.type)}
                                                        className={cn(
                                                            'flex w-full cursor-grab items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition active:cursor-grabbing',
                                                            item.type === 'file_upload'
                                                                ? 'border-purple-200 bg-purple-50/70 hover:border-purple-400 dark:border-purple-800 dark:bg-purple-950/30'
                                                                : 'border-slate-200 bg-white hover:border-purple-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800'
                                                        )}
                                                    >
                                                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                                            {FIELD_ICON_MAP[item.type]}
                                                        </span>
                                                        <span className="min-w-0 flex-1">
                                                            <span className="block truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                                                                {item.label}
                                                            </span>
                                                            <span className="block truncate text-2xs text-slate-500">
                                                                {item.description}
                                                            </span>
                                                        </span>
                                                        <Plus className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                                    </button>
                                                )
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </aside>

                        {/* Center Pane: Drag-and-Drop Canvas */}
                        <main
                            className="overflow-y-auto bg-slate-50 p-6 lg:col-span-5 xl:col-span-6 dark:bg-slate-950"
                            onDragOver={(e) => {
                                e.preventDefault();
                                if (dropTargetIndex === null) {
                                    setDropTargetIndex(fields.length);
                                }
                            }}
                            onDrop={(e) => handleDropOnIndex(e, fields.length)}
                        >
                            <div className="mx-auto max-w-2xl space-y-3">
                                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                                                {name || 'Untitled Form'}
                                            </h3>
                                            <p className="text-xs text-slate-500">{description}</p>
                                        </div>
                                        <Badge variant="purple">
                                            <ArrowUpDown className="h-3 w-3" />
                                            Drag &amp; Drop Canvas
                                        </Badge>
                                    </div>
                                </div>

                                {fields.length === 0 ? (
                                    <div
                                        onDragOver={(e) => e.preventDefault()}
                                        onDrop={(e) => handleDropOnIndex(e, 0)}
                                        className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-purple-300 bg-white/70 p-12 text-center dark:border-purple-800 dark:bg-slate-900/50"
                                    >
                                        <CloudUpload className="h-8 w-8 text-purple-500" />
                                        <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-white">
                                            Drop fields here to build your form
                                        </p>
                                        <p className="mt-1 text-xs text-slate-500">
                                            Drag any field from the left palette or click to add.
                                        </p>
                                    </div>
                                ) : (
                                    <div className="space-y-2.5">
                                        {fields.map((field, idx) => {
                                            const isSelected = field.id === selectedFieldId;
                                            const isDropHere = dropTargetIndex === idx;
                                            return (
                                                <div
                                                    key={field.id}
                                                    draggable
                                                    onDragStart={(e) => {
                                                        e.stopPropagation();
                                                        setDragFieldIndex(idx);
                                                        setDragPaletteType(null);
                                                    }}
                                                    onDragOver={(e) => {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        setDropTargetIndex(idx);
                                                    }}
                                                    onDrop={(e) => handleDropOnIndex(e, idx)}
                                                    onDragEnd={() => {
                                                        setDragFieldIndex(null);
                                                        setDropTargetIndex(null);
                                                    }}
                                                    onClick={() => {
                                                        setSelectedFieldId(field.id);
                                                        setInspectorTab('field');
                                                    }}
                                                    className={cn(
                                                        'group relative cursor-pointer rounded-xl border bg-white p-3.5 transition dark:bg-slate-900',
                                                        isSelected
                                                            ? 'border-purple-500 ring-2 ring-purple-500/20'
                                                            : 'border-slate-200 hover:border-slate-300 dark:border-slate-800',
                                                        isDropHere && 'border-t-4 border-t-purple-500'
                                                    )}
                                                >
                                                    <div className="flex items-start justify-between gap-2">
                                                        <div className="flex min-w-0 items-center gap-2">
                                                            <span
                                                                className="cursor-grab text-slate-400 hover:text-slate-600"
                                                                title="Drag to reorder"
                                                            >
                                                                <GripVertical className="h-4 w-4" />
                                                            </span>
                                                            <span className="flex h-6 w-6 items-center justify-center rounded bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                                                {FIELD_ICON_MAP[field.type]}
                                                            </span>
                                                            <div className="min-w-0">
                                                                <div className="flex items-center gap-1.5">
                                                                    <span className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                                                                        {field.label}
                                                                    </span>
                                                                    {field.is_required && (
                                                                        <span className="text-xs font-bold text-rose-500">
                                                                            *
                                                                        </span>
                                                                    )}
                                                                    <Badge variant="default">
                                                                        {field.type}
                                                                    </Badge>
                                                                    {field.width === 'half' && (
                                                                        <Badge variant="blue">50%</Badge>
                                                                    )}
                                                                    {field.conditional_logic?.enabled && (
                                                                        <Badge variant="purple">Logic</Badge>
                                                                    )}
                                                                </div>
                                                                <div className="text-2xs text-slate-400">
                                                                    key: <code>{field.field_key}</code>
                                                                    {field.type === 'file_upload' && (
                                                                        <span>
                                                                            {' '}
                                                                            · max {field.upload_config.max_file_size_mb}MB
                                                                            {field.upload_config.allow_multiple
                                                                                ? ' · multiple'
                                                                                : ''}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </div>

                                                        <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100">
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    moveField(idx, idx - 1);
                                                                }}
                                                                disabled={idx === 0}
                                                                className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                                                                title="Move up"
                                                            >
                                                                <ChevronUp className="h-3.5 w-3.5" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    moveField(idx, idx + 1);
                                                                }}
                                                                disabled={idx === fields.length - 1}
                                                                className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                                                                title="Move down"
                                                            >
                                                                <ChevronDown className="h-3.5 w-3.5" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    duplicateField(idx);
                                                                }}
                                                                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                                                                title="Duplicate field"
                                                            >
                                                                <Copy className="h-3.5 w-3.5" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    removeField(field.id);
                                                                }}
                                                                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-900/20"
                                                                title="Delete field"
                                                            >
                                                                <Trash2 className="h-3.5 w-3.5" />
                                                            </button>
                                                        </div>
                                                    </div>

                                                    {/* Mini Field Preview inside Canvas Card */}
                                                    {field.type === 'file_upload' && (
                                                        <div className="mt-2.5 flex items-center justify-center gap-2 rounded-lg border border-dashed border-purple-300 bg-purple-50/40 py-2.5 text-2xs text-purple-700 dark:border-purple-800 dark:bg-purple-950/20 dark:text-purple-300">
                                                            <CloudUpload className="h-3.5 w-3.5" />
                                                            {field.upload_config.dropzone_text}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                        <div
                                            onDragOver={(e) => {
                                                e.preventDefault();
                                                setDropTargetIndex(fields.length);
                                            }}
                                            onDrop={(e) => handleDropOnIndex(e, fields.length)}
                                            className={cn(
                                                'rounded-xl border-2 border-dashed py-4 text-center text-xs text-slate-400 transition',
                                                dropTargetIndex === fields.length
                                                    ? 'border-purple-500 bg-purple-50/50 text-purple-600 dark:bg-purple-950/20'
                                                    : 'border-slate-200 dark:border-slate-800'
                                            )}
                                        >
                                            Drop field here to append at bottom
                                        </div>
                                    </div>
                                )}
                            </div>
                        </main>

                        {/* Right Pane: Field Features Inspector */}
                        <aside className="overflow-y-auto border-l border-slate-200 bg-white p-4 lg:col-span-4 xl:col-span-3 dark:border-slate-800 dark:bg-slate-900">
                            <div className="mb-4 flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
                                <button
                                    type="button"
                                    onClick={() => setInspectorTab('field')}
                                    className={cn(
                                        'flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium',
                                        inspectorTab === 'field'
                                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                                            : 'text-slate-500'
                                    )}
                                >
                                    <Sliders className="h-3.5 w-3.5" />
                                    Field Features
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setInspectorTab('form')}
                                    className={cn(
                                        'flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium',
                                        inspectorTab === 'form'
                                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                                            : 'text-slate-500'
                                    )}
                                >
                                    <Settings2 className="h-3.5 w-3.5" />
                                    Form Settings
                                </button>
                            </div>

                            {inspectorTab === 'form' ? (
                                <div className="space-y-4 text-xs">
                                    <div>
                                        <Label>Form Name</Label>
                                        <Input
                                            value={name}
                                            onChange={(e) => setName(e.target.value)}
                                        />
                                    </div>
                                    <div>
                                        <Label>Description</Label>
                                        <textarea
                                            rows={3}
                                            value={description}
                                            onChange={(e) => setDescription(e.target.value)}
                                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                                        />
                                    </div>
                                    <div>
                                        <Label>Submit Button Label</Label>
                                        <Input
                                            value={submitButtonLabel}
                                            onChange={(e) => setSubmitButtonLabel(e.target.value)}
                                        />
                                    </div>
                                    <div>
                                        <Label>Success Confirmation Message</Label>
                                        <textarea
                                            rows={3}
                                            value={successMessage}
                                            onChange={(e) => setSuccessMessage(e.target.value)}
                                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                                        />
                                    </div>

                                    <div className="space-y-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
                                        <h3 className="text-2xs font-bold uppercase tracking-wider text-slate-400">
                                            Form Template Design (Flat)
                                        </h3>
                                        <div className="space-y-1.5">
                                            {FORM_TEMPLATE_DESIGNS.map((tpl) => (
                                                <button
                                                    key={tpl.key}
                                                    type="button"
                                                    onClick={() => setTemplateDesign(tpl.key)}
                                                    className={cn(
                                                        'w-full rounded-lg border p-2.5 text-left transition',
                                                        templateDesign === tpl.key
                                                            ? 'border-purple-600 bg-purple-50/70 dark:bg-purple-950/30'
                                                            : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                                                    )}
                                                >
                                                    <div className="font-semibold text-slate-900 dark:text-white">
                                                        {tpl.label}
                                                    </div>
                                                    <div className="text-2xs text-slate-500">
                                                        {tpl.description}
                                                    </div>
                                                </button>
                                            ))}
                                        </div>
                                        <div>
                                            <Label>Solid Accent Color (No Gradients)</Label>
                                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                                {[
                                                    '#4F46E5',
                                                    '#7C3AED',
                                                    '#0284C7',
                                                    '#059669',
                                                    '#D97706',
                                                    '#DC2626',
                                                    '#0F172A',
                                                ].map((hex) => (
                                                    <button
                                                        key={hex}
                                                        type="button"
                                                        onClick={() => setAccentColor(hex)}
                                                        className={cn(
                                                            'h-6 w-6 rounded-md border-2 transition',
                                                            accentColor === hex
                                                                ? 'border-slate-900 scale-110 dark:border-white'
                                                                : 'border-transparent'
                                                        )}
                                                        style={{ backgroundColor: hex }}
                                                        title={hex}
                                                    />
                                                ))}
                                            </div>
                                        </div>
                                    </div>

                                    {form?.id && (
                                        <div className="space-y-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
                                            <h3 className="text-2xs font-bold uppercase tracking-wider text-slate-400">
                                                Separate Public Form URL
                                            </h3>
                                            {form.is_public_enabled && form.public_token ? (
                                                <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/50">
                                                    <div className="break-all font-mono text-2xs text-slate-700 dark:text-slate-200">
                                                        {`${window.location.origin}/forms/${form.public_token}`}
                                                    </div>
                                                    <div className="flex flex-wrap gap-1.5">
                                                        <Button
                                                            variant="outline"
                                                            size="xs"
                                                            onClick={() => {
                                                                navigator.clipboard.writeText(
                                                                    `${window.location.origin}/forms/${form.public_token}`
                                                                );
                                                                setCopiedPublicUrl(true);
                                                                setTimeout(() => setCopiedPublicUrl(false), 2000);
                                                            }}
                                                        >
                                                            {copiedPublicUrl ? (
                                                                <Check className="h-3 w-3 text-emerald-600" />
                                                            ) : (
                                                                <Copy className="h-3 w-3" />
                                                            )}
                                                            {copiedPublicUrl ? 'Copied' : 'Copy URL'}
                                                        </Button>
                                                        <Button
                                                            variant="outline"
                                                            size="xs"
                                                            onClick={() => {
                                                                const embed = `<iframe src="${window.location.origin}/forms/${form.public_token}" width="100%" height="720" style="border:0;" title="${name}"></iframe>`;
                                                                navigator.clipboard.writeText(embed);
                                                                setCopiedPublicUrl(true);
                                                                setTimeout(() => setCopiedPublicUrl(false), 2000);
                                                            }}
                                                        >
                                                            Copy Embed
                                                        </Button>
                                                        <a
                                                            href={`/forms/${form.public_token}`}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                                                        >
                                                            <ExternalLink className="h-3 w-3" />
                                                            Open
                                                        </a>
                                                        <Button
                                                            variant="ghost"
                                                            size="xs"
                                                            onClick={() =>
                                                                router.post(
                                                                    `/app/forms/${form.id}/public-link`
                                                                )
                                                            }
                                                        >
                                                            Regenerate
                                                        </Button>
                                                        <Button
                                                            variant="ghost"
                                                            size="xs"
                                                            onClick={() =>
                                                                router.delete(
                                                                    `/app/forms/${form.id}/public-link`
                                                                )
                                                            }
                                                        >
                                                            Disable
                                                        </Button>
                                                    </div>
                                                </div>
                                            ) : (
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    className="w-full"
                                                    onClick={() =>
                                                        router.post(
                                                            `/app/forms/${form.id}/public-link`
                                                        )
                                                    }
                                                >
                                                    <Link2 className="h-3.5 w-3.5" />
                                                    Generate Separate Form URL
                                                </Button>
                                            )}
                                        </div>
                                    )}
                                </div>
                            ) : !selectedField ? (
                                <div className="py-12 text-center text-xs text-slate-400">
                                    Select a field on the canvas to configure its properties, validation, upload settings, and conditional logic.
                                </div>
                            ) : (
                                <div className="space-y-5 text-xs">
                                    {/* General Features */}
                                    <div className="space-y-3">
                                        <h3 className="text-2xs font-bold uppercase tracking-wider text-slate-400">
                                            General
                                        </h3>
                                        <div>
                                            <Label>Field Label</Label>
                                            <Input
                                                value={selectedField.label}
                                                onChange={(e) =>
                                                    updateSelectedField({ label: e.target.value })
                                                }
                                            />
                                        </div>
                                        <div>
                                            <Label>Field Key</Label>
                                            <Input
                                                value={selectedField.field_key}
                                                onChange={(e) =>
                                                    updateSelectedField({
                                                        field_key: e.target.value
                                                            .toLowerCase()
                                                            .replace(/[^a-z0-9_]+/g, '_'),
                                                    })
                                                }
                                            />
                                        </div>
                                        {!['heading', 'divider', 'toggle', 'rating', 'file_upload'].includes(
                                            selectedField.type
                                        ) && (
                                            <div>
                                                <Label>Placeholder</Label>
                                                <Input
                                                    value={selectedField.placeholder}
                                                    onChange={(e) =>
                                                        updateSelectedField({
                                                            placeholder: e.target.value,
                                                        })
                                                    }
                                                />
                                            </div>
                                        )}
                                        {selectedField.type !== 'divider' && (
                                            <div>
                                                <Label>Help Text / Instructions</Label>
                                                <Input
                                                    value={selectedField.help_text}
                                                    onChange={(e) =>
                                                        updateSelectedField({
                                                            help_text: e.target.value,
                                                        })
                                                    }
                                                />
                                            </div>
                                        )}
                                        {!['heading', 'divider', 'file_upload'].includes(
                                            selectedField.type
                                        ) && (
                                            <div className="grid grid-cols-2 gap-2">
                                                <div>
                                                    <Label>Column Width</Label>
                                                    <Select
                                                        value={selectedField.width}
                                                        onChange={(e) =>
                                                            updateSelectedField({
                                                                width: e.target.value as 'full' | 'half',
                                                            })
                                                        }
                                                    >
                                                        <option value="full">Full (100%)</option>
                                                        <option value="half">Half (50%)</option>
                                                    </Select>
                                                </div>
                                                <div className="flex items-end pb-2">
                                                    <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                                                        <input
                                                            type="checkbox"
                                                            checked={selectedField.is_required}
                                                            onChange={(e) =>
                                                                updateSelectedField({
                                                                    is_required: e.target.checked,
                                                                })
                                                            }
                                                            className="accent-purple-600"
                                                        />
                                                        Required
                                                    </label>
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    {/* Options for Select / Radio / Checkbox */}
                                    {['select', 'radio', 'checkbox'].includes(selectedField.type) && (
                                        <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                                            <div className="flex items-center justify-between">
                                                <h3 className="text-2xs font-bold uppercase tracking-wider text-slate-400">
                                                    Choices / Options
                                                </h3>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        updateSelectedField({
                                                            options: [
                                                                ...selectedField.options,
                                                                {
                                                                    label: `Option ${selectedField.options.length + 1}`,
                                                                    value: `option_${selectedField.options.length + 1}`,
                                                                },
                                                            ],
                                                        })
                                                    }
                                                    className="inline-flex items-center gap-1 text-2xs font-semibold text-purple-600 hover:underline"
                                                >
                                                    <Plus className="h-3 w-3" /> Add Option
                                                </button>
                                            </div>
                                            <div className="space-y-1.5">
                                                {selectedField.options.map((opt, idx) => (
                                                    <div key={idx} className="flex items-center gap-1.5">
                                                        <Input
                                                            value={opt.label}
                                                            placeholder="Label"
                                                            onChange={(e) => {
                                                                const next = [...selectedField.options];
                                                                next[idx] = {
                                                                    label: e.target.value,
                                                                    value: e.target.value
                                                                        .toLowerCase()
                                                                        .replace(/[^a-z0-9]+/g, '_'),
                                                                };
                                                                updateSelectedField({ options: next });
                                                            }}
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                updateSelectedField({
                                                                    options: selectedField.options.filter(
                                                                        (_, i) => i !== idx
                                                                    ),
                                                                })
                                                            }
                                                            className="rounded p-1 text-slate-400 hover:text-rose-600"
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5" />
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* File Upload Features */}
                                    {selectedField.type === 'file_upload' && (
                                        <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                                            <h3 className="text-2xs font-bold uppercase tracking-wider text-purple-600">
                                                File Upload Settings
                                            </h3>
                                            <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                                                <input
                                                    type="checkbox"
                                                    checked={selectedField.is_required}
                                                    onChange={(e) =>
                                                        updateSelectedField({
                                                            is_required: e.target.checked,
                                                        })
                                                    }
                                                    className="accent-purple-600"
                                                />
                                                Require File Upload
                                            </label>
                                            <div>
                                                <Label>Dropzone Instructions</Label>
                                                <Input
                                                    value={selectedField.upload_config.dropzone_text}
                                                    onChange={(e) =>
                                                        updateSelectedField({
                                                            upload_config: {
                                                                ...selectedField.upload_config,
                                                                dropzone_text: e.target.value,
                                                            },
                                                        })
                                                    }
                                                />
                                            </div>
                                            <div>
                                                <Label>Allowed Extensions (comma-separated)</Label>
                                                <Input
                                                    value={selectedField.upload_config.allowed_extensions.join(
                                                        ', '
                                                    )}
                                                    onChange={(e) =>
                                                        updateSelectedField({
                                                            upload_config: {
                                                                ...selectedField.upload_config,
                                                                allowed_extensions: e.target.value
                                                                    .split(',')
                                                                    .map((s) => s.trim().toLowerCase())
                                                                    .filter(Boolean),
                                                            },
                                                        })
                                                    }
                                                />
                                                <div className="mt-1.5 flex flex-wrap gap-1">
                                                    {EXTENSION_PRESETS.map((preset) => (
                                                        <button
                                                            key={preset.label}
                                                            type="button"
                                                            onClick={() =>
                                                                updateSelectedField({
                                                                    upload_config: {
                                                                        ...selectedField.upload_config,
                                                                        allowed_extensions: preset.exts,
                                                                    },
                                                                })
                                                            }
                                                            className="rounded border border-slate-200 px-1.5 py-0.5 text-2xs text-slate-600 hover:border-purple-400 hover:text-purple-600 dark:border-slate-700 dark:text-slate-300"
                                                        >
                                                            {preset.label}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                            <div className="grid grid-cols-2 gap-2">
                                                <div>
                                                    <Label>Max File Size (MB)</Label>
                                                    <Input
                                                        type="number"
                                                        min={1}
                                                        max={100}
                                                        value={selectedField.upload_config.max_file_size_mb}
                                                        onChange={(e) =>
                                                            updateSelectedField({
                                                                upload_config: {
                                                                    ...selectedField.upload_config,
                                                                    max_file_size_mb:
                                                                        Number(e.target.value) || 25,
                                                                },
                                                            })
                                                        }
                                                    />
                                                </div>
                                                <div>
                                                    <Label>Max Files</Label>
                                                    <Input
                                                        type="number"
                                                        min={1}
                                                        max={20}
                                                        value={selectedField.upload_config.max_files}
                                                        disabled={!selectedField.upload_config.allow_multiple}
                                                        onChange={(e) =>
                                                            updateSelectedField({
                                                                upload_config: {
                                                                    ...selectedField.upload_config,
                                                                    max_files: Number(e.target.value) || 5,
                                                                },
                                                            })
                                                        }
                                                    />
                                                </div>
                                            </div>
                                            <label className="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-200">
                                                <input
                                                    type="checkbox"
                                                    checked={selectedField.upload_config.allow_multiple}
                                                    onChange={(e) =>
                                                        updateSelectedField({
                                                            upload_config: {
                                                                ...selectedField.upload_config,
                                                                allow_multiple: e.target.checked,
                                                            },
                                                        })
                                                    }
                                                    className="accent-purple-600"
                                                />
                                                Allow Multiple Files
                                            </label>
                                            <label className="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-200">
                                                <input
                                                    type="checkbox"
                                                    checked={selectedField.upload_config.save_to_client_folder}
                                                    onChange={(e) =>
                                                        updateSelectedField({
                                                            upload_config: {
                                                                ...selectedField.upload_config,
                                                                save_to_client_folder: e.target.checked,
                                                            },
                                                        })
                                                    }
                                                    className="accent-purple-600"
                                                />
                                                Save to Client Documents Folder
                                            </label>
                                        </div>
                                    )}

                                    {/* Validation Rules */}
                                    {['text', 'textarea', 'number', 'phone', 'url'].includes(
                                        selectedField.type
                                    ) && (
                                        <div className="space-y-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
                                            <h3 className="text-2xs font-bold uppercase tracking-wider text-slate-400">
                                                Validation Rules
                                            </h3>
                                            {selectedField.type === 'number' ? (
                                                <div className="grid grid-cols-3 gap-2">
                                                    <div>
                                                        <Label>Min</Label>
                                                        <Input
                                                            type="number"
                                                            value={selectedField.validation_rules.min_value ?? ''}
                                                            onChange={(e) =>
                                                                updateSelectedField({
                                                                    validation_rules: {
                                                                        ...selectedField.validation_rules,
                                                                        min_value: e.target.value
                                                                            ? Number(e.target.value)
                                                                            : null,
                                                                    },
                                                                })
                                                            }
                                                        />
                                                    </div>
                                                    <div>
                                                        <Label>Max</Label>
                                                        <Input
                                                            type="number"
                                                            value={selectedField.validation_rules.max_value ?? ''}
                                                            onChange={(e) =>
                                                                updateSelectedField({
                                                                    validation_rules: {
                                                                        ...selectedField.validation_rules,
                                                                        max_value: e.target.value
                                                                            ? Number(e.target.value)
                                                                            : null,
                                                                    },
                                                                })
                                                            }
                                                        />
                                                    </div>
                                                    <div>
                                                        <Label>Step</Label>
                                                        <Input
                                                            type="number"
                                                            value={selectedField.validation_rules.step ?? ''}
                                                            onChange={(e) =>
                                                                updateSelectedField({
                                                                    validation_rules: {
                                                                        ...selectedField.validation_rules,
                                                                        step: e.target.value
                                                                            ? Number(e.target.value)
                                                                            : null,
                                                                    },
                                                                })
                                                            }
                                                        />
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className="grid grid-cols-2 gap-2">
                                                    <div>
                                                        <Label>Min Length</Label>
                                                        <Input
                                                            type="number"
                                                            value={selectedField.validation_rules.min_length ?? ''}
                                                            onChange={(e) =>
                                                                updateSelectedField({
                                                                    validation_rules: {
                                                                        ...selectedField.validation_rules,
                                                                        min_length: e.target.value
                                                                            ? Number(e.target.value)
                                                                            : null,
                                                                    },
                                                                })
                                                            }
                                                        />
                                                    </div>
                                                    <div>
                                                        <Label>Max Length</Label>
                                                        <Input
                                                            type="number"
                                                            value={selectedField.validation_rules.max_length ?? ''}
                                                            onChange={(e) =>
                                                                updateSelectedField({
                                                                    validation_rules: {
                                                                        ...selectedField.validation_rules,
                                                                        max_length: e.target.value
                                                                            ? Number(e.target.value)
                                                                            : null,
                                                                    },
                                                                })
                                                            }
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                            <div>
                                                <Label>Regex Pattern (optional)</Label>
                                                <Input
                                                    value={selectedField.validation_rules.pattern ?? ''}
                                                    placeholder="e.g. ^[A-Z0-9-]+$"
                                                    onChange={(e) =>
                                                        updateSelectedField({
                                                            validation_rules: {
                                                                ...selectedField.validation_rules,
                                                                pattern: e.target.value || null,
                                                            },
                                                        })
                                                    }
                                                />
                                            </div>
                                            <div>
                                                <Label>Custom Error Message</Label>
                                                <Input
                                                    value={selectedField.validation_rules.custom_error ?? ''}
                                                    onChange={(e) =>
                                                        updateSelectedField({
                                                            validation_rules: {
                                                                ...selectedField.validation_rules,
                                                                custom_error: e.target.value || null,
                                                            },
                                                        })
                                                    }
                                                />
                                            </div>
                                        </div>
                                    )}

                                    {/* Conditional Logic */}
                                    {selectedField.type !== 'divider' && (
                                        <div className="space-y-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
                                            <label className="flex cursor-pointer items-center justify-between">
                                                <span className="text-2xs font-bold uppercase tracking-wider text-slate-400">
                                                    Conditional Logic
                                                </span>
                                                <input
                                                    type="checkbox"
                                                    checked={selectedField.conditional_logic.enabled}
                                                    onChange={(e) =>
                                                        updateSelectedField({
                                                            conditional_logic: {
                                                                ...selectedField.conditional_logic,
                                                                enabled: e.target.checked,
                                                            },
                                                        })
                                                    }
                                                    className="accent-purple-600"
                                                />
                                            </label>
                                            {selectedField.conditional_logic.enabled && (
                                                <div className="space-y-2 rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800/50">
                                                    <div>
                                                        <Label>Show when field</Label>
                                                        <Select
                                                            value={selectedField.conditional_logic.field_key}
                                                            onChange={(e) =>
                                                                updateSelectedField({
                                                                    conditional_logic: {
                                                                        ...selectedField.conditional_logic,
                                                                        field_key: e.target.value,
                                                                    },
                                                                })
                                                            }
                                                        >
                                                            <option value="">Select field...</option>
                                                            {fields
                                                                .filter(
                                                                    (f) =>
                                                                        f.id !== selectedField.id &&
                                                                        !['heading', 'divider'].includes(f.type)
                                                                )
                                                                .map((f) => (
                                                                    <option key={f.id} value={f.field_key}>
                                                                        {f.label}
                                                                    </option>
                                                                ))}
                                                        </Select>
                                                    </div>
                                                    <div className="grid grid-cols-2 gap-1.5">
                                                        <Select
                                                            value={selectedField.conditional_logic.operator}
                                                            onChange={(e) =>
                                                                updateSelectedField({
                                                                    conditional_logic: {
                                                                        ...selectedField.conditional_logic,
                                                                        operator: e.target.value as
                                                                            | 'equals'
                                                                            | 'not_equals'
                                                                            | 'contains'
                                                                            | 'not_empty',
                                                                    },
                                                                })
                                                            }
                                                        >
                                                            <option value="equals">Equals</option>
                                                            <option value="not_equals">Not Equals</option>
                                                            <option value="contains">Contains</option>
                                                            <option value="not_empty">Is Not Empty</option>
                                                        </Select>
                                                        <Input
                                                            value={selectedField.conditional_logic.value}
                                                            placeholder="Value"
                                                            disabled={
                                                                selectedField.conditional_logic.operator ===
                                                                'not_empty'
                                                            }
                                                            onChange={(e) =>
                                                                updateSelectedField({
                                                                    conditional_logic: {
                                                                        ...selectedField.conditional_logic,
                                                                        value: e.target.value,
                                                                    },
                                                                })
                                                            }
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}
                        </aside>
                    </div>
                )}
            </div>
        </FormsLayout>
    );
}
