import React, { useMemo, useState } from 'react';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import {
    AlertCircle,
    ArrowLeft,
    ArrowRight,
    Calendar,
    Check,
    CheckCircle2,
    Clock,
    CloudUpload,
    FileCheck2,
    FileText,
    Layers,
    ShieldCheck,
    Sparkles,
    Upload,
} from 'lucide-react';
import { Badge, Button, Card, CardContent, Input, Label } from '@/components/ui/primitives';
import { PortalFormRenderer } from '@/components/PortalFormRenderer';
import type { BuilderField } from '@/pages/ClientPortal/FormBuilder/types';
import { cn, formatBytes, formatDate } from '@/lib/utils';
import type { PageProps } from '@/types';

export type PortalThemeKey = 'step_by_step' | 'split_sidebar' | 'card_grid' | 'classic_checklist';

interface PortalItem {
    id: string;
    name: string;
    description: string | null;
    is_required: boolean;
    status: string;
    submissions: {
        id: string;
        version_number: number;
        status: string;
        document: { name: string; size_bytes: number };
        reviews: { decision: string; notes: string | null }[];
    }[];
}

export default function ExternalPortalUpload({
    token,
    requiresOtp,
    brandColor = '#7C3AED',
    portalTheme = 'step_by_step',
    organization,
    client,
    documentRequest,
}: {
    token: string;
    requiresOtp: boolean;
    brandColor?: string;
    portalTheme?: PortalThemeKey;
    organization: { id: string; name: string };
    client: { name: string; email: string };
    documentRequest: {
        id: string;
        title: string;
        description?: string | null;
        status: string;
        due_date?: string | null;
        items?: PortalItem[];
        portal_form?: {
            id: string;
            name: string;
            description: string | null;
            submit_button_label: string;
            fields: BuilderField[];
        } | null;
        form_submissions?: { id: string; submitted_at: string }[];
    };
}) {
    const { flash, errors } = usePage<PageProps>().props;
    const [submittingForm, setSubmittingForm] = useState(false);
    const activeTheme: PortalThemeKey = portalTheme;
    const [uploadingItem, setUploadingItem] = useState<string | null>(null);
    const [uploadPercent, setUploadPercent] = useState(0);
    const [dragItem, setDragItem] = useState<string | null>(null);
    const otpForm = useForm({ code: '' });

    const items = documentRequest.items ?? [];
    const completedCount = items.filter((i) =>
        ['uploaded', 'under_review', 'approved'].includes(i.status)
    ).length;
    const progressPct = items.length ? Math.round((completedCount / items.length) * 100) : 0;

    // Default active step to the first unsubmitted item (or 0 if all done)
    const firstPendingIndex = useMemo(() => {
        const idx = items.findIndex((i) => !['uploaded', 'under_review', 'approved'].includes(i.status));
        return idx >= 0 ? idx : 0;
    }, [items]);

    const [stepIndex, setStepIndex] = useState<number>(firstPendingIndex);
    const [showCompletionView, setShowCompletionView] = useState<boolean>(false);

    const safeStepIndex = Math.min(Math.max(0, stepIndex), Math.max(0, items.length - 1));
    const activeItem = items[safeStepIndex] ?? null;

    const isItemDone = (item: PortalItem) =>
        ['uploaded', 'under_review', 'approved'].includes(item.status);

    const isItemNeedsUpload = (item: PortalItem) =>
        !['approved'].includes(item.status) &&
        !['completed', 'cancelled'].includes(documentRequest.status);

    const handleUpload = (itemId: string, file: File | undefined, autoAdvance = false) => {
        if (!file || uploadingItem) return;
        const fd = new FormData();
        fd.append('file', file);
        setUploadingItem(itemId);
        setUploadPercent(0);
        router.post(`/portal/${token}/items/${itemId}/upload`, fd, {
            preserveScroll: true,
            preserveState: true,
            showProgress: false,
            onProgress: (progress) => setUploadPercent(Math.min(99, Math.round(progress?.percentage ?? 0))),
            onFinish: () => {
                setUploadingItem(null);
                setUploadPercent(0);
            },
            onSuccess: () => {
                if (autoAdvance && activeTheme === 'step_by_step') {
                    if (safeStepIndex < items.length - 1) {
                        setStepIndex(safeStepIndex + 1);
                    } else {
                        setShowCompletionView(true);
                    }
                }
            },
        });
    };

    const statusBadge = (status: string) => {
        if (status === 'approved') return 'green';
        if (status === 'rejected' || status === 'resubmission_required') return 'red';
        if (status === 'uploaded' || status === 'under_review') return 'blue';
        return 'default';
    };

    const renderDropzone = (item: PortalItem, large = true, autoAdvance = false) => {
        const latestSub = item.submissions[0];
        const latestReview = latestSub?.reviews?.[0];
        const needsUpload = isItemNeedsUpload(item);
        const isDragging = dragItem === item.id;
        const isUploading = uploadingItem === item.id;

        return (
            <div className="space-y-4">
                {latestReview?.notes && ['rejected', 'resubmission_required'].includes(item.status) && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        <div>
                            <div className="font-semibold">Action Required — Reviewer Note</div>
                            <p className="mt-0.5">{latestReview.notes}</p>
                        </div>
                    </div>
                )}

                {latestSub && (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-3 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                        <div className="flex min-w-0 items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300">
                                <FileCheck2 className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                                <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                                    {latestSub.document.name}
                                </div>
                                <div className="text-2xs text-slate-500">
                                    {formatBytes(latestSub.document.size_bytes)} · Version {latestSub.version_number}
                                </div>
                            </div>
                        </div>
                        <Badge variant={statusBadge(item.status)}>{item.status.replace('_', ' ')}</Badge>
                    </div>
                )}

                {needsUpload ? (
                    <label
                        onDragOver={(e) => {
                            e.preventDefault();
                            setDragItem(item.id);
                        }}
                        onDragLeave={() => setDragItem(null)}
                        onDrop={(e) => {
                            e.preventDefault();
                            setDragItem(null);
                            if (!isUploading && e.dataTransfer.files?.[0]) {
                                handleUpload(item.id, e.dataTransfer.files[0], autoAdvance);
                            }
                        }}
                        aria-busy={isUploading}
                        className={cn(
                            'group flex flex-col items-center justify-center rounded-2xl border-2 border-dashed text-center transition-all',
                            large ? 'px-6 py-10' : 'px-4 py-6',
                            isUploading
                                ? 'cursor-wait border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/40'
                                : isDragging
                                ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
                                  : 'cursor-pointer border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/40 dark:hover:border-slate-700'
                        )}
                    >
                        {isUploading ? (
                            <UploadProgressRing percent={uploadPercent} color={brandColor} />
                        ) : (
                            <div
                                className="flex h-12 w-12 items-center justify-center rounded-2xl text-white shadow-sm transition-transform group-hover:scale-105"
                                style={{ backgroundColor: brandColor }}
                            >
                                <CloudUpload className="h-6 w-6" />
                            </div>
                        )}
                        <div className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                            {isUploading
                                ? uploadPercent >= 99
                                    ? 'Finishing up…'
                                    : 'Uploading securely…'
                                : latestSub
                                  ? 'Drop a replacement file or click to browse'
                                  : 'Drag & drop your file here, or click to browse'}
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                            Encrypted end-to-end · PDF, DOCX, XLSX, JPG, PNG supported
                        </p>
                        {!isUploading && (
                            <span
                                className="mt-4 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-xs"
                                style={{ backgroundColor: brandColor }}
                            >
                                <Upload className="h-3.5 w-3.5" />
                                {latestSub ? 'Upload Replacement' : 'Choose File'}
                            </span>
                        )}
                        <input
                            type="file"
                            className="hidden"
                            disabled={!!uploadingItem}
                            onChange={(e) => {
                                handleUpload(item.id, e.target.files?.[0], autoAdvance);
                                e.target.value = '';
                            }}
                        />
                    </label>
                ) : (
                    <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                        <CheckCircle2 className="h-4 w-4" />
                        This document has been approved and locked.
                    </div>
                )}
            </div>
        );
    };

    const renderOtpGate = () => (
        <Card className="mx-auto max-w-md">
            <CardContent className="space-y-4 p-7">
                <h1 className="text-base font-semibold text-slate-900 dark:text-white">
                    Verify your email to continue
                </h1>
                <p className="text-xs text-slate-500">
                    We&apos;ll send a 6-digit one-time code to <strong>{client.email}</strong>.
                </p>
                <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={() => router.post(`/portal/${token}/otp/send`)}
                >
                    Send Verification Code
                </Button>
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        otpForm.post(`/portal/${token}/otp/verify`);
                    }}
                    className="space-y-3 pt-2"
                >
                    <div>
                        <Label htmlFor="otp-code">6-Digit Code</Label>
                        <Input
                            id="otp-code"
                            value={otpForm.data.code}
                            onChange={(e) => otpForm.setData('code', e.target.value)}
                            placeholder="123456"
                            maxLength={6}
                            required
                            className="mt-1 tracking-widest"
                        />
                        {otpForm.errors.code && (
                            <p className="mt-1 text-xs text-red-600">{otpForm.errors.code}</p>
                        )}
                    </div>
                    <Button type="submit" variant="purple" className="w-full">
                        Verify &amp; Open Portal
                    </Button>
                </form>
            </CardContent>
        </Card>
    );

    const renderTopHeader = (wide = false) => (
        <div
            className={cn(
                'mx-auto flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 pb-4 dark:border-slate-800',
                wide ? 'max-w-5xl' : 'max-w-3xl'
            )}
        >
            <div className="flex items-center gap-3">
                <div
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-xs"
                    style={{ backgroundColor: brandColor }}
                >
                    <Layers className="h-5 w-5" />
                </div>
                <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">{organization.name}</div>
                    <div className="flex items-center gap-1 text-2xs text-slate-500">
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                        Secure Client Upload Portal
                    </div>
                </div>
            </div>

            <div className="text-right text-xs text-slate-500">
                <div className="font-semibold text-slate-800 dark:text-slate-200">{client.name}</div>
                {documentRequest.due_date && (
                    <div className="flex items-center justify-end gap-1 text-2xs">
                        <Calendar className="h-3 w-3" />
                        Due {formatDate(documentRequest.due_date)}
                    </div>
                )}
            </div>
        </div>
    );

    const renderFlash = (wide = false) =>
        (flash?.success || flash?.error) && (
            <div className={cn('mx-auto', wide ? 'max-w-5xl' : 'max-w-3xl')}>
                <div
                    className={`rounded-xl px-4 py-3 text-xs font-medium ${
                        flash.error ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'
                    }`}
                >
                    {flash.error || flash.success}
                </div>
            </div>
        );

    /* =========================================================================
       DESIGN 1: GUIDED STEP-BY-STEP (1 Document / Field Per Page)
    ========================================================================= */
    const renderStepByStep = () => {
        if (items.length === 0) return null;

        const allDone = completedCount === items.length;

        return (
            <div className="mx-auto max-w-2xl space-y-6">
                {/* Request Title & Step Progress */}
                <div className="space-y-3 text-center">
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-2xs font-semibold text-slate-600 shadow-2xs ring-1 ring-slate-200/80 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-800">
                        <Sparkles className="h-3 w-3" style={{ color: brandColor }} />
                        {documentRequest.title}
                    </div>
                    {documentRequest.description && (
                        <p className="mx-auto max-w-lg text-xs text-slate-500 dark:text-slate-400">
                            {documentRequest.description}
                        </p>
                    )}

                    {/* Progress bar */}
                    <div className="mx-auto max-w-md pt-1">
                        <div className="flex items-center justify-between text-2xs font-medium text-slate-500">
                            <span>
                                {showCompletionView
                                    ? 'Review & Complete'
                                    : `Step ${safeStepIndex + 1} of ${items.length}`}
                            </span>
                            <span>
                                {completedCount}/{items.length} uploaded ({progressPct}%)
                            </span>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                            <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{ backgroundColor: brandColor, width: `${progressPct}%` }}
                            />
                        </div>
                    </div>

                    {/* Clickable Step Pills */}
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                        {items.map((item, idx) => {
                            const done = isItemDone(item);
                            const isCurrent = !showCompletionView && idx === safeStepIndex;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => {
                                        setShowCompletionView(false);
                                        setStepIndex(idx);
                                    }}
                                    className={cn(
                                        'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-all cursor-pointer',
                                        isCurrent
                                            ? 'text-white shadow-sm'
                                            : done
                                              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-900'
                                              : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-400 dark:ring-slate-800'
                                    )}
                                    style={isCurrent ? { backgroundColor: brandColor } : undefined}
                                >
                                    {done ? (
                                        <Check className="h-3 w-3" />
                                    ) : (
                                        <span className="text-2xs font-bold">{idx + 1}</span>
                                    )}
                                    <span className="max-w-[120px] truncate">{item.name}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Active Single-Field Card OR Completion Summary */}
                {showCompletionView ? (
                    <Card className="overflow-hidden rounded-2xl border-slate-200/80 shadow-md">
                        <CardContent className="space-y-5 p-8 text-center">
                            <div
                                className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl text-white shadow-sm"
                                style={{ backgroundColor: allDone ? '#059669' : brandColor }}
                            >
                                <CheckCircle2 className="h-7 w-7" />
                            </div>
                            <div>
                                <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                                    {allDone ? 'All Documents Submitted!' : 'Submission Summary'}
                                </h2>
                                <p className="mt-1 text-xs text-slate-500">
                                    {allDone
                                        ? `Thank you, ${client.name}. ${organization.name} has received all ${items.length} requested documents.`
                                        : `You have submitted ${completedCount} of ${items.length} documents. Click any item below to upload or replace.`}
                                </p>
                            </div>

                            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 text-left dark:divide-slate-800 dark:border-slate-800">
                                {items.map((item, idx) => (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => {
                                            setShowCompletionView(false);
                                            setStepIndex(idx);
                                        }}
                                        className="flex w-full items-center justify-between px-4 py-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                                    >
                                        <div className="flex items-center gap-2.5">
                                            {isItemDone(item) ? (
                                                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                                            ) : (
                                                <Clock className="h-4 w-4 text-slate-400" />
                                            )}
                                            <span className="font-semibold text-slate-900 dark:text-white">
                                                {item.name}
                                            </span>
                                        </div>
                                        <Badge variant={statusBadge(item.status)}>
                                            {item.status.replace('_', ' ')}
                                        </Badge>
                                    </button>
                                ))}
                            </div>

                            <div className="flex justify-center pt-1">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => {
                                        setShowCompletionView(false);
                                        setStepIndex(0);
                                    }}
                                >
                                    <ArrowLeft className="h-4 w-4" />
                                    Back to Step 1
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                ) : activeItem ? (
                    <Card className="overflow-hidden rounded-2xl border-slate-200/80 shadow-md">
                        <div className="h-1.5 w-full" style={{ backgroundColor: brandColor }} />
                        <CardContent className="space-y-6 p-7 sm:p-8">
                            <div className="space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span
                                        className="text-xs font-bold tracking-wider uppercase"
                                        style={{ color: brandColor }}
                                    >
                                        Document {safeStepIndex + 1} of {items.length}
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                        <Badge variant={activeItem.is_required ? 'blue' : 'default'}>
                                            {activeItem.is_required ? 'Required' : 'Optional'}
                                        </Badge>
                                        <Badge variant={statusBadge(activeItem.status)}>
                                            {activeItem.status.replace('_', ' ')}
                                        </Badge>
                                    </div>
                                </div>
                                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                                    {activeItem.name}
                                </h1>
                                {activeItem.description && (
                                    <p className="text-sm text-slate-600 dark:text-slate-400">
                                        {activeItem.description}
                                    </p>
                                )}
                            </div>

                            {renderDropzone(activeItem, true, true)}

                            {/* Step Navigation Footer */}
                            <div className="flex items-center justify-between border-t border-slate-100 pt-5 dark:border-slate-800">
                                <Button
                                    type="button"
                                    variant="outline"
                                    disabled={safeStepIndex === 0}
                                    onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                                >
                                    <ArrowLeft className="h-4 w-4" />
                                    Previous
                                </Button>

                                {safeStepIndex < items.length - 1 ? (
                                    <Button
                                        type="button"
                                        onClick={() => setStepIndex((i) => Math.min(items.length - 1, i + 1))}
                                        style={{ backgroundColor: brandColor }}
                                        className="text-white hover:opacity-90"
                                    >
                                        {isItemDone(activeItem) ? 'Next Document' : 'Skip for Now'}
                                        <ArrowRight className="h-4 w-4" />
                                    </Button>
                                ) : (
                                    <Button
                                        type="button"
                                        onClick={() => setShowCompletionView(true)}
                                        style={{ backgroundColor: brandColor }}
                                        className="text-white hover:opacity-90"
                                    >
                                        Review Summary
                                        <CheckCircle2 className="h-4 w-4" />
                                    </Button>
                                )}
                            </div>
                        </CardContent>
                    </Card>
                ) : null}
            </div>
        );
    };

    /* =========================================================================
       DESIGN 2: MODERN SPLIT-SCREEN WORKSPACE (Left Branded Sidebar + Right Focus)
    ========================================================================= */
    const renderSplitSidebar = () => (
        <div className="mx-auto max-w-5xl overflow-hidden rounded-xs border border-card-line bg-white shadow-card dark:border-slate-800 dark:bg-slate-900">
            <div className="grid grid-cols-1 md:grid-cols-12">
                {/* Left Branded Sidebar */}
                <div
                    className="flex flex-col justify-between p-6 text-white md:col-span-4"
                    style={{
                        background: `linear-gradient(155deg, ${brandColor} 0%, #0F172A 100%)`,
                    }}
                >
                    <div className="space-y-5">
                        <div>
                            <div className="text-2xs font-semibold tracking-wider text-white/75 uppercase">
                                Document Request
                            </div>
                            <h1 className="mt-1 text-xl font-bold leading-snug">{documentRequest.title}</h1>
                            {documentRequest.description && (
                                <p className="mt-1.5 text-xs text-white/80">{documentRequest.description}</p>
                            )}
                        </div>

                        {/* Progress */}
                        <div className="rounded-xl bg-white/10 p-3.5 backdrop-blur-xs">
                            <div className="flex items-center justify-between text-xs font-medium">
                                <span>Completion</span>
                                <span>{progressPct}%</span>
                            </div>
                            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                                <div
                                    className="h-full rounded-full bg-white transition-all"
                                    style={{ width: `${progressPct}%` }}
                                />
                            </div>
                            <div className="mt-1.5 text-2xs text-white/75">
                                {completedCount} of {items.length} documents submitted
                            </div>
                        </div>

                        {/* Sidebar Checklist */}
                        <nav className="space-y-1.5">
                            {items.map((item, idx) => {
                                const done = isItemDone(item);
                                const isCurrent = idx === safeStepIndex;
                                return (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => setStepIndex(idx)}
                                        className={cn(
                                            'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs transition-all cursor-pointer',
                                            isCurrent
                                                ? 'bg-white text-slate-900 font-semibold shadow-sm'
                                                : 'text-white/90 hover:bg-white/10'
                                        )}
                                    >
                                        <span
                                            className={cn(
                                                'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-2xs font-bold',
                                                done
                                                    ? 'bg-emerald-500 text-white'
                                                    : isCurrent
                                                      ? 'bg-slate-900 text-white'
                                                      : 'bg-white/20 text-white'
                                            )}
                                        >
                                            {done ? <Check className="h-3 w-3" /> : idx + 1}
                                        </span>
                                        <span className="min-w-0 flex-1 truncate">{item.name}</span>
                                        {item.is_required && !done && (
                                            <span
                                                className={cn(
                                                    'text-2xs',
                                                    isCurrent ? 'text-slate-400' : 'text-white/60'
                                                )}
                                            >
                                                Req
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </nav>
                    </div>

                    <div className="mt-6 border-t border-white/15 pt-4 text-2xs text-white/70">
                        Encrypted upload powered by BoxDocuments
                    </div>
                </div>

                {/* Right Focused Document Panel */}
                <div className="flex flex-col justify-between p-6 sm:p-8 md:col-span-8">
                    {activeItem && (
                        <>
                            <div className="space-y-5">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div>
                                        <div className="text-xs font-medium text-slate-400">
                                            Item {safeStepIndex + 1} of {items.length}
                                        </div>
                                        <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                                            {activeItem.name}
                                        </h2>
                                        {activeItem.description && (
                                            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                                                {activeItem.description}
                                            </p>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <Badge variant={activeItem.is_required ? 'blue' : 'default'}>
                                            {activeItem.is_required ? 'Required' : 'Optional'}
                                        </Badge>
                                        <Badge variant={statusBadge(activeItem.status)}>
                                            {activeItem.status.replace('_', ' ')}
                                        </Badge>
                                    </div>
                                </div>

                                {renderDropzone(activeItem, true, false)}
                            </div>

                            <div className="mt-8 flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={safeStepIndex === 0}
                                    onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                                >
                                    <ArrowLeft className="h-3.5 w-3.5" /> Previous
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    disabled={safeStepIndex >= items.length - 1}
                                    onClick={() => setStepIndex((i) => Math.min(items.length - 1, i + 1))}
                                    style={{ backgroundColor: brandColor }}
                                    className="text-white hover:opacity-90"
                                >
                                    Next Document <ArrowRight className="h-3.5 w-3.5" />
                                </Button>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );

    /* =========================================================================
       DESIGN 3: EXECUTIVE CARD GRID (Hero Banner + 2-Column Visual Tiles)
    ========================================================================= */
    const renderCardGrid = () => (
        <div className="mx-auto max-w-5xl space-y-6">
            <div
                className="rounded-2xl p-6 text-white shadow-md sm:p-7"
                style={{
                    background: `linear-gradient(125deg, ${brandColor} 0%, #1E1B4B 100%)`,
                }}
            >
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <span className="inline-flex items-center rounded-full bg-white/15 px-2.5 py-0.5 text-2xs font-medium">
                            {documentRequest.status.replace('_', ' ')}
                        </span>
                        <h1 className="mt-2 text-2xl font-bold">{documentRequest.title}</h1>
                        {documentRequest.description && (
                            <p className="mt-1 max-w-2xl text-xs text-white/80">{documentRequest.description}</p>
                        )}
                    </div>
                    <div className="rounded-xl bg-white/10 px-4 py-3 text-right backdrop-blur-xs">
                        <div className="text-2xl font-bold">{progressPct}%</div>
                        <div className="text-2xs text-white/80">
                            {completedCount} / {items.length} submitted
                        </div>
                    </div>
                </div>
                <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-white/20">
                    <div
                        className="h-full rounded-full bg-white transition-all"
                        style={{ width: `${progressPct}%` }}
                    />
                </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {items.map((item, idx) => (
                    <Card
                        key={item.id}
                        className="flex flex-col justify-between overflow-hidden rounded-2xl border-slate-200/80 shadow-xs"
                    >
                        <CardContent className="flex flex-1 flex-col justify-between space-y-4 p-5">
                            <div className="space-y-1.5">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <span
                                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white"
                                            style={{
                                                backgroundColor: isItemDone(item) ? '#059669' : brandColor,
                                            }}
                                        >
                                            {isItemDone(item) ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                                        </span>
                                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                                            {item.name}
                                        </h3>
                                    </div>
                                    <Badge variant={item.is_required ? 'blue' : 'default'}>
                                        {item.is_required ? 'Required' : 'Optional'}
                                    </Badge>
                                </div>
                                {item.description && (
                                    <p className="text-xs text-slate-500">{item.description}</p>
                                )}
                            </div>

                            {renderDropzone(item, false, false)}
                        </CardContent>
                    </Card>
                ))}
            </div>
        </div>
    );

    /* =========================================================================
       DESIGN 4: CLASSIC CHECKLIST (Original Stacked Single-Page View)
    ========================================================================= */
    const renderClassicChecklist = () => (
        <div className="mx-auto max-w-3xl space-y-5">
            <Card>
                <CardContent className="p-6">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                                {documentRequest.title}
                            </h1>
                            {documentRequest.description && (
                                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                                    {documentRequest.description}
                                </p>
                            )}
                        </div>
                        <Badge variant={documentRequest.status === 'completed' ? 'green' : 'purple'}>
                            {documentRequest.status.replace('_', ' ')}
                        </Badge>
                    </div>

                    <div className="mt-5">
                        <div className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
                            <span>Upload Progress</span>
                            <span>
                                {completedCount} of {items.length} documents submitted
                            </span>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                                className="h-full rounded-full transition-all"
                                style={{ backgroundColor: brandColor, width: `${progressPct}%` }}
                            />
                        </div>
                    </div>
                </CardContent>
            </Card>

            <div className="space-y-3">
                {items.map((item) => {
                    const latestSub = item.submissions[0];
                    const latestReview = latestSub?.reviews?.[0];
                    const needsUpload = isItemNeedsUpload(item);

                    return (
                        <Card
                            key={item.id}
                            className={dragItem === item.id ? 'ring-2 ring-blue-500' : ''}
                            onDragOver={(e) => {
                                e.preventDefault();
                                if (needsUpload) setDragItem(item.id);
                            }}
                            onDragLeave={() => setDragItem(null)}
                            onDrop={(e) => {
                                e.preventDefault();
                                setDragItem(null);
                                if (needsUpload && e.dataTransfer.files?.[0]) {
                                    handleUpload(item.id, e.dataTransfer.files[0]);
                                }
                            }}
                        >
                            <CardContent className="p-5">
                                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                                    <div className="space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            {item.status === 'approved' ? (
                                                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                                            ) : item.status === 'rejected' ||
                                              item.status === 'resubmission_required' ? (
                                                <AlertCircle className="h-4 w-4 text-red-600" />
                                            ) : (
                                                <FileText className="h-4 w-4 text-slate-400" />
                                            )}
                                            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                                                {item.name}
                                            </h3>
                                            <Badge variant={item.is_required ? 'blue' : 'default'}>
                                                {item.is_required ? 'Required' : 'Optional'}
                                            </Badge>
                                            <Badge variant={statusBadge(item.status)}>
                                                {item.status.replace('_', ' ')}
                                            </Badge>
                                        </div>

                                        {item.description && (
                                            <p className="text-xs text-slate-500">{item.description}</p>
                                        )}

                                        {latestSub && (
                                            <p className="text-2xs text-slate-500">
                                                Uploaded: <strong>{latestSub.document.name}</strong> (
                                                {formatBytes(latestSub.document.size_bytes)})
                                            </p>
                                        )}

                                        {latestReview?.notes &&
                                            ['rejected', 'resubmission_required'].includes(item.status) && (
                                                <div className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
                                                    <strong>Reviewer note:</strong> {latestReview.notes}
                                                </div>
                                            )}
                                    </div>

                                    {needsUpload && (
                                        <label
                                            className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium text-white hover:opacity-90"
                                            style={{ backgroundColor: brandColor }}
                                        >
                                            <Upload className="h-3.5 w-3.5" />
                                            {uploadingItem === item.id
                                                ? 'Uploading...'
                                                : latestSub
                                                  ? 'Upload Replacement'
                                                  : 'Upload File'}
                                            <input
                                                type="file"
                                                className="hidden"
                                                disabled={uploadingItem === item.id}
                                                onChange={(e) => handleUpload(item.id, e.target.files?.[0])}
                                            />
                                        </label>
                                    )}
                                </div>
                            </CardContent>
                        </Card>
                    );
                })}
            </div>
        </div>
    );

    const handlePortalFormSubmit = (
        values: Record<string, unknown>,
        files: Record<string, File[]>
    ) => {
        const fd = new FormData();
        for (const [key, val] of Object.entries(values)) {
            if (Array.isArray(val)) {
                val.forEach((v) => fd.append(`values[${key}][]`, String(v)));
            } else if (val !== null && val !== undefined) {
                fd.append(`values[${key}]`, String(val));
            }
        }
        for (const [key, fileList] of Object.entries(files)) {
            fileList.forEach((file) => {
                fd.append(`files[${key}][]`, file);
            });
        }

        setSubmittingForm(true);
        router.post(`/portal/${token}/form-submit`, fd, {
            forceFormData: true,
            onFinish: () => setSubmittingForm(false),
        });
    };

    const isWideTheme = activeTheme === 'split_sidebar' || activeTheme === 'card_grid';

    return (
        <div className="min-h-screen bg-slate-50 px-4 py-8 dark:bg-slate-950">
            <Head title={`${documentRequest.title} · ${organization.name}`} />

            <div className="space-y-6">
                {renderTopHeader(isWideTheme)}
                {renderFlash(isWideTheme)}

                {requiresOtp ? (
                    renderOtpGate()
                ) : (
                    <>
                        {documentRequest.portal_form && (
                            <div className={cn('mx-auto', isWideTheme ? 'max-w-5xl' : 'max-w-3xl')}>
                                <Card>
                                    <CardContent className="p-6">
                                        {Boolean(documentRequest.form_submissions?.length) && (
                                            <div className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">
                                                <CheckCircle2 className="h-4 w-4 shrink-0" />
                                                Form submitted! You may submit an updated response below if needed.
                                            </div>
                                        )}
                                        <PortalFormRenderer
                                            formName={documentRequest.portal_form.name}
                                            formDescription={documentRequest.portal_form.description}
                                            submitButtonLabel={
                                                documentRequest.portal_form.submit_button_label
                                            }
                                            fields={documentRequest.portal_form.fields ?? []}
                                            brandColor={brandColor}
                                            submitting={submittingForm}
                                            errors={(errors as Record<string, string>) ?? {}}
                                            onSubmit={handlePortalFormSubmit}
                                        />
                                    </CardContent>
                                </Card>
                            </div>
                        )}

                        {items.length > 0 &&
                            (activeTheme === 'step_by_step'
                                ? renderStepByStep()
                                : activeTheme === 'split_sidebar'
                                  ? renderSplitSidebar()
                                  : activeTheme === 'card_grid'
                                    ? renderCardGrid()
                                    : renderClassicChecklist())}
                    </>
                )}
            </div>
        </div>
    );
}

/** Circular upload indicator: a spinning ring until progress is known, then a filling ring with the percentage. */
function UploadProgressRing({ percent, color }: { percent: number; color: string }) {
    const radius = 26;
    const circumference = 2 * Math.PI * radius;
    const known = percent > 0;

    return (
        <div
            className="relative flex h-16 w-16 items-center justify-center"
            role="progressbar"
            aria-label="Upload progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={known ? percent : undefined}
        >
            <svg viewBox="0 0 64 64" className={cn('h-16 w-16 -rotate-90', !known && 'animate-spin')} aria-hidden>
                <circle cx="32" cy="32" r={radius} fill="none" stroke="#E2E8F0" strokeWidth="6" />
                <circle
                    cx="32"
                    cy="32"
                    r={radius}
                    fill="none"
                    stroke={color}
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={known ? circumference * (1 - percent / 100) : circumference * 0.7}
                    className="transition-[stroke-dashoffset] duration-200"
                />
            </svg>
            <span className="absolute text-xs font-semibold text-slate-900 dark:text-white">{known ? `${percent}%` : ''}</span>
        </div>
    );
}
