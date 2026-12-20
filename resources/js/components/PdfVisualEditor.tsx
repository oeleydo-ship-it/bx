import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, router } from '@inertiajs/react';
import * as pdfjsLib from 'pdfjs-dist';
import {
    ArrowLeft,
    Bold,
    ChevronLeft,
    ChevronRight,
    Eraser,
    FileUp,
    FolderOpen,
    Highlighter,
    Italic,
    MousePointerClick,
    PenTool,
    Save,
    Square,
    Trash2,
    Type,
    Undo2,
    X,
    ZoomIn,
    ZoomOut,
} from 'lucide-react';
import { Badge, Button, Card, Input, Label, Modal, Select } from '@/components/ui/primitives';
import {
    DocumentSearchCombobox,
    type SearchableDocumentItem,
} from '@/components/DocumentSearchCombobox';
import { cn, formatBytes } from '@/lib/utils';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
).toString();

type PdfFontFamily = 'Original' | 'Helvetica' | 'Times' | 'Courier';

interface SourceFont {
    sourceFont: string;
    baseline: number;
    fallbackFamily: PdfFontFamily;
    fontId: string;
}

interface ExtractedTextLine extends SourceFont {
    key: string;
    page: number;
    originalText: string;
    x: number; // normalized 0..1
    y: number; // normalized 0..1 (top)
    width: number; // normalized 0..1
    height: number; // normalized 0..1
    fontSizePt: number;
    fontFamily: PdfFontFamily;
    displayFontCss?: string;
    bold: boolean;
    italic: boolean;
}

interface Annotation extends Partial<SourceFont> {
    id: string;
    sourceLineKey?: string;
    originalText?: string;
    originalFontSize?: number;
    originalFontFamily?: PdfFontFamily;
    originalBold?: boolean;
    originalItalic?: boolean;
    page: number;
    type: 'edit_text' | 'text' | 'highlight' | 'redact' | 'whiteout' | 'signature';
    x: number;
    y: number;
    width?: number;
    height?: number;
    text?: string;
    fontSize?: number;
    fontFamily?: PdfFontFamily;
    displayFontCss?: string;
    color?: string;
    bold?: boolean;
    italic?: boolean;
    imageData?: string;
}

function cssFontFor(family?: PdfFontFamily, displayFontCss?: string): string {
    if (displayFontCss) return displayFontCss;
    if (family === 'Times') return '"Times New Roman", Times, Georgia, serif';
    if (family === 'Courier') return '"Courier New", Courier, monospace';
    return 'Helvetica, Arial, ui-sans-serif, system-ui, sans-serif';
}

function detectFontMeta(
    fontName: string,
    styleFontFamily?: string,
    hints?: { bold?: boolean; italic?: boolean }
): {
    fontFamily: PdfFontFamily;
    displayFontCss: string;
    bold: boolean;
    italic: boolean;
} {
    // Strip PDF subset prefix like "BCDFEE+"
    const cleaned = fontName.replace(/[A-Z]{6}\+/g, '');
    const combined = `${cleaned} ${styleFontFamily || ''}`.toLowerCase();

    let fontFamily: PdfFontFamily = 'Helvetica';
    let displayFontCss = 'Helvetica, Arial, ui-sans-serif, system-ui, sans-serif';

    if (
        combined.includes('courier') ||
        combined.includes('mono') ||
        combined.includes('consolas') ||
        combined.includes('menlo')
    ) {
        fontFamily = 'Courier';
        displayFontCss = '"Courier New", Consolas, Courier, monospace';
    } else if (
        combined.includes('times') ||
        combined.includes('georgia') ||
        combined.includes('garamond') ||
        combined.includes('cambria') ||
        (combined.includes('serif') && !combined.includes('sans-serif') && !combined.includes('sans'))
    ) {
        fontFamily = 'Times';
        displayFontCss = combined.includes('cambria')
            ? 'Cambria, "Times New Roman", Georgia, serif'
            : '"Times New Roman", Times, Georgia, serif';
    } else if (combined.includes('calibri')) {
        displayFontCss = 'Calibri, "Segoe UI", Arial, Helvetica, sans-serif';
    } else if (combined.includes('aptos')) {
        displayFontCss = 'Aptos, Calibri, "Segoe UI", Arial, sans-serif';
    } else if (combined.includes('segoe')) {
        displayFontCss = '"Segoe UI", Calibri, Arial, sans-serif';
    } else if (combined.includes('arial')) {
        displayFontCss = 'Arial, Helvetica, sans-serif';
    } else if (combined.includes('inter')) {
        displayFontCss = 'Inter, "Segoe UI", Helvetica, Arial, sans-serif';
    } else if (combined.includes('roboto')) {
        displayFontCss = 'Roboto, Arial, Helvetica, sans-serif';
    }

    const bold =
        Boolean(hints?.bold) ||
        combined.includes('bold') ||
        combined.includes('black') ||
        combined.includes('heavy') ||
        combined.includes('semibold') ||
        combined.includes('demi') ||
        combined.includes('extrabold') ||
        /[-,_](bd|b)(?=$|[-,_.\s]|mt|ps)/i.test(cleaned) ||
        /\b(600|700|800|900)\b/.test(combined);

    const italic =
        Boolean(hints?.italic) ||
        combined.includes('italic') ||
        combined.includes('oblique') ||
        /[-,_](it|i|bi)(?=$|[-,_.\s]|mt|ps)/i.test(cleaned);

    return { fontFamily, displayFontCss, bold, italic };
}

