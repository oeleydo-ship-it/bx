import React, { useEffect, useRef, useState } from 'react';
import { Head, Link, router } from '@inertiajs/react';
import * as pdfjsLib from 'pdfjs-dist';
import {
    ArrowLeft,
    ChevronLeft,
    ChevronRight,
    FileText,
    GripVertical,
    Loader2,
    Move,
    Plus,
    Send,
    Target,
    Trash2,
    Upload,
    X,
} from 'lucide-react';
import { AppShellLayout } from '@/layouts/AppShellLayout';
import {
    DocumentSearchCombobox,
    type SearchableDocumentItem,
} from '@/components/DocumentSearchCombobox';
import {
    Button,
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
    Input,
    Label,
    Textarea,
} from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
).toString();

interface RequiredAreaBox {
    id: string;
    signerIndex: number;
    page: number;
    x: number;
    y: number;
    width: number;
    height: number;
    label: string;
}

interface SignerDraft {
    name: string;
    email: string;
    role: string;
}

const SIGNER_COLORS = [
    { box: 'border-emerald-500 bg-emerald-50/80 text-emerald-900', dot: 'bg-emerald-600' },
    { box: 'border-blue-500 bg-blue-50/80 text-blue-900', dot: 'bg-blue-600' },
    { box: 'border-purple-500 bg-purple-50/80 text-purple-900', dot: 'bg-purple-600' },
    { box: 'border-amber-500 bg-amber-50/80 text-amber-900', dot: 'bg-amber-500' },
];

const emptySigner = (): SignerDraft => ({ name: '', email: '', role: 'Signer' });

