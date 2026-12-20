import {
    AlertCircle,
    CheckCircle2,
    CloudUpload,
    FileText,
    Star,
    X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { Badge, Button, Input, Label, Select } from '@/components/ui/primitives';
import type { BuilderField, FormTemplateDesign } from '@/pages/ClientPortal/FormBuilder/types';
import { cn, formatBytes } from '@/lib/utils';

export function isFormFieldVisible(
    field: BuilderField,
    values: Record<string, unknown>
): boolean {
    const logic = field.conditional_logic;
    if (!logic?.enabled || !logic.field_key) {
        return true;
    }

    const targetVal = values[logic.field_key];
    const expected = logic.value ?? '';

    switch (logic.operator) {
        case 'not_equals':
            return String(targetVal ?? '') !== String(expected);
        case 'contains':
            return (
                typeof targetVal === 'string' &&
                targetVal.toLowerCase().includes(String(expected).toLowerCase())
            );
        case 'not_empty':
            return (
                targetVal !== null &&
                targetVal !== undefined &&
                targetVal !== '' &&
                (!Array.isArray(targetVal) || targetVal.length > 0)
            );
        default:
            return Array.isArray(targetVal)
                ? targetVal.includes(expected)
                : String(targetVal ?? '') === String(expected);
    }
}

export function PortalFormRenderer({
    formName,
    formDescription,
    submitButtonLabel = 'Submit Form',
    fields,
    brandColor = '#4F46E5',
    templateDesign = 'classic_card',
    isPreview = false,
    submitting = false,
    errors = {},
    onSubmit,
}: {
    formName: string;
    formDescription?: string | null;
    submitButtonLabel?: string;
    fields: BuilderField[];
    brandColor?: string;
    templateDesign?: FormTemplateDesign;
    isPreview?: boolean;
    submitting?: boolean;
    errors?: Record<string, string>;
    onSubmit?: (values: Record<string, unknown>, files: Record<string, File[]>) => void;
}) {
    const initialValues = useMemo(() => {
        const init: Record<string, unknown> = {};
        for (const f of fields) {
            if (f.type === 'checkbox') {
                init[f.field_key] = [];
            } else if (f.type === 'toggle') {
                init[f.field_key] = f.default_value === 'true';
            } else if (f.type === 'rating') {
                init[f.field_key] = f.default_value ? Number(f.default_value) : 0;
            } else {
                init[f.field_key] = f.default_value ?? '';
            }
        }
        return init;
    }, [fields]);

    const [values, setValues] = useState<Record<string, unknown>>(initialValues);
    const [filesMap, setFilesMap] = useState<Record<string, File[]>>({});
    const [dragOverKey, setDragOverKey] = useState<string | null>(null);
    const [previewSubmitted, setPreviewSubmitted] = useState(false);

    const setValue = (key: string, value: unknown) => {
        setValues((prev) => ({ ...prev, [key]: value }));
    };

    const addFiles = (field: BuilderField, incoming: FileList | File[]) => {
        const list = Array.from(incoming);
        const allowMultiple = field.upload_config?.allow_multiple ?? false;
        const maxFiles = field.upload_config?.max_files ?? 5;

        setFilesMap((prev) => {
            const current = prev[field.field_key] ?? [];
            const next = allowMultiple ? [...current, ...list].slice(0, maxFiles) : list.slice(0, 1);
            return { ...prev, [field.field_key]: next };
        });
    };

    const removeFile = (key: string, idx: number) => {
        setFilesMap((prev) => ({
            ...prev,
            [key]: (prev[key] ?? []).filter((_, i) => i !== idx),
        }));
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (isPreview) {
            setPreviewSubmitted(true);
            setTimeout(() => setPreviewSubmitted(false), 3000);
            return;
        }
        onSubmit?.(values, filesMap);
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-5">
            {(formName || formDescription) && (
                <div
                    className={cn(
                        templateDesign === 'split_header'
                            ? '-mx-6 -mt-6 rounded-t-xl px-6 py-5 text-white'
                            : templateDesign === 'classic_card'
                              ? 'border-b border-slate-200 pb-4 dark:border-slate-800'
                              : 'border-b border-slate-200 pb-4 dark:border-slate-800'
                    )}
                    style={
                        templateDesign === 'split_header'
                            ? { backgroundColor: brandColor }
                            : undefined
                    }
                >
                    <h2
                        className={cn(
                            'text-lg font-bold',
                            templateDesign === 'split_header'
                                ? 'text-white'
                                : 'text-slate-900 dark:text-white'
                        )}
                    >
                        {formName}
                    </h2>
                    {formDescription && (
                        <p
                            className={cn(
                                'mt-1 text-sm',
                                templateDesign === 'split_header'
                                    ? 'text-white/90'
                                    : 'text-slate-500 dark:text-slate-400'
                            )}
                        >
                            {formDescription}
                        </p>
                    )}
                </div>
            )}

            {previewSubmitted && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    Preview mode: form validation &amp; drag-and-drop upload look ready!
                </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {fields.map((field) => {
                    if (!isFormFieldVisible(field, values)) {
                        return null;
                    }

                    const colSpan = field.width === 'half' ? 'md:col-span-1' : 'md:col-span-2';
                    const fieldError =
                        errors[`values.${field.field_key}`] || errors[`files.${field.field_key}`];

                    if (field.type === 'divider') {
                        return (
                            <div key={field.id} className="md:col-span-2 py-1">
                                <hr className="border-slate-200 dark:border-slate-800" />
                            </div>
                        );
                    }

                    if (field.type === 'heading') {
                        return (
                            <div key={field.id} className="md:col-span-2 pt-2">
                                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                                    {field.label}
                                </h3>
                                {field.help_text && (
                                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                        {field.help_text}
                                    </p>
                                )}
                            </div>
                        );
                    }

                    const val = values[field.field_key];
                    const uploadedFiles = filesMap[field.field_key] ?? [];
                    const acceptExts = (field.upload_config?.allowed_extensions ?? [])
                        .map((ext) => (ext.startsWith('.') ? ext : `.${ext}`))
                        .join(',');

                    return (
                        <div
                            key={field.id}
                            className={cn(
                                'space-y-1.5',
                                colSpan,
                                templateDesign === 'boxed_grid' &&
                                    'rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/50'
                            )}
                        >
                            {field.type !== 'toggle' && (
                                <Label className="flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                                    <span>{field.label}</span>
                                    {field.is_required && <span className="text-rose-500">*</span>}
                                </Label>
                            )}

                            {['text', 'email', 'phone', 'url', 'date', 'time'].includes(field.type) && (
                                <Input
                                    type={field.type === 'phone' ? 'tel' : field.type}
                                    value={String(val ?? '')}
                                    placeholder={field.placeholder || undefined}
                                    required={field.is_required}
                                    minLength={field.validation_rules?.min_length ?? undefined}
                                    maxLength={field.validation_rules?.max_length ?? undefined}
                                    onChange={(e) => setValue(field.field_key, e.target.value)}
                                />
                            )}

                            {field.type === 'number' && (
                                <Input
                                    type="number"
                                    value={String(val ?? '')}
                                    placeholder={field.placeholder || undefined}
                                    required={field.is_required}
                                    min={field.validation_rules?.min_value ?? undefined}
                                    max={field.validation_rules?.max_value ?? undefined}
                                    step={field.validation_rules?.step ?? undefined}
                                    onChange={(e) => setValue(field.field_key, e.target.value)}
                                />
                            )}

                            {field.type === 'textarea' && (
                                <textarea
                                    rows={3}
                                    value={String(val ?? '')}
                                    placeholder={field.placeholder || undefined}
                                    required={field.is_required}
                                    minLength={field.validation_rules?.min_length ?? undefined}
                                    maxLength={field.validation_rules?.max_length ?? undefined}
                                    onChange={(e) => setValue(field.field_key, e.target.value)}
                                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-purple-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                                />
                            )}

                            {field.type === 'select' && (
                                <Select
                                    value={String(val ?? '')}
                                    required={field.is_required}
                                    onChange={(e) => setValue(field.field_key, e.target.value)}
                                >
                                    <option value="">
                                        {field.placeholder || 'Select an option...'}
                                    </option>
                                    {(field.options ?? []).map((opt, i) => (
                                        <option key={`${opt.value}-${i}`} value={opt.value}>
                                            {opt.label}
                                        </option>
                                    ))}
                                </Select>
                            )}

                            {field.type === 'radio' && (
                                <div className="space-y-1.5 pt-1">
                                    {(field.options ?? []).map((opt, i) => (
                                        <label
                                            key={`${opt.value}-${i}`}
                                            className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                                        >
                                            <input
                                                type="radio"
                                                name={`radio_${field.field_key}`}
                                                value={opt.value}
                                                checked={val === opt.value}
                                                required={field.is_required}
                                                onChange={() => setValue(field.field_key, opt.value)}
                                                className="accent-purple-600"
                                            />
                                            <span className="text-slate-700 dark:text-slate-200">
                                                {opt.label}
                                            </span>
                                        </label>
                                    ))}
                                </div>
                            )}

                            {field.type === 'checkbox' && (
                                <div className="space-y-1.5 pt-1">
                                    {(field.options ?? []).map((opt, i) => {
                                        const selected = Array.isArray(val) ? val : [];
                                        const checked = selected.includes(opt.value);
                                        return (
                                            <label
                                                key={`${opt.value}-${i}`}
                                                className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    onChange={(e) => {
                                                        const next = e.target.checked
                                                            ? [...selected, opt.value]
                                                            : selected.filter((v) => v !== opt.value);
                                                        setValue(field.field_key, next);
                                                    }}
                                                    className="accent-purple-600"
                                                />
                                                <span className="text-slate-700 dark:text-slate-200">
                                                    {opt.label}
                                                </span>
                                            </label>
                                        );
                                    })}
                                </div>
                            )}

                            {field.type === 'toggle' && (
                                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 dark:border-slate-800">
                                    <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                                        {field.label}
                                        {field.is_required && <span className="ml-1 text-rose-500">*</span>}
                                    </span>
                                    <input
                                        type="checkbox"
                                        checked={Boolean(val)}
                                        required={field.is_required}
                                        onChange={(e) => setValue(field.field_key, e.target.checked)}
                                        className="h-4 w-4 accent-purple-600"
                                    />
                                </label>
                            )}

                            {field.type === 'rating' && (
                                <div className="flex items-center gap-1.5 pt-1">
                                    {[1, 2, 3, 4, 5].map((star) => (
                                        <button
                                            key={star}
                                            type="button"
                                            onClick={() => setValue(field.field_key, star)}
                                            className="rounded p-1 transition hover:scale-110"
                                        >
                                            <Star
                                                className={cn(
                                                    'h-6 w-6',
                                                    Number(val) >= star
                                                        ? 'fill-amber-400 text-amber-400'
                                                        : 'text-slate-300 dark:text-slate-600'
                                                )}
                                            />
                                        </button>
                                    ))}
                                </div>
                            )}

                            {field.type === 'signature' && (
                                <div className="space-y-1.5">
                                    <Input
                                        type="text"
                                        value={String(val ?? '')}
                                        placeholder={field.placeholder || 'Type your full legal name'}
                                        required={field.is_required}
                                        onChange={(e) => setValue(field.field_key, e.target.value)}
                                        className="font-serif text-base italic"
                                    />
                                </div>
                            )}

                            {field.type === 'file_upload' && (
                                <div className="space-y-2">
                                    <label
                                        onDragOver={(e) => {
                                            e.preventDefault();
                                            setDragOverKey(field.field_key);
                                        }}
                                        onDragLeave={() => setDragOverKey(null)}
                                        onDrop={(e) => {
                                            e.preventDefault();
                                            setDragOverKey(null);
                                            if (e.dataTransfer.files?.length) {
                                                addFiles(field, e.dataTransfer.files);
                                            }
                                        }}
                                        className={cn(
                                            'flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition',
                                            dragOverKey === field.field_key
                                                ? 'border-purple-500 bg-purple-50/70 dark:bg-purple-950/30'
                                                : 'border-slate-300 bg-slate-50/60 hover:border-purple-400 dark:border-slate-700 dark:bg-slate-900/50'
                                        )}
                                    >
                                        <CloudUpload className="h-7 w-7 text-purple-500" />
                                        <span className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                                            {field.upload_config?.dropzone_text ||
                                                'Drag & drop files here, or click to browse'}
                                        </span>
                                        <span className="mt-1 text-2xs text-slate-500">
                                            {field.upload_config?.allowed_extensions?.length
                                                ? `Allowed: ${field.upload_config.allowed_extensions
                                                      .map((ext) => `.${ext}`)
                                                      .join(', ')}`
                                                : 'Any file type'}{' '}
                                            · Max {field.upload_config?.max_file_size_mb ?? 25} MB
                                            {field.upload_config?.allow_multiple
                                                ? ` · Up to ${field.upload_config?.max_files ?? 5} files`
                                                : ''}
                                        </span>
                                        <input
                                            type="file"
                                            className="hidden"
                                            accept={acceptExts || undefined}
                                            multiple={Boolean(field.upload_config?.allow_multiple)}
                                            onChange={(e) => {
                                                if (e.target.files?.length) {
                                                    addFiles(field, e.target.files);
                                                }
                                            }}
                                        />
                                    </label>

                                    {uploadedFiles.length > 0 && (
                                        <ul className="space-y-1.5">
                                            {uploadedFiles.map((file, idx) => (
                                                <li
                                                    key={`${file.name}-${idx}`}
                                                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900"
                                                >
                                                    <span className="flex min-w-0 items-center gap-2">
                                                        <FileText className="h-3.5 w-3.5 shrink-0 text-purple-500" />
                                                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                                                            {file.name}
                                                        </span>
                                                        <Badge variant="default">{formatBytes(file.size)}</Badge>
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => removeFile(field.field_key, idx)}
                                                        className="rounded p-1 text-slate-400 hover:text-rose-600"
                                                    >
                                                        <X className="h-3.5 w-3.5" />
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            )}

                            {field.help_text && (
                                <p className="text-2xs text-slate-500 dark:text-slate-400">
                                    {field.help_text}
                                </p>
                            )}

                            {fieldError && (
                                <p className="flex items-center gap-1 text-xs text-rose-600">
                                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                                    {fieldError}
                                </p>
                            )}
                        </div>
                    );
                })}
            </div>

            <div className="pt-2">
                <Button
                    type="submit"
                    variant="primary"
                    disabled={submitting}
                    style={{ backgroundColor: brandColor }}
                    className="w-full sm:w-auto"
                >
                    {submitting ? 'Submitting...' : submitButtonLabel}
                </Button>
            </div>
        </form>
    );
}