export function PdfVisualEditor({
    pdfDocuments,
    folders,
}: {
    pdfDocuments: SearchableDocumentItem[];
    folders: { id: string; name: string }[];
}) {
    const [selectedDocId, setSelectedDocId] = useState('');
    const [localFile, setLocalFile] = useState<File | null>(null);
    const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
    const [pageOrder, setPageOrder] = useState<number[]>([]);
    const [currentOrderIndex, setCurrentOrderIndex] = useState(0);
    const [scale, setScale] = useState(1.35);
    const [loadingPdf, setLoadingPdf] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [textLines, setTextLines] = useState<ExtractedTextLine[]>([]);

    const [activeTool, setActiveTool] = useState<
        'edit_text' | 'text' | 'highlight' | 'whiteout' | 'redact' | 'signature'
    >('edit_text');
    const [editingAnnotationId, setEditingAnnotationId] = useState<string | null>(null);

    // Formatting controls for newly placed text / currently selected annotation
    const [fontSize, setFontSize] = useState(11);
    const [fontFamily, setFontFamily] = useState<PdfFontFamily>('Helvetica');
    const [textColor, setTextColor] = useState('#111827');
    const [textBold, setTextBold] = useState(false);
    const [textItalic, setTextItalic] = useState(false);

    // Signature pad
    const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
    const [sigModalOpen, setSigModalOpen] = useState(false);
    const sigCanvasRef = useRef<HTMLCanvasElement>(null);
    const isDrawingSig = useRef(false);

    // Modals
    const [openFileModal, setOpenFileModal] = useState(false);
    const [saveModalOpen, setSaveModalOpen] = useState(false);

    const [annotations, setAnnotations] = useState<Annotation[]>([]);
    const [outputName, setOutputName] = useState('edited-document.pdf');
    const [folderId, setFolderId] = useState('');
    const [saving, setSaving] = useState(false);

    const previewFonts = useRef(new Map<string, { family: string; chars: Map<string, string> }>());
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const overlayRef = useRef<HTMLDivElement>(null);
    const textInputRef = useRef<HTMLInputElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const activeSourcePage = pageOrder[currentOrderIndex] ?? 1;
    const activeDocName =
        localFile?.name ||
        pdfDocuments.find((d) => d.id === selectedDocId)?.name ||
        'Untitled.pdf';

    // Load PDF from Documents or local File
    useEffect(() => {
        let cancelled = false;
        let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | undefined;
        const load = async () => {
            if (!selectedDocId && !localFile) {
                setPdfDoc(null);
                setPageOrder([]);
                setTextLines([]);
                return;
            }
            setLoadingPdf(true);
            setPdfDoc(null);
            setTextLines([]);
            previewFonts.current.clear();
            setLoadError(null);
            try {
                let data: ArrayBuffer;
                if (localFile) {
                    data = await localFile.arrayBuffer();
                } else {
                    const res = await fetch(`/app/documents/items/${selectedDocId}/preview`);
                    if (!res.ok) throw new Error('Unable to load PDF preview.');
                    data = await res.arrayBuffer();
                }
                if (cancelled) return;
                loadingTask = pdfjsLib.getDocument({ data, fontExtraProperties: true });
                const loaded = await loadingTask.promise;
                if (cancelled) return;
                setPdfDoc(loaded);
                setPageOrder(Array.from({ length: loaded.numPages }, (_, i) => i + 1));
                setCurrentOrderIndex(0);
                setAnnotations([]);
                setEditingAnnotationId(null);
            } catch (err: any) {
                if (!cancelled) setLoadError(err?.message || 'Failed to render PDF.');
            } finally {
                if (!cancelled) setLoadingPdf(false);
            }
        };
        load();
        return () => {
            cancelled = true;
            void loadingTask?.destroy();
        };
    }, [selectedDocId, localFile]);

    // Render active page + extract clickable inline text lines with accurate font metrics
    useEffect(() => {
        if (!pdfDoc || !canvasRef.current || !activeSourcePage) return;
        let cancelled = false;
        let rendering: { cancel(): void } | undefined;
        setTextLines([]);

        const renderPage = async () => {
            const page = await pdfDoc.getPage(activeSourcePage);
            if (cancelled || !canvasRef.current) return;

            const viewport = page.getViewport({ scale });
            const canvas = canvasRef.current;
            const ctx = canvas.getContext('2d');
            if (!ctx) return;

            canvas.width = viewport.width;
            canvas.height = viewport.height;
            const task = page.render({ canvasContext: ctx, viewport, canvas });
            rendering = task;
            await task.promise;
            if (cancelled) return;

            // PDF.js remaps embedded fonts to private character codes. Use its actual glyphs for the preview.
            const ops = await page.getOperatorList();
            if (cancelled) return;
            let fontId = '';
            for (const [index, op] of ops.fnArray.entries()) {
                const args = ops.argsArray[index];
                if (op === pdfjsLib.OPS.setFont) fontId = args[0];
                if (op !== pdfjsLib.OPS.showText || !page.commonObjs.has(fontId)) continue;
                const font = page.commonObjs.get(fontId) as any;
                if (!font?.loadedName || font.missingFile || font.disableFontFace || font.isType3Font) continue;
                if (!previewFonts.current.has(fontId)) {
                    previewFonts.current.set(fontId, { family: font.loadedName, chars: new Map() });
                }
                const chars = previewFonts.current.get(fontId)!.chars;
                for (const glyph of args[0]) {
                    if (glyph?.unicode && glyph.fontChar) chars.set(glyph.unicode, glyph.fontChar);
                }
            }

            const textContent = await page.getTextContent();
            if (cancelled) return;

            const styles = (textContent.styles || {}) as Record<string, { fontFamily?: string }>;
            const rawSpans: (SourceFont & {
                str: string;
                x: number;
                y: number;
                w: number;
                h: number;
                fontSizePt: number;
                fontFamily: PdfFontFamily;
                displayFontCss: string;
                bold: boolean;
                italic: boolean;
            })[] = [];

            for (const item of textContent.items as any[]) {
                if (!item.str || !item.str.trim()) continue;

                const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
                // Compute true rendered font height in viewport pixels from the transformed matrix
                const fontHeightPx =
                    Math.hypot(tx[2], tx[3]) ||
                    Math.hypot(tx[0], tx[1]) ||
                    (Math.hypot(item.transform[2], item.transform[3]) || 10) * scale;
                const fontSizePt = Math.round(fontHeightPx / scale * 1000) / 1000;
                const itemWidthPx = Math.max(4, (item.width || 0) * scale);

                const x = tx[4] / viewport.width;
                const y = (tx[5] - fontHeightPx * 0.86) / viewport.height;
                const w = itemWidthPx / viewport.width;
                const h = (fontHeightPx * 1.12) / viewport.height;

                // Resolve actual embedded PDF font name and bold/italic flags from pdf.js commonObjs
                let realFontName = '';
                let objBold = false;
                let objItalic = false;
                try {
                    if (item.fontName && page.commonObjs.has(item.fontName)) {
                        const fontObj = page.commonObjs.get(item.fontName) as any;
                        if (fontObj) {
                            if (typeof fontObj.name === 'string' && fontObj.name) {
                                realFontName = fontObj.name;
                            }
                            if (fontObj.bold || fontObj.black) {
                                objBold = true;
                            }
                            if (fontObj.italic) {
                                objItalic = true;
                            }
                        }
                    }
                } catch {
                    // Fallback to item.fontName if font object is unavailable
                }

                const styleInfo = styles[item.fontName];
                const meta = detectFontMeta(realFontName, styleInfo?.fontFamily, {
                    bold: objBold,
                    italic: objItalic,
                });

                rawSpans.push({
                    str: item.str,
                    fontId: item.fontName,
                    sourceFont: realFontName,
                    baseline: tx[5] / viewport.height,
                    fallbackFamily: meta.fontFamily,
                    x,
                    y,
                    w,
                    h,
                    fontSizePt,
                    fontFamily: 'Original',
                    displayFontCss: meta.displayFontCss,
                    bold: meta.bold,
                    italic: meta.italic,
                });
            }

            // Group spans on the same baseline with matching weight/style into natural editable lines
            rawSpans.sort((a, b) => (Math.abs(a.y - b.y) < 0.006 ? a.x - b.x : a.y - b.y));
            const grouped: ExtractedTextLine[] = [];

            for (const span of rawSpans) {
                const last = grouped[grouped.length - 1];
                const sameLine =
                    last &&
                    Math.abs(last.y - span.y) < Math.max(0.007, last.height * 0.4) &&
                    Math.abs(last.fontSizePt - span.fontSizePt) < 0.05 &&
                    last.bold === span.bold &&
                    last.italic === span.italic &&
                    last.fontId === span.fontId &&
                    span.x - (last.x + last.width) < 0.035 &&
                    span.x >= last.x - 0.01;

                if (sameLine) {
                    const gap = span.x - (last.x + last.width);
                    const needsSpace =
                        !last.originalText.endsWith(' ') &&
                        !span.str.startsWith(' ') &&
                        gap > 0.0025;
                    last.originalText += (needsSpace ? ' ' : '') + span.str;
                    const rightEdge = Math.max(last.x + last.width, span.x + span.w);
                    last.width = rightEdge - last.x;
                    last.height = Math.max(last.height, span.h);
                } else {
                    grouped.push({
                        key: `p${activeSourcePage}-l${grouped.length}-${Math.round(span.x * 1000)}-${Math.round(span.y * 1000)}`,
                        page: activeSourcePage,
                        originalText: span.str,
                        sourceFont: span.sourceFont,
                        fontId: span.fontId,
                        baseline: span.baseline,
                        fallbackFamily: span.fallbackFamily,
                        x: Math.max(0, span.x),
                        y: Math.max(0, span.y),
                        width: Math.min(1 - Math.max(0, span.x), span.w),
                        height: span.h,
                        fontSizePt: span.fontSizePt,
                        fontFamily: span.fontFamily,
                        displayFontCss: span.displayFontCss,
                        bold: span.bold,
                        italic: span.italic,
                    });
                }
            }

            setTextLines(grouped);
        };

        renderPage().catch((error) => {
            if (!cancelled) setLoadError(error.message || 'Unable to render page.');
        });
        return () => {
            rendering?.cancel();
            cancelled = true;
        };
    }, [pdfDoc, activeSourcePage, scale]);

    // Discard an inline edit_text annotation if the user clicked it without changing anything
    const finishEditingCurrent = (currentId: string | null) => {
        if (!currentId) return;
        setAnnotations((prev) =>
            prev.filter((a) => {
                if (a.id !== currentId) return true;
                if (a.type === 'text') return Boolean(a.text);
                if (a.type !== 'edit_text') return true;
                const unchanged =
                    a.text === a.originalText &&
                    a.fontSize === a.originalFontSize &&
                    a.fontFamily === a.originalFontFamily &&
                    a.bold === a.originalBold &&
                    a.italic === a.originalItalic &&
                    (a.color || '#111827') === '#111827';
                return !unchanged;
            })
        );
        setEditingAnnotationId(null);
    };

    // Click an existing PDF text line to edit it inline using its EXACT detected font & size
    const startInlineEditLine = (line: ExtractedTextLine, e: React.MouseEvent) => {
        e.stopPropagation();
        if (editingAnnotationId) {
            finishEditingCurrent(editingAnnotationId);
        }

        const existing = annotations.find((a) => a.sourceLineKey === line.key);
        if (existing) {
            setFontSize(existing.fontSize ?? line.fontSizePt);
            setFontFamily(existing.fontFamily === 'Original' ? line.fallbackFamily : existing.fontFamily ?? line.fallbackFamily);
            setTextBold(Boolean(existing.bold));
            setTextItalic(Boolean(existing.italic));
            setEditingAnnotationId(existing.id);
            return;
        }

        const id = crypto.randomUUID();
        const newAnn: Annotation = {
            id,
            sourceLineKey: line.key,
            sourceFont: line.sourceFont,
            fontId: line.fontId,
            baseline: line.baseline,
            fallbackFamily: line.fallbackFamily,
            originalText: line.originalText,
            originalFontSize: line.fontSizePt,
            originalFontFamily: line.fontFamily,
            originalBold: line.bold,
            originalItalic: line.italic,
            page: activeSourcePage,
            type: 'edit_text',
            x: line.x,
            y: line.y,
            width: line.width,
            height: line.height,
            text: line.originalText,
            fontSize: line.fontSizePt,
            fontFamily: line.fontFamily,
            displayFontCss: line.displayFontCss,
            color: '#111827',
            bold: line.bold,
            italic: line.italic,
        };
        setFontSize(line.fontSizePt);
        setFontFamily(line.fallbackFamily);
        setTextBold(line.bold);
        setTextItalic(line.italic);
        setAnnotations((prev) => [...prev, newAnn]);
        setEditingAnnotationId(id);
    };

    const updateAnnotation = (id: string, patch: Partial<Annotation>) => {
        setAnnotations((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    };

    const deleteAnnotation = (annotation: Annotation) => {
        setAnnotations((previous) => {
            const remaining = previous.filter((item) => item.id !== annotation.id);
            if (annotation.type !== 'edit_text') return remaining;

            // The blank edit covers the source text on export and stays last for Undo.
            return [...remaining, { ...annotation, text: '' }];
        });
        if (editingAnnotationId === annotation.id) setEditingAnnotationId(null);
    };

    const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
        if (!overlayRef.current || !pdfDoc) return;
        if (editingAnnotationId) {
            finishEditingCurrent(editingAnnotationId);
        }

        if (activeTool === 'edit_text') {
            return;
        }

        const rect = overlayRef.current.getBoundingClientRect();
        const x = Math.max(0, Math.min(0.92, (e.clientX - rect.left) / rect.width));
        const y = Math.max(0, Math.min(0.95, (e.clientY - rect.top) / rect.height));

        if (activeTool === 'signature') {
            if (!signatureDataUrl) {
                setSigModalOpen(true);
                return;
            }
            setAnnotations((prev) => [
                ...prev,
                {
                    id: crypto.randomUUID(),
                    page: activeSourcePage,
                    type: 'signature',
                    x,
                    y,
                    width: 0.22,
                    height: 0.08,
                    imageData: signatureDataUrl,
                },
            ]);
            return;
        }

        if (activeTool === 'text') {
            const id = crypto.randomUUID();
            setAnnotations((prev) => [
                ...prev,
                {
                    id,
                    page: activeSourcePage,
                    type: 'text',
                    x,
                    y,
                    text: 'New text',
                    fontSize,
                    fontFamily,
                    color: textColor,
                    bold: textBold,
                    italic: textItalic,
                },
            ]);
            setEditingAnnotationId(id);
            return;
        }

        setAnnotations((prev) => [
            ...prev,
            {
                id: crypto.randomUUID(),
                page: activeSourcePage,
                type: activeTool,
                x,
                y,
                width: 0.24,
                height: 0.04,
            },
        ]);
    };

    const removeCurrentPage = () => {
        if (pageOrder.length <= 1) return;
        const next = pageOrder.filter((_, idx) => idx !== currentOrderIndex);
        setAnnotations((items) => items.filter((item) => item.page !== activeSourcePage));
        setEditingAnnotationId(null);
        setPageOrder(next);
        setCurrentOrderIndex(Math.max(0, Math.min(currentOrderIndex, next.length - 1)));
    };

    const moveCurrentPage = (dir: -1 | 1) => {
        const target = currentOrderIndex + dir;
        if (target < 0 || target >= pageOrder.length) return;
        const copy = [...pageOrder];
        [copy[currentOrderIndex], copy[target]] = [copy[target], copy[currentOrderIndex]];
        setPageOrder(copy);
        setCurrentOrderIndex(target);
    };

    const saveEditedPdf = (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedDocId && !localFile) return;

        // Filter out any untouched edit_text items before saving
        const cleanAnnotations = annotations.filter((a) => {
            if (a.type === 'text') return Boolean(a.text);
            if (a.type !== 'edit_text') return true;
            return !(
                a.text === a.originalText &&
                a.fontSize === a.originalFontSize &&
                a.fontFamily === a.originalFontFamily &&
                a.bold === a.originalBold &&
                a.italic === a.originalItalic &&
                (a.color || '#111827') === '#111827'
            );
        });

        const fd = new FormData();
        if (selectedDocId) fd.append('document_id', selectedDocId);
        if (localFile) fd.append('file', localFile);
        fd.append('annotations', JSON.stringify(cleanAnnotations));
        fd.append('page_order', JSON.stringify(pageOrder));
        fd.append('output_name', outputName);
        if (folderId) fd.append('folder_id', folderId);

        setSaving(true);
        router.post('/app/pdf-tools/editor', fd, {
            onFinish: () => {
                setSaving(false);
                setSaveModalOpen(false);
            },
        });
    };

    // Signature pad drawing handlers
    const startSig = (e: React.PointerEvent<HTMLCanvasElement>) => {
        const canvas = sigCanvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const rect = canvas.getBoundingClientRect();
        isDrawingSig.current = true;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
    };

    const moveSig = (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (!isDrawingSig.current || !sigCanvasRef.current) return;
        const rect = sigCanvasRef.current.getBoundingClientRect();
        const ctx = sigCanvasRef.current.getContext('2d');
        if (!ctx) return;
        ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
        ctx.stroke();
    };

    const endSig = () => {
        isDrawingSig.current = false;
    };

    const clearSigCanvas = () => {
        const canvas = sigCanvasRef.current;
        if (!canvas) return;
        canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    };

    const applyDrawnSignature = () => {
        if (!sigCanvasRef.current) return;
        setSignatureDataUrl(sigCanvasRef.current.toDataURL('image/png'));
        setSigModalOpen(false);
        setActiveTool('signature');
    };

    const pageAnnotations = annotations.filter((a) => a.page === activeSourcePage);
    const editedLineKeys = new Set(pageAnnotations.map((a) => a.sourceLineKey).filter(Boolean));
    const activeEditingAnn = annotations.find((a) => a.id === editingAnnotationId) || null;
    useLayoutEffect(() => {
        const input = textInputRef.current;
        if (!input || !editingAnnotationId) return;

        input.focus({ preventScroll: true });
        input.setSelectionRange(input.value.length, input.value.length);
    }, [editingAnnotationId]);

    const activeFace = activeEditingAnn?.fontId ? previewFonts.current.get(activeEditingAnn.fontId) : undefined;
    const approximatePreview = activeEditingAnn?.fontFamily === 'Original' &&
        (!activeFace || Array.from(activeEditingAnn.text ?? '').some(char => activeFace.chars.get(char) !== char));

    return (
        <div className="flex min-h-full flex-col bg-slate-100 dark:bg-slate-950">
            <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    if (!f) return;
                    setSelectedDocId('');
                    setLocalFile(f);
                    setOutputName(`edited-${f.name}`);
                    setOpenFileModal(false);
                }}
            />

            {/* Full-Width Sticky Editor Toolbar */}
            <div className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-2">
                    <Link
                        href="/app/pdf-tools"
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        PDF Tools
                    </Link>
                    <span className="text-slate-300 dark:text-slate-700">|</span>
                    <Button type="button" size="xs" variant="outline" onClick={() => setOpenFileModal(true)}>
                        <FolderOpen className="h-3.5 w-3.5 text-blue-600" />
                        {pdfDoc ? 'Change PDF' : 'Open PDF'}
                    </Button>
                    {pdfDoc && (
                        <span className="hidden max-w-[160px] truncate text-xs font-semibold text-slate-800 2xl:inline dark:text-slate-200">
                            {activeDocName}
                        </span>
                    )}
                </div>

                {pdfDoc && (
                    <div className="flex flex-wrap items-center gap-1">
                        {(
                            [
                                ['edit_text', 'Edit Text', MousePointerClick],
                                ['text', 'Add Text', Type],
                                ['highlight', 'Highlight', Highlighter],
                                ['whiteout', 'Whiteout', Eraser],
                                ['redact', 'Black box', Square],
                                ['signature', 'Sign', PenTool],
                            ] as const
                        ).map(([key, label, Icon]) => (
                            <button
                                key={key}
                                type="button"
                                onClick={() => {
                                    if (editingAnnotationId) finishEditingCurrent(editingAnnotationId);
                                    setActiveTool(key);
                                    if (key === 'signature' && !signatureDataUrl) {
                                        setSigModalOpen(true);
                                    }
                                }}
                                className={cn(
                                    'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                                    activeTool === key
                                        ? 'bg-blue-600 text-white shadow-xs'
                                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                                )}
                            >
                                <Icon className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">{label}</span>
                            </button>
                        ))}

                        <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" />

                        {/* Font Family, Size, Color, Bold, Italic */}
                        <select
                            title="Font family"
                            value={activeEditingAnn?.fontFamily ?? fontFamily}
                            onMouseDown={(e) => e.stopPropagation()}
                            onChange={(e) => {
                                const val = e.target.value as PdfFontFamily;
                                setFontFamily(val === 'Original' ? activeEditingAnn?.fallbackFamily ?? 'Helvetica' : val);
                                if (activeEditingAnn) {
                                    updateAnnotation(activeEditingAnn.id, {
                                        fontFamily: val,
                                        ...(val === 'Original' ? { bold: activeEditingAnn.originalBold, italic: activeEditingAnn.originalItalic } : {}),
                                    });
                                }
                            }}
                            className="h-7 w-40 rounded-md border border-slate-200 bg-white px-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                        >
                            {activeEditingAnn?.type === 'edit_text' && (
                                <option value="Original">Original · {activeEditingAnn.sourceFont?.replace(/^[A-Z]{6}\+/, '') || 'Unknown font'}</option>
                            )}
                            <option value="Helvetica">Sans (Helvetica)</option>
                            <option value="Times">Serif (Times)</option>
                            <option value="Courier">Mono (Courier)</option>
                        </select>

                        <input
                            type="number"
                            title="Font size (pt)"
                            min={1}
                            max={512}
                            step="any"
                            value={activeEditingAnn?.fontSize ?? fontSize}
                            onMouseDown={(e) => e.stopPropagation()}
                            onChange={(e) => {
                                const val = Number(e.target.value);
                                setFontSize(val);
                                if (activeEditingAnn) updateAnnotation(activeEditingAnn.id, { fontSize: val });
                            }}
                            className="h-7 w-14 rounded-md border border-slate-200 bg-white px-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />

                        <input
                            type="color"
                            title="Text color"
                            value={activeEditingAnn?.color ?? textColor}
                            onMouseDown={(e) => e.stopPropagation()}
                            onChange={(e) => {
                                setTextColor(e.target.value);
                                if (activeEditingAnn) updateAnnotation(activeEditingAnn.id, { color: e.target.value });
                            }}
                            className="h-7 w-7 cursor-pointer rounded-md border border-slate-200 p-0.5"
                        />

                        <button
                            type="button"
                            title="Bold" disabled={activeEditingAnn?.fontFamily === 'Original'}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                                const next = !(activeEditingAnn?.bold ?? textBold);
                                setTextBold(next);
                                if (activeEditingAnn) updateAnnotation(activeEditingAnn.id, { bold: next });
                            }}
                            className={cn(
                                'flex h-7 w-7 items-center justify-center rounded-md border text-xs cursor-pointer',
                                (activeEditingAnn?.bold ?? textBold)
                                    ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                                    : 'border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700'
                            )}
                        >
                            <Bold className="h-3.5 w-3.5" />
                        </button>

                        <button
                            type="button"
                            title="Italic" disabled={activeEditingAnn?.fontFamily === 'Original'}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                                const next = !(activeEditingAnn?.italic ?? textItalic);
                                setTextItalic(next);
                                if (activeEditingAnn) updateAnnotation(activeEditingAnn.id, { italic: next });
                            }}
                            className={cn(
                                'flex h-7 w-7 items-center justify-center rounded-md border text-xs cursor-pointer',
                                (activeEditingAnn?.italic ?? textItalic)
                                    ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                                    : 'border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700'
                            )}
                        >
                            <Italic className="h-3.5 w-3.5" />
                        </button>
                        {activeEditingAnn && (
                            <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                title="Clear the entire line and keep editing"
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => {
                                    updateAnnotation(activeEditingAnn.id, { text: '' });
                                    textInputRef.current?.focus({ preventScroll: true });
                                }}
                            >
                                <Eraser className="size-3.5" /> Clear text
                            </Button>
                        )}
                    </div>
                )}

                {pdfDoc && (
                    <div className="flex items-center gap-1.5">
                        <div className="hidden items-center gap-1 rounded-lg border border-slate-200 px-1 py-0.5 md:flex dark:border-slate-700">
                            <button
                                type="button"
                                onClick={() => setScale((s) => Math.max(0.75, +(s - 0.15).toFixed(2)))}
                                className="rounded p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
                            >
                                <ZoomOut className="h-3.5 w-3.5" />
                            </button>
                            <span className="min-w-[38px] text-center text-2xs font-medium text-slate-600 dark:text-slate-300">
                                {Math.round(scale * 100)}%
                            </span>
                            <button
                                type="button"
                                onClick={() => setScale((s) => Math.min(2.2, +(s + 0.15).toFixed(2)))}
                                className="rounded p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
                            >
                                <ZoomIn className="h-3.5 w-3.5" />
                            </button>
                        </div>

                        <div className="flex items-center gap-1 rounded-lg border border-slate-200 px-1 py-0.5 dark:border-slate-700">
                            <button
                                type="button"
                                disabled={currentOrderIndex === 0}
                                onClick={() => {
                                    if (editingAnnotationId) finishEditingCurrent(editingAnnotationId);
                                    setCurrentOrderIndex((i) => Math.max(0, i - 1));
                                }}
                                className="rounded p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                            >
                                <ChevronLeft className="h-3.5 w-3.5" />
                            </button>
                            <span className="px-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                                {currentOrderIndex + 1}/{pageOrder.length}
                            </span>
                            <button
                                type="button"
                                disabled={currentOrderIndex >= pageOrder.length - 1}
                                onClick={() => {
                                    if (editingAnnotationId) finishEditingCurrent(editingAnnotationId);
                                    setCurrentOrderIndex((i) => Math.min(pageOrder.length - 1, i + 1));
                                }}
                                className="rounded p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                            >
                                <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                        </div>

                        {annotations.length > 0 && (
                            <Button
                                type="button"
                                size="xs"
                                variant="ghost"
                                title="Undo last edit"
                                onClick={() => {
                                    setEditingAnnotationId(null);
                                    setAnnotations((prev) => prev.slice(0, -1));
                                }}
                            >
                                <Undo2 className="h-3.5 w-3.5" />
                            </Button>
                        )}

                        <Button
                            type="button"
                            size="sm"
                            className="bg-blue-600 text-white hover:bg-blue-700"
                            onClick={() => {
                                if (editingAnnotationId) finishEditingCurrent(editingAnnotationId);
                                setSaveModalOpen(true);
                            }}
                        >
                            <Save className="h-3.5 w-3.5" />
                            Save PDF
                            {annotations.length > 0 && (
                                <span className="ml-1 rounded-full bg-white/20 px-1.5 text-[10px]">
                                    {annotations.length}
                                </span>
                            )}
                        </Button>
                    </div>
                )}
            </div>

            {/* Full-Page Workspace Stage */}
            {loadError && (
                <div role="alert" className="rounded-xl bg-red-50 px-4 py-2 text-xs text-red-700">{loadError}</div>
            )}
            {!pdfDoc && !loadingPdf ? (
                <div className="flex flex-1 items-center justify-center p-6">
                    <Card className="w-full max-w-xl p-8 text-center">
                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950/60">
                            <FileUp className="h-7 w-7" />
                        </div>
                        <h1 className="mt-4 text-lg font-bold text-slate-900 dark:text-white">
                            Full-Page Inline PDF Editor
                        </h1>
                        <p className="mt-1 text-xs text-slate-500">
                            Click directly on any existing text in your PDF to edit it inline with matched font &amp;
                            size, add highlights or visual covers, sign, and reorder pages.
                        </p>

                        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
                            <Button
                                type="button"
                                className="bg-blue-600 text-white hover:bg-blue-700"
                                onClick={() => fileInputRef.current?.click()}
                            >
                                <FileUp className="h-4 w-4" />
                                Upload PDF from Computer
                            </Button>
                            <Button type="button" variant="outline" onClick={() => setOpenFileModal(true)}>
                                <FolderOpen className="h-4 w-4" />
                                Search in Documents
                            </Button>
                        </div>
                    </Card>
                </div>
            ) : loadingPdf ? (
                <div className="flex flex-1 items-center justify-center text-xs text-slate-500">
                    Rendering full-page PDF workspace...
                </div>
            ) : (
                <div className="flex flex-1 flex-col items-center overflow-auto px-4 py-6">


                    <div className="mb-3 flex flex-wrap items-center justify-between gap-3 w-full max-w-4xl text-xs text-slate-500">
                        <Badge variant="default">
                            {activeTool === 'edit_text'
                                ? 'Edit text inline · Choose another font to change bold or italic'
                                : `Click anywhere on the page to place ${activeTool === 'redact' ? 'a black box' : activeTool.replace('_', ' ')}`}
                        </Badge>
                        {approximatePreview && (
                            <span role="status">Typing uses a preview font. Press Enter to see the PDF preview.</span>
                        )}
                        <span>Edits and covers leave original text recoverable. Do not use for secure redaction.</span>
                        <div className="flex items-center gap-1.5">
                            <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                disabled={currentOrderIndex === 0}
                                onClick={() => moveCurrentPage(-1)}
                            >
                                Move Page Earlier
                            </Button>
                            <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                disabled={currentOrderIndex >= pageOrder.length - 1}
                                onClick={() => moveCurrentPage(1)}
                            >
                                Move Page Later
                            </Button>
                            <Button
                                type="button"
                                size="xs"
                                variant="danger"
                                disabled={pageOrder.length <= 1}
                                onClick={removeCurrentPage}
                            >
                                <Trash2 className="h-3 w-3" /> Delete Page
                            </Button>
                        </div>
                    </div>

                    {/* Full-Page Centered PDF Canvas + Precision Inline Text Layer */}
                    <div
                        ref={overlayRef}
                        onClick={handleCanvasClick}
                        className={cn(
                            'relative inline-block rounded-sm bg-white shadow-xl ring-1 ring-slate-300 dark:ring-slate-700',
                            activeTool === 'edit_text' ? 'cursor-default' : 'cursor-crosshair'
                        )}
                    >
                        <canvas ref={canvasRef} className="block bg-white" />

                        {/* Hoverable Existing Text Lines */}
                        {activeTool === 'edit_text' &&
                            textLines.map((line) => {
                                if (editedLineKeys.has(line.key)) return null;
                                return (
                                    <div
                                        key={line.key}
                                        onClick={(e) => startInlineEditLine(line, e)}
                                        title={`Click to edit (${line.fontFamily} ${line.fontSizePt}pt${line.bold ? ' Bold' : ''}${line.italic ? ' Italic' : ''})`}
                                        style={{
                                            left: `${line.x * 100}%`,
                                            top: `${line.y * 100}%`,
                                            width: `${line.width * 100}%`,
                                            height: `${line.height * 100}%`,
                                        }}
                                        className="absolute cursor-text rounded-[2px] border border-transparent transition-colors hover:border-blue-500/80 hover:bg-blue-500/5"
                                    />
                                );
                            })}

                        {/* Placed & Inline-Edited Annotations */}
                        {pageAnnotations.map((ann) => {
                            const isEditingThis = editingAnnotationId === ann.id;
                            // Exact CSS pixel size matching PDF point size at current viewport scale
                            const exactPx = (ann.fontSize || 11) * scale;
                            const original = ann.fontFamily === 'Original';
                            const face = !isEditingThis && original && ann.fontId ? previewFonts.current.get(ann.fontId) : undefined;
                            const glyphs = Array.from(ann.text || '', char => face?.chars.get(char));
                            const mapped = face !== undefined && glyphs.every(Boolean);
                            const previewText = mapped ? glyphs.join('') : ann.text;
                            const previewStyle = {
                                fontFamily: mapped ? face.family : cssFontFor(ann.fontFamily, original ? ann.displayFontCss : undefined),
                                fontSize: exactPx,
                                fontWeight: !mapped && ann.bold ? 700 : 400,
                                fontStyle: !mapped && ann.italic ? 'italic' : 'normal',
                                lineHeight: 1.05,
                                color: ann.color || '#111827',
                            };

                            return (
                                <div
                                    key={ann.id}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        if (ann.type === 'edit_text' || ann.type === 'text') {
                                            if (editingAnnotationId && editingAnnotationId !== ann.id) {
                                                finishEditingCurrent(editingAnnotationId);
                                            }
                                            setEditingAnnotationId(ann.id);
                                        }
                                    }}
                                    style={{
                                        left: `${ann.x * 100}%`,
                                        top: `${ann.y * 100}%`,
                                        minWidth: ann.width ? `${ann.width * 100}%` : undefined,
                                        maxWidth:
                                            ann.type === 'edit_text' || ann.type === 'text'
                                                ? `${Math.max(10, (1 - ann.x - 0.03) * 100)}%`
                                                : undefined,
                                        height:
                                            ann.type === 'edit_text' || ann.type === 'text'
                                                ? ann.height
                                                    ? `${ann.height * 100}%`
                                                    : undefined
                                                : ann.height
                                                  ? `${ann.height * 100}%`
                                                  : undefined,
                                    }}
                                    className={cn(
                                        'group absolute flex items-center',
                                        isEditingThis && 'z-10',
                                        ann.type === 'edit_text' && 'cursor-text rounded-[1px] bg-white shadow-[2px_0_0_white,-1px_0_0_white]',
                                        ann.type === 'edit_text' && (isEditingThis || ann.text) && 'ring-1 ring-blue-400/50',
                                        ann.type === 'text' &&
                                            'ring-1 ring-transparent hover:ring-blue-400 rounded-[1px]',
                                        ann.type === 'highlight' && 'bg-yellow-300/60 mix-blend-multiply',
                                        ann.type === 'whiteout' && 'bg-white ring-1 ring-slate-200',
                                        ann.type === 'redact' && 'bg-slate-950'
                                    )}
                                >
                                    {(ann.type === 'edit_text' || ann.type === 'text') &&
                                        (isEditingThis ? (
                                            <div className="inline-grid min-w-[2ch] flex-1 grid-cols-[minmax(0,1fr)] items-center" style={previewStyle}>
                                                {/* Only measure here. The native input paints both text and caret. */}
                                                <span
                                                    aria-hidden="true"
                                                    className="invisible col-start-1 row-start-1 w-max whitespace-pre pr-1"
                                                >
                                                    {ann.text || ' '}
                                                </span>
                                                <input
                                                    ref={textInputRef}
                                                    type="text"
                                                    size={1}
                                                    aria-label="Edit PDF text"
                                                    autoComplete="off"
                                                    spellCheck={false}
                                                    value={ann.text ?? ''}
                                                    onChange={(event) => updateAnnotation(ann.id, { text: event.target.value })}
                                                    onKeyDown={(event) => {
                                                        event.stopPropagation();
                                                        if (event.nativeEvent.isComposing) return;
                                                        if (event.key === 'Enter' || event.key === 'Escape') {
                                                            event.preventDefault();
                                                            finishEditingCurrent(ann.id);
                                                        }
                                                    }}
                                                    className="col-start-1 row-start-1 w-full min-w-[2ch] rounded-[1px] border-0 bg-transparent p-0 text-left caret-current outline-none ring-1 ring-blue-500"
                                                />
                                            </div>
                                        ) : (
                                            <span
                                                style={previewStyle}
                                                className="cursor-text whitespace-pre"
                                            >
                                                {previewText || ' '}
                                            </span>
                                        ))}

                                    {ann.type === 'signature' && ann.imageData && (
                                        <img
                                            src={ann.imageData}
                                            alt="Signature"
                                            className="h-full w-full object-contain"
                                        />
                                    )}

                                    {(ann.type !== 'edit_text' || isEditingThis || ann.text) && (
                                        <button
                                            type="button"
                                            title={ann.type === 'edit_text' ? 'Delete text' : 'Remove annotation'}
                                            aria-label={ann.type === 'edit_text' ? 'Delete text' : 'Remove annotation'}
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                deleteAnnotation(ann);
                                            }}
                                            className={cn(
                                                'absolute -top-2.5 -right-2.5 z-10 h-5 w-5 cursor-pointer items-center justify-center rounded-full bg-red-600 text-white shadow hover:bg-red-700',
                                                isEditingThis ? 'flex' : 'hidden group-hover:flex'
                                            )}
                                        >
                                            <X className="h-3 w-3" />
                                        </button>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Open / Switch PDF Modal */}
            <Modal
                open={openFileModal}
                onClose={() => setOpenFileModal(false)}
                title="Open PDF in Editor"
                description="Choose an existing PDF from Documents or upload a file from your computer."
            >
                <div className="space-y-4">
                    <div>
                        <Label className="mb-1.5">Search Documents Library</Label>
                        <DocumentSearchCombobox
                            fileType="pdf"
                            mode="single"
                            initialSuggestions={pdfDocuments}
                            selectedId={selectedDocId}
                            onSelectSingle={(doc) => {
                                if (!doc) {
                                    setSelectedDocId('');
                                    return;
                                }
                                setLocalFile(null);
                                setSelectedDocId(doc.id);
                                setOutputName(`edited-${doc.name}`);
                                setOpenFileModal(false);
                            }}
                            placeholder="Search PDF files by name or folder..."
                        />
                    </div>
                    <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                        <Button
                            type="button"
                            className="w-full bg-blue-600 text-white hover:bg-blue-700"
                            onClick={() => fileInputRef.current?.click()}
                        >
                            <FileUp className="h-4 w-4" />
                            Upload Local PDF File
                        </Button>
                    </div>
                </div>
            </Modal>

            {/* Save Edited PDF Modal */}
            <Modal
                open={saveModalOpen}
                onClose={() => setSaveModalOpen(false)}
                title="Save Edited PDF to Documents"
                description={`Apply ${annotations.length} edit(s) across ${pageOrder.length} page(s) and store in your workspace.`}
            >
                <form onSubmit={saveEditedPdf} className="space-y-4">
                    <div>
                        <Label htmlFor="save-name">Output Filename</Label>
                        <Input
                            id="save-name"
                            value={outputName}
                            onChange={(e) => setOutputName(e.target.value)}
                            required
                            className="mt-1"
                        />
                    </div>
                    <div>
                        <Label htmlFor="save-folder">Destination Folder</Label>
                        <Select
                            id="save-folder"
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
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setSaveModalOpen(false)}>
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={saving}
                            className="bg-blue-600 text-white hover:bg-blue-700"
                        >
                            {saving ? 'Saving PDF...' : 'Save to Documents'}
                        </Button>
                    </div>
                </form>
            </Modal>

            {/* Signature Drawing Modal */}
            <Modal
                open={sigModalOpen}
                onClose={() => setSigModalOpen(false)}
                title="Draw Your Signature"
                description="Draw with your mouse or trackpad, then click anywhere on the PDF page to stamp it."
            >
                <div className="space-y-4">
                    <canvas
                        ref={sigCanvasRef}
                        width={440}
                        height={160}
                        onPointerDown={startSig}
                        onPointerMove={moveSig}
                        onPointerUp={endSig}
                        onPointerLeave={endSig}
                        className="w-full touch-none rounded-xl border border-slate-300 bg-white cursor-crosshair"
                    />
                    <div className="flex justify-between">
                        <Button type="button" variant="outline" size="sm" onClick={clearSigCanvas}>
                            Clear
                        </Button>
                        <div className="flex gap-2">
                            <Button type="button" variant="outline" size="sm" onClick={() => setSigModalOpen(false)}>
                                Cancel
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                className="bg-blue-600 text-white hover:bg-blue-700"
                                onClick={applyDrawnSignature}
                            >
                                Use Signature
                            </Button>
                        </div>
                    </div>
                </div>
            </Modal>
        </div>
    );
}