export default function CreateSignatureRequest({
    pdfDocuments,
}: {
    pdfDocuments: SearchableDocumentItem[];
}) {
    const [documentId, setDocumentId] = useState('');
    const [file, setFile] = useState<File | null>(null);
    const [title, setTitle] = useState('');
    const [message, setMessage] = useState('');
    const [signers, setSigners] = useState<SignerDraft[]>([emptySigner()]);
    const [activeSignerIdx, setActiveSignerIdx] = useState(0);
    const [requiredBoxes, setRequiredBoxes] = useState<RequiredAreaBox[]>([]);
    const [submitting, setSubmitting] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});

    // PDF preview for placing optional "Required Area to Sign" boxes
    const previewStageRef = useRef<HTMLDivElement | null>(null);
    const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
    const [numPages, setNumPages] = useState(0);
    const [currentPage, setCurrentPage] = useState(1);
    const [loadingPreview, setLoadingPreview] = useState(false);
    const [previewError, setPreviewError] = useState<string | null>(null);
    const [stageWidth, setStageWidth] = useState(860);

    const dragBoxRef = useRef<{
        id: string;
        type: 'move' | 'resize';
        startX: number;
        startY: number;
        origX: number;
        origY: number;
        origW: number;
        origH: number;
    } | null>(null);

    const hasDocument = Boolean(documentId || file);

    useEffect(() => {
        const el = previewStageRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return;
        const obs = new ResizeObserver((entries) => {
            for (const entry of entries) {
                const w = Math.floor(entry.contentRect.width - 32);
                if (w > 260) setStageWidth(Math.min(1400, w));
            }
        });
        obs.observe(el);
        return () => obs.disconnect();
    }, []);

    // Load the chosen PDF into the preview stage
    useEffect(() => {
        if (!documentId && !file) {
            setPdfDoc(null);
            setNumPages(0);
            setCurrentPage(1);
            setRequiredBoxes([]);
            setPreviewError(null);
            return;
        }

        let cancelled = false;
        const load = async () => {
            setLoadingPreview(true);
            setPreviewError(null);
            try {
                let data: ArrayBuffer;
                if (file) {
                    data = await file.arrayBuffer();
                } else {
                    const res = await fetch(`/app/documents/items/${documentId}/preview`);
                    if (!res.ok) throw new Error('Unable to load PDF preview.');
                    data = await res.arrayBuffer();
                }
                const loaded = await pdfjsLib.getDocument({ data }).promise;
                if (cancelled) return;
                setPdfDoc(loaded);
                setNumPages(loaded.numPages);
                setCurrentPage(loaded.numPages); // Signature blocks usually sit on the last page
                setRequiredBoxes([]);
            } catch {
                if (!cancelled) {
                    setPdfDoc(null);
                    setNumPages(0);
                    setPreviewError('This PDF could not be previewed. You can still send it.');
                }
            } finally {
                if (!cancelled) setLoadingPreview(false);
            }
        };

        load();
        return () => {
            cancelled = true;
        };
    }, [documentId, file]);

    // Render the active page onto the canvas
    useEffect(() => {
        if (!pdfDoc || !previewCanvasRef.current || !currentPage) return;
        let cancelled = false;
        let renderTask: pdfjsLib.RenderTask | null = null;

        const renderPage = async () => {
            try {
                const page = await pdfDoc.getPage(currentPage);
                if (cancelled || !previewCanvasRef.current) return;

                const baseVp = page.getViewport({ scale: 1.0 });
                const cssScale = Math.max(0.5, stageWidth / Math.max(1, baseVp.width));
                const dpr = Math.min(window.devicePixelRatio || 1, 2);
                const renderVp = page.getViewport({ scale: cssScale * dpr });

                const canvas = previewCanvasRef.current;
                const ctx = canvas.getContext('2d');
                if (!ctx) return;

                canvas.width = Math.round(renderVp.width);
                canvas.height = Math.round(renderVp.height);
                canvas.style.width = `${Math.round(baseVp.width * cssScale)}px`;
                canvas.style.height = `${Math.round(baseVp.height * cssScale)}px`;

                renderTask = page.render({ canvasContext: ctx, viewport: renderVp, canvas });
                await renderTask.promise;
            } catch {
                // Ignore cancelled render
            }
        };

        renderPage();
        return () => {
            cancelled = true;
            try {
                renderTask?.cancel();
            } catch {
                // ignore
            }
        };
    }, [pdfDoc, currentPage, stageWidth]);

    const signerLabel = (index: number) => signers[index]?.name?.trim() || `Recipient ${index + 1}`;

    const updateSigner = (index: number, patch: Partial<SignerDraft>) => {
        setSigners((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)));
    };

    const removeSigner = (index: number) => {
        setSigners((prev) => prev.filter((_, i) => i !== index));
        // Drop the removed signer's areas and shift later signers' areas down so each stays with its owner
        setRequiredBoxes((prev) =>
            prev
                .filter((b) => b.signerIndex !== index)
                .map((b) => (b.signerIndex > index ? { ...b, signerIndex: b.signerIndex - 1 } : b))
        );
        setActiveSignerIdx((current) => (current === index ? 0 : current > index ? current - 1 : current));
    };

    const addRequiredArea = (page: number, centerX: number, centerY: number) => {
        const w = 0.25;
        const h = 0.095;
        const x = Math.max(0.01, Math.min(1 - w - 0.01, centerX - w / 2));
        const y = Math.max(0.01, Math.min(1 - h - 0.01, centerY - h / 2));

        setRequiredBoxes((prev) => [
            ...prev,
            {
                id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                signerIndex: activeSignerIdx,
                page,
                x,
                y,
                width: w,
                height: h,
                label: '',
            },
        ]);
    };

    const clearDocument = () => {
        setFile(null);
        setDocumentId('');
        if (fileInputRef.current) fileInputRef.current.value = '';
    };

    const submit = (e: React.FormEvent) => {
        e.preventDefault();

        if (!hasDocument) {
            setErrors({ document: 'Choose a PDF from Documents or upload one.' });
            return;
        }

        const fd = new FormData();
        fd.append('title', title);
        if (message) fd.append('message', message);
        if (file) {
            fd.append('file', file);
        } else {
            fd.append('document_id', documentId);
        }

        const groupedBySigner: Record<number, Omit<RequiredAreaBox, 'id' | 'signerIndex'>[]> = {};
        for (const box of requiredBoxes) {
            (groupedBySigner[box.signerIndex] ??= []).push({
                page: box.page,
                x: Number(box.x.toFixed(4)),
                y: Number(box.y.toFixed(4)),
                width: Number(box.width.toFixed(4)),
                height: Number(box.height.toFixed(4)),
                // Labels use the recipient's final name, not the name at the time the box was placed
                label: `Sign Here (${signerLabel(box.signerIndex)})`,
            });
        }

        signers.forEach((s, i) => {
            fd.append(`signers[${i}][name]`, s.name);
            fd.append(`signers[${i}][email]`, s.email);
            fd.append(`signers[${i}][role]`, s.role);
        });

        if (Object.keys(groupedBySigner).length > 0) {
            fd.append('required_fields_json', JSON.stringify(groupedBySigner));
        }

        setSubmitting(true);
        router.post('/app/digital-signatures', fd, {
            onError: (errs) => setErrors(errs as Record<string, string>),
            onFinish: () => setSubmitting(false),
        });
    };

    const pageBoxes = requiredBoxes.filter((b) => b.page === currentPage);

    return (
        <AppShellLayout activeAppKey="digital-signatures" collapseSidebar>
            <Head title="New Signature Request" />

            <form onSubmit={submit} className="page-body space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <Link
                            href="/app/digital-signatures"
                            className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                        >
                            <ArrowLeft className="h-4 w-4" /> All requests
                        </Link>
                        <h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                            New Signature Request
                        </h1>
                        <p className="mt-1 text-sm text-slate-500">
                            Choose a PDF, add the people who need to sign, and optionally mark where each of them signs.
                        </p>
                    </div>
                    <div className="flex gap-2">
                        <Link href="/app/digital-signatures">
                            <Button type="button" variant="outline">
                                Cancel
                            </Button>
                        </Link>
                        <Button type="submit" disabled={submitting}>
                            <Send className="h-4 w-4" />
                            {submitting ? 'Sending...' : 'Send for Signature'}
                        </Button>
                    </div>
                </div>

                <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[400px_minmax(0,1fr)]">
                    {/* Left: request details */}
                    <div className="space-y-6">
                        <Card>
                            <CardHeader>
                                <CardTitle className="text-lg">1. Document</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                {hasDocument ? (
                                    <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950">
                                        <FileText className="h-5 w-5 shrink-0 text-slate-500" />
                                        <div className="min-w-0 flex-1">
                                            <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                                                {file?.name ??
                                                    pdfDocuments.find((d) => d.id === documentId)?.name ??
                                                    'Selected PDF'}
                                            </div>
                                            <div className="text-2xs text-slate-500">
                                                {file ? 'Uploaded from your computer' : 'From Documents'}
                                                {numPages > 0 && ` · ${numPages} page${numPages === 1 ? '' : 's'}`}
                                            </div>
                                        </div>
                                        <Button type="button" size="xs" variant="outline" onClick={clearDocument}>
                                            Change
                                        </Button>
                                    </div>
                                ) : (
                                    <>
                                        <div>
                                            <Label className="mb-1">Search PDF in Documents</Label>
                                            <DocumentSearchCombobox
                                                fileType="pdf"
                                                mode="single"
                                                searchEndpoint="/app/digital-signatures/documents/search"
                                                initialSuggestions={pdfDocuments}
                                                selectedId={documentId}
                                                onSelectSingle={(doc) => {
                                                    setFile(null);
                                                    setDocumentId(doc?.id ?? '');
                                                    setErrors((prev) => ({ ...prev, document: '' }));
                                                    if (doc && !title.trim()) {
                                                        setTitle(doc.name.replace(/\.pdf$/i, ''));
                                                    }
                                                }}
                                                placeholder="Search PDF files by name or folder..."
                                            />
                                        </div>
                                        <div className="flex items-center gap-3 text-2xs font-medium uppercase tracking-wide text-slate-400">
                                            <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                                            or
                                            <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                                        </div>
                                        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-400 bg-white px-3 py-3 text-sm font-medium text-slate-700 hover:border-blue-600 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
                                            <Upload className="h-4 w-4" />
                                            Upload a PDF from your computer
                                            <input
                                                ref={fileInputRef}
                                                type="file"
                                                accept="application/pdf"
                                                className="sr-only"
                                                onChange={(e) => {
                                                    const chosen = e.target.files?.[0] || null;
                                                    setFile(chosen);
                                                    setDocumentId('');
                                                    setErrors((prev) => ({ ...prev, document: '' }));
                                                    if (chosen && !title.trim()) {
                                                        setTitle(chosen.name.replace(/\.pdf$/i, ''));
                                                    }
                                                }}
                                            />
                                        </label>
                                    </>
                                )}
                                {(errors.document || errors.file || errors.document_id) && (
                                    <p className="text-xs text-red-600">
                                        {errors.document || errors.file || errors.document_id}
                                    </p>
                                )}

                                <div>
                                    <Label htmlFor="sig-title">Envelope title</Label>
                                    <Input
                                        id="sig-title"
                                        value={title}
                                        onChange={(e) => setTitle(e.target.value)}
                                        placeholder="e.g., Master Services Agreement 2026"
                                        required
                                        className="mt-1"
                                    />
                                    {errors.title && <p className="mt-1 text-xs text-red-600">{errors.title}</p>}
                                </div>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader className="flex flex-row items-center justify-between gap-3">
                                <CardTitle className="text-lg">2. Recipients</CardTitle>
                                <Button
                                    type="button"
                                    size="xs"
                                    variant="outline"
                                    onClick={() => setSigners((prev) => [...prev, emptySigner()])}
                                >
                                    <Plus className="h-3.5 w-3.5" /> Add recipient
                                </Button>
                            </CardHeader>
                            <CardContent className="space-y-3">
                                {signers.map((s, idx) => (
                                    <div
                                        key={idx}
                                        className={cn(
                                            'space-y-2 rounded-lg border p-3 transition-colors',
                                            activeSignerIdx === idx && hasDocument
                                                ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/20'
                                                : 'border-slate-200 dark:border-slate-800'
                                        )}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                                                <span
                                                    className={cn(
                                                        'h-2.5 w-2.5 rounded-full',
                                                        SIGNER_COLORS[idx % SIGNER_COLORS.length].dot
                                                    )}
                                                />
                                                Recipient {idx + 1}
                                            </span>
                                            {signers.length > 1 && (
                                                <button
                                                    type="button"
                                                    title="Remove recipient"
                                                    onClick={() => removeSigner(idx)}
                                                    className="rounded p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </button>
                                            )}
                                        </div>
                                        <Input
                                            value={s.name}
                                            onChange={(e) => updateSigner(idx, { name: e.target.value })}
                                            placeholder="Full name"
                                            required
                                        />
                                        <div className="grid grid-cols-[minmax(0,1fr)_110px] gap-2">
                                            <Input
                                                type="email"
                                                value={s.email}
                                                onChange={(e) => updateSigner(idx, { email: e.target.value })}
                                                placeholder="Email address"
                                                required
                                            />
                                            <Input
                                                value={s.role}
                                                onChange={(e) => updateSigner(idx, { role: e.target.value })}
                                                placeholder="Role"
                                            />
                                        </div>
                                        {(errors[`signers.${idx}.name`] || errors[`signers.${idx}.email`]) && (
                                            <p className="text-xs text-red-600">
                                                {errors[`signers.${idx}.name`] || errors[`signers.${idx}.email`]}
                                            </p>
                                        )}
                                    </div>
                                ))}
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader>
                                <CardTitle className="text-lg">3. Message</CardTitle>
                                <CardDescription>Optional note shown to recipients when they open the document.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Textarea
                                    id="sig-msg"
                                    value={message}
                                    onChange={(e) => setMessage(e.target.value)}
                                    rows={4}
                                    placeholder="Please review and sign on the marked area."
                                />
                            </CardContent>
                        </Card>
                    </div>

                    {/* Right: signing area designer */}
                    <Card className="xl:sticky xl:top-6">
                        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                            <div>
                                <CardTitle className="text-lg">4. Signing areas</CardTitle>
                                <CardDescription>
                                    Optional. Mark where each recipient must sign; they can also place their signature anywhere.
                                </CardDescription>
                            </div>
                            {numPages > 0 && (
                                <div className="flex items-center gap-1.5 text-xs">
                                    <Button
                                        type="button"
                                        size="xs"
                                        variant="outline"
                                        disabled={currentPage <= 1}
                                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                                    >
                                        <ChevronLeft className="h-3.5 w-3.5" />
                                    </Button>
                                    <span className="px-1 font-semibold">
                                        Page {currentPage} of {numPages}
                                    </span>
                                    <Button
                                        type="button"
                                        size="xs"
                                        variant="outline"
                                        disabled={currentPage >= numPages}
                                        onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
                                    >
                                        <ChevronRight className="h-3.5 w-3.5" />
                                    </Button>
                                </div>
                            )}
                        </CardHeader>
                        <CardContent className="space-y-3">
                            {pdfDoc && (
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-xs text-slate-500">Placing for:</span>
                                    {signers.map((_, idx) => (
                                        <button
                                            key={idx}
                                            type="button"
                                            onClick={() => setActiveSignerIdx(idx)}
                                            className={cn(
                                                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium cursor-pointer',
                                                activeSignerIdx === idx
                                                    ? 'border-blue-600 bg-blue-50 text-blue-800 dark:bg-blue-950/50 dark:text-blue-200'
                                                    : 'border-slate-300 text-slate-600 hover:border-slate-500 dark:border-slate-700 dark:text-slate-300'
                                            )}
                                        >
                                            <span
                                                className={cn(
                                                    'h-2 w-2 rounded-full',
                                                    SIGNER_COLORS[idx % SIGNER_COLORS.length].dot
                                                )}
                                            />
                                            {signerLabel(idx)}
                                        </button>
                                    ))}
                                    <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-800" />
                                    <div
                                        draggable
                                        onDragStart={(e) => {
                                            e.dataTransfer.setData('text/plain', 'required-area');
                                            e.dataTransfer.effectAllowed = 'copy';
                                        }}
                                        className="inline-flex cursor-grab items-center gap-1.5 rounded-lg border-2 border-dashed border-emerald-500 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 active:cursor-grabbing dark:bg-emerald-950/50 dark:text-emerald-200"
                                    >
                                        <GripVertical className="h-3.5 w-3.5" />
                                        <Target className="h-3.5 w-3.5" />
                                        Drag a signing area
                                    </div>
                                    <Button
                                        type="button"
                                        size="xs"
                                        variant="outline"
                                        onClick={() => addRequiredArea(currentPage, 0.72, 0.82)}
                                    >
                                        <Plus className="h-3.5 w-3.5" /> Add on page {currentPage}
                                    </Button>
                                    {requiredBoxes.length > 0 && (
                                        <span className="text-xs text-slate-500">
                                            {requiredBoxes.length} area{requiredBoxes.length === 1 ? '' : 's'} marked
                                        </span>
                                    )}
                                </div>
                            )}

                            <div className="flex gap-3">
                            {pdfDoc && numPages > 0 && !loadingPreview && (
                                <nav
                                    aria-label="Pages"
                                    className="hidden max-h-[calc(100dvh-250px)] w-[124px] shrink-0 space-y-3 overflow-y-auto rounded-lg bg-slate-100 p-2.5 md:block dark:bg-slate-950"
                                >
                                    {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNumber) => (
                                        <PageThumbnail
                                            key={pageNumber}
                                            pdfDoc={pdfDoc}
                                            pageNumber={pageNumber}
                                            active={pageNumber === currentPage}
                                            areaCount={requiredBoxes.filter((b) => b.page === pageNumber).length}
                                            onSelect={() => setCurrentPage(pageNumber)}
                                        />
                                    ))}
                                </nav>
                            )}
                            <div
                                ref={previewStageRef}
                                className="flex min-h-[420px] min-w-0 flex-1 items-start justify-center overflow-x-auto rounded-lg bg-slate-100 p-4 dark:bg-slate-950"
                            >
                                {!hasDocument ? (
                                    <div className="flex min-h-[380px] flex-col items-center justify-center gap-2 text-center">
                                        <FileText className="h-10 w-10 text-slate-300" />
                                        <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                                            No document selected
                                        </p>
                                        <p className="max-w-sm text-xs text-slate-500">
                                            Choose or upload a PDF to preview it here and mark where each recipient signs.
                                        </p>
                                    </div>
                                ) : loadingPreview ? (
                                    <div className="flex min-h-[380px] items-center justify-center gap-2 text-xs text-slate-500">
                                        <Loader2 className="h-5 w-5 animate-spin" />
                                        Loading document preview...
                                    </div>
                                ) : previewError || !pdfDoc ? (
                                    <div className="flex min-h-[380px] items-center justify-center text-sm text-slate-600">
                                        {previewError ?? 'Preview unavailable.'}
                                    </div>
                                ) : (
                                    <div
                                        onDragOver={(e) => {
                                            e.preventDefault();
                                            e.dataTransfer.dropEffect = 'copy';
                                        }}
                                        onDrop={(e) => {
                                            e.preventDefault();
                                            const rect = e.currentTarget.getBoundingClientRect();
                                            if (rect.width <= 0 || rect.height <= 0) return;
                                            addRequiredArea(
                                                currentPage,
                                                (e.clientX - rect.left) / rect.width,
                                                (e.clientY - rect.top) / rect.height
                                            );
                                        }}
                                        onPointerMove={(e) => {
                                            const active = dragBoxRef.current;
                                            if (!active) return;
                                            const rect = e.currentTarget.getBoundingClientRect();
                                            if (rect.width <= 0 || rect.height <= 0) return;
                                            const dx = (e.clientX - active.startX) / rect.width;
                                            const dy = (e.clientY - active.startY) / rect.height;
                                            setRequiredBoxes((prev) =>
                                                prev.map((b) => {
                                                    if (b.id !== active.id) return b;
                                                    if (active.type === 'move') {
                                                        return {
                                                            ...b,
                                                            x: Math.max(0, Math.min(1 - b.width, active.origX + dx)),
                                                            y: Math.max(0, Math.min(1 - b.height, active.origY + dy)),
                                                        };
                                                    }
                                                    return {
                                                        ...b,
                                                        width: Math.max(0.12, Math.min(1 - b.x, active.origW + dx)),
                                                        height: Math.max(0.05, Math.min(1 - b.y, active.origH + dy)),
                                                    };
                                                })
                                            );
                                        }}
                                        onPointerUp={() => {
                                            dragBoxRef.current = null;
                                        }}
                                        className="relative inline-block select-none rounded-sm bg-white shadow-lg ring-1 ring-slate-300"
                                    >
                                        <canvas ref={previewCanvasRef} className="block bg-white" />

                                        {pageBoxes.map((box) => (
                                            <div
                                                key={box.id}
                                                onPointerDown={(e) => {
                                                    e.stopPropagation();
                                                    e.currentTarget.setPointerCapture(e.pointerId);
                                                    dragBoxRef.current = {
                                                        id: box.id,
                                                        type: 'move',
                                                        startX: e.clientX,
                                                        startY: e.clientY,
                                                        origX: box.x,
                                                        origY: box.y,
                                                        origW: box.width,
                                                        origH: box.height,
                                                    };
                                                }}
                                                style={{
                                                    left: `${box.x * 100}%`,
                                                    top: `${box.y * 100}%`,
                                                    width: `${box.width * 100}%`,
                                                    height: `${box.height * 100}%`,
                                                }}
                                                className={cn(
                                                    'absolute flex cursor-move touch-none flex-col items-center justify-center rounded-lg border-2 border-dashed p-1.5 text-center text-2xs font-semibold shadow-xs',
                                                    SIGNER_COLORS[box.signerIndex % SIGNER_COLORS.length].box
                                                )}
                                            >
                                                <div className="flex max-w-full items-center gap-1">
                                                    <Move className="h-3 w-3 shrink-0" />
                                                    <span className="truncate">{signerLabel(box.signerIndex)}</span>
                                                </div>
                                                <span className="text-[9px] font-normal opacity-80">Signs here</span>

                                                <button
                                                    type="button"
                                                    title="Remove signing area"
                                                    onPointerDown={(e) => e.stopPropagation()}
                                                    onClick={() =>
                                                        setRequiredBoxes((prev) => prev.filter((x) => x.id !== box.id))
                                                    }
                                                    className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-white shadow cursor-pointer"
                                                >
                                                    <X className="h-3 w-3" />
                                                </button>

                                                <div
                                                    title="Drag to resize"
                                                    onPointerDown={(e) => {
                                                        e.stopPropagation();
                                                        e.currentTarget.setPointerCapture(e.pointerId);
                                                        dragBoxRef.current = {
                                                            id: box.id,
                                                            type: 'resize',
                                                            startX: e.clientX,
                                                            startY: e.clientY,
                                                            origX: box.x,
                                                            origY: box.y,
                                                            origW: box.width,
                                                            origH: box.height,
                                                        };
                                                    }}
                                                    className="absolute -right-1.5 -bottom-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-full border border-white bg-emerald-600"
                                                />
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                            </div>
                        </CardContent>
                    </Card>
                </div>
            </form>
        </AppShellLayout>
    );
}

/** One page of the PDF as a small preview; rendered only once it scrolls near view. */
function PageThumbnail({
    pdfDoc,
    pageNumber,
    active,
    areaCount,
    onSelect,
}: {
    pdfDoc: pdfjsLib.PDFDocumentProxy;
    pageNumber: number;
    active: boolean;
    areaCount: number;
    onSelect: () => void;
}) {
    const buttonRef = useRef<HTMLButtonElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [visible, setVisible] = useState(false);
    const [rendered, setRendered] = useState(false);

    useEffect(() => {
        const el = buttonRef.current;
        if (!el || typeof IntersectionObserver === 'undefined') {
            setVisible(true);
            return;
        }
        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    setVisible(true);
                    observer.disconnect();
                }
            },
            { rootMargin: '300px' }
        );
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        if (!visible) return;
        let cancelled = false;
        let renderTask: pdfjsLib.RenderTask | null = null;

        const render = async () => {
            try {
                const page = await pdfDoc.getPage(pageNumber);
                const canvas = canvasRef.current;
                if (cancelled || !canvas) return;
                const base = page.getViewport({ scale: 1 });
                const cssScale = 100 / Math.max(1, base.width);
                const dpr = Math.min(window.devicePixelRatio || 1, 2);
                const viewport = page.getViewport({ scale: cssScale * dpr });
                const ctx = canvas.getContext('2d');
                if (!ctx) return;
                canvas.width = Math.round(viewport.width);
                canvas.height = Math.round(viewport.height);
                canvas.style.width = `${Math.round(base.width * cssScale)}px`;
                canvas.style.height = `${Math.round(base.height * cssScale)}px`;
                renderTask = page.render({ canvasContext: ctx, viewport, canvas });
                await renderTask.promise;
                if (!cancelled) setRendered(true);
            } catch {
                // Ignore cancelled renders
            }
        };

        render();
        return () => {
            cancelled = true;
            try {
                renderTask?.cancel();
            } catch {
                // ignore
            }
        };
    }, [visible, pdfDoc, pageNumber]);

    useEffect(() => {
        if (active) {
            buttonRef.current?.scrollIntoView({ block: 'nearest' });
        }
    }, [active]);

    return (
        <button
            ref={buttonRef}
            type="button"
            onClick={onSelect}
            aria-current={active ? 'page' : undefined}
            aria-label={`Page ${pageNumber}${areaCount ? `, ${areaCount} signing area${areaCount === 1 ? '' : 's'}` : ''}`}
            className="group flex w-full flex-col items-center gap-1 cursor-pointer"
        >
            <span
                className={cn(
                    'relative block rounded-sm bg-white ring-2 transition-shadow',
                    active ? 'ring-[#26065D] shadow-md' : 'ring-transparent shadow-sm group-hover:ring-slate-300'
                )}
            >
                <canvas ref={canvasRef} className={cn('block', !rendered && 'h-[130px] w-[100px]')} />
                {areaCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-semibold text-white">
                        {areaCount}
                    </span>
                )}
            </span>
            <span className={cn('text-xs', active ? 'font-semibold text-[#191823] dark:text-white' : 'text-slate-500')}>
                {pageNumber}
            </span>
        </button>
    );
}
