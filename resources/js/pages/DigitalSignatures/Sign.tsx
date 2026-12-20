import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Head, router, usePage } from '@inertiajs/react';
import * as pdfjsLib from 'pdfjs-dist';
import {
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Clock,
    Download,
    GripVertical,
    ImageUp,
    Loader2,
    Move,
    PanelLeftClose,
    PanelLeftOpen,
    PenTool,
    Plus,
    RotateCcw,
    ShieldCheck,
    Target,
    Trash2,
    Type,
    X,
    ZoomIn,
    ZoomOut,
} from 'lucide-react';
import { BrandLogo } from '@/components/AppHeader';
import { Button, Card, Input, Label } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';
import type { PageProps } from '@/types';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
).toString();

export interface SignatureFieldBox {
    page: number;
    x: number;
    y: number;
    width: number;
    height: number;
    label?: string;
}

export interface PlacedSignature {
    id: string;
    page: number;
    x: number;
    y: number;
    width: number;
    height: number;
    requiredFieldIndex?: number;
}

interface CoSignerPlacement {
    page: number;
    x: number;
    y: number;
    width: number;
    height: number;
    signer_name: string;
    signed_at: string | null;
}

type SignatureFontChoice = 'script' | 'serif' | 'modern';

type SignatureMode = 'drawn' | 'typed' | 'uploaded';

const ACCEPTED_SIGNATURE_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_SIGNATURE_IMAGE_BYTES = 5 * 1024 * 1024;
/** Mirrors DigitalSignatureService::MAX_SIGNATURE_DATA_LENGTH on the server. */
const MAX_SIGNATURE_DATA_LENGTH = 3_000_000;

const INK_COLORS = [
    { value: '#0F172A', label: 'Midnight Navy' },
    { value: '#1D4ED8', label: 'Royal Blue' },
    { value: '#000000', label: 'Jet Black' },
];

const FONT_CHOICES: { value: SignatureFontChoice; label: string; cssFont: string }[] = [
    {
        value: 'script',
        label: 'Signature Script',
        cssFont: '"Brush Script MT", "Segoe Script", "Lucida Handwriting", Georgia, cursive',
    },
    {
        value: 'serif',
        label: 'Classic Serif',
        cssFont: '"Times New Roman", Georgia, Cambria, serif',
    },
    {
        value: 'modern',
        label: 'Modern Italic',
        cssFont: '"Segoe UI", Helvetica, Arial, sans-serif',
    },
];

function cssFontForChoice(choice: SignatureFontChoice): string {
    return FONT_CHOICES.find((f) => f.value === choice)?.cssFont ?? FONT_CHOICES[0].cssFont;
}

function formatUtcTimestampPreview(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(
        date.getUTCHours()
    )}:${pad(date.getUTCMinutes())} UTC`;
}

/**
 * Auto-crop surrounding transparent pixels from the signature pad canvas so the drawn strokes
 * fill the placed signature area crisply without wasted empty whitespace.
 */
function exportTrimmedCanvasPng(sourceCanvas: HTMLCanvasElement): string | null {
    const ctx = sourceCanvas.getContext('2d');
    if (!ctx) return null;

    const { width, height } = sourceCanvas;
    const { data } = ctx.getImageData(0, 0, width, height);

    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const alpha = data[(y * width + x) * 4 + 3];
            if (alpha > 12) {
                if (x < minX) minX = x;
                if (y < minY) minY = y;
                if (x > maxX) maxX = x;
                if (y > maxY) maxY = y;
            }
        }
    }

    if (maxX < minX || maxY < minY) {
        return null;
    }

    const pad = 10;
    const cropX = Math.max(0, minX - pad);
    const cropY = Math.max(0, minY - pad);
    const cropW = Math.min(width - cropX, maxX - minX + 1 + pad * 2);
    const cropH = Math.min(height - cropY, maxY - minY + 1 + pad * 2);

    const out = document.createElement('canvas');
    out.width = Math.max(1, cropW);
    out.height = Math.max(1, cropH);
    const outCtx = out.getContext('2d');
    if (!outCtx) return sourceCanvas.toDataURL('image/png');

    outCtx.drawImage(sourceCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
    return out.toDataURL('image/png');
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const objectUrl = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            URL.revokeObjectURL(objectUrl);
            resolve(img);
        };
        img.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            reject(new Error('This image could not be read. Try a PNG or JPG file.'));
        };
        img.src = objectUrl;
    });
}

/**
 * Turn an uploaded photo or scan of a signature into a compact, trimmed PNG.
 * Optionally makes the light paper background transparent so only the ink is stamped.
 */
async function prepareUploadedSignature(file: File, removeBackground: boolean): Promise<string | null> {
    const img = await loadImageFromFile(file);
    const scale = Math.min(1, 1200 / img.naturalWidth, 480 / img.naturalHeight);
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0, width, height);

    if (removeBackground) {
        const imageData = ctx.getImageData(0, 0, width, height);
        const pixels = imageData.data;
        for (let i = 0; i < pixels.length; i += 4) {
            const luminance = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
            if (luminance >= 225) {
                pixels[i + 3] = 0;
            } else if (luminance > 185) {
                // Feather the edge of the strokes instead of leaving a hard halo
                pixels[i + 3] = Math.round(pixels[i + 3] * ((225 - luminance) / 40));
            }
        }
        ctx.putImageData(imageData, 0, 0);
    }

    return exportTrimmedCanvasPng(canvas);
}

function PdfPageSurface({
    pdfDoc,
    pageNumber,
    targetWidthPx,
    isSignedReadOnly,
    requiredFields,
    coSignerPlacements,
    placements,
    selectedPlacementId,
    onSelectPlacement,
    onUpdatePlacement,
    onRemovePlacement,
    onDropNewSignature,
    onSnapToRequiredField,
    signaturePreviewNode,
    displayName,
    includeTimestamp,
    timestampPreview,
    registerPageRef,
    onVisiblePage,
}: {
    pdfDoc: pdfjsLib.PDFDocumentProxy;
    pageNumber: number;
    targetWidthPx: number;
    isSignedReadOnly: boolean;
    requiredFields: { field: SignatureFieldBox; globalIndex: number }[];
    coSignerPlacements: CoSignerPlacement[];
    placements: PlacedSignature[];
    selectedPlacementId: string | null;
    onSelectPlacement: (id: string | null) => void;
    onUpdatePlacement: (id: string, patch: Partial<PlacedSignature>) => void;
    onRemovePlacement: (id: string) => void;
    onDropNewSignature: (page: number, normX: number, normY: number) => void;
    onSnapToRequiredField: (field: SignatureFieldBox, globalIndex: number) => void;
    signaturePreviewNode: React.ReactNode;
    displayName: string;
    includeTimestamp: boolean;
    timestampPreview: string;
    registerPageRef: (page: number, el: HTMLDivElement | null) => void;
    onVisiblePage: (page: number) => void;
}) {
    const wrapperRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [pageAspectRatio, setPageAspectRatio] = useState<number>(1.4142);
    const [dragOverPage, setDragOverPage] = useState(false);

    // Drag / Resize state for placed signature boxes
    const interactionRef = useRef<{
        id: string;
        type: 'move' | 'resize';
        startClientX: number;
        startClientY: number;
        origX: number;
        origY: number;
        origW: number;
        origH: number;
    } | null>(null);

    useEffect(() => {
        let cancelled = false;
        let renderTask: pdfjsLib.RenderTask | null = null;

        const render = async () => {
            try {
                const page = await pdfDoc.getPage(pageNumber);
                if (cancelled || !canvasRef.current) return;

                const baseVp = page.getViewport({ scale: 1.0 });
                const ratio = baseVp.height / Math.max(1, baseVp.width);
                setPageAspectRatio(ratio);

                const cssScale = Math.max(0.5, targetWidthPx / Math.max(1, baseVp.width));
                const dpr = Math.min(window.devicePixelRatio || 1, 2);
                const renderVp = page.getViewport({ scale: cssScale * dpr });

                const canvas = canvasRef.current;
                const ctx = canvas.getContext('2d');
                if (!ctx) return;

                canvas.width = Math.round(renderVp.width);
                canvas.height = Math.round(renderVp.height);
                canvas.style.width = `${Math.round(baseVp.width * cssScale)}px`;
                canvas.style.height = `${Math.round(baseVp.height * cssScale)}px`;

                renderTask = page.render({
                    canvasContext: ctx,
                    viewport: renderVp,
                    canvas,
                });
                await renderTask.promise;
            } catch {
                // Ignore canceled render tasks during rapid zoom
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
    }, [pdfDoc, pageNumber, targetWidthPx]);

    // Track active page on scroll via IntersectionObserver
    useEffect(() => {
        const el = wrapperRef.current;
        if (!el || typeof IntersectionObserver === 'undefined') return;
        const obs = new IntersectionObserver(
            (entries) => {
                for (const entry of entries) {
                    if (entry.isIntersecting && entry.intersectionRatio >= 0.35) {
                        onVisiblePage(pageNumber);
                    }
                }
            },
            { threshold: [0.35, 0.65] }
        );
        obs.observe(el);
        return () => obs.disconnect();
    }, [pageNumber, onVisiblePage]);

    // Pointer move / up handlers for smooth drag-repositioning & corner resizing
    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        const active = interactionRef.current;
        if (!active || !wrapperRef.current) return;

        const rect = wrapperRef.current.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const dx = (e.clientX - active.startClientX) / rect.width;
        const dy = (e.clientY - active.startClientY) / rect.height;

        if (active.type === 'move') {
            const nextX = Math.max(0, Math.min(1 - active.origW, active.origX + dx));
            const nextY = Math.max(0, Math.min(1 - active.origH, active.origY + dy));
            onUpdatePlacement(active.id, { x: nextX, y: nextY });
        } else {
            const nextW = Math.max(0.11, Math.min(0.85, Math.min(1 - active.origX, active.origW + dx)));
            const nextH = Math.max(0.045, Math.min(0.45, Math.min(1 - active.origY, active.origH + dy)));
            onUpdatePlacement(active.id, { width: nextW, height: nextH });
        }
    };

    const handlePointerUp = () => {
        interactionRef.current = null;
    };

    return (
        <div
            ref={(el) => {
                wrapperRef.current = el;
                registerPageRef(pageNumber, el);
            }}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            onClick={() => onSelectPlacement(null)}
            onDragOver={(e) => {
                if (isSignedReadOnly) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                if (!dragOverPage) setDragOverPage(true);
            }}
            onDragLeave={() => setDragOverPage(false)}
            onDrop={(e) => {
                if (isSignedReadOnly || !wrapperRef.current) return;
                e.preventDefault();
                setDragOverPage(false);
                const rect = wrapperRef.current.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) return;
                const normX = (e.clientX - rect.left) / rect.width;
                const normY = (e.clientY - rect.top) / rect.height;
                onDropNewSignature(pageNumber, normX, normY);
            }}
            style={{
                width: `${targetWidthPx}px`,
                minHeight: `${Math.round(targetWidthPx * pageAspectRatio)}px`,
            }}
            className={cn(
                'relative mx-auto select-none bg-white shadow-[0_1px_4px_rgba(25,24,35,0.18)] ring-1 transition-shadow',
                dragOverPage
                    ? 'ring-2 ring-blue-600'
                    : 'ring-slate-300/90 dark:ring-slate-700'
            )}
        >
            {/* Page badge in corner */}
            <div className="pointer-events-none absolute top-2.5 right-2.5 z-10 rounded-xs bg-slate-900/70 px-2 py-0.5 text-[10px] font-medium text-white">
                Page {pageNumber}
            </div>

            {/* Drag-over drop prompt */}
            {dragOverPage && !isSignedReadOnly && (
                <div className="pointer-events-none absolute inset-0 z-20 flex items-start justify-center bg-blue-600/5 pt-4">
                    <div className="rounded-xs bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white shadow-md">
                        Drop to place your signature on page {pageNumber}
                    </div>
                </div>
            )}

            <canvas ref={canvasRef} className="block bg-white" />

            {/* Co-signers' already-completed placements (read-only reference) */}
            {!isSignedReadOnly &&
                coSignerPlacements.map((cp, idx) => (
                    <div
                        key={`cosigner-${idx}`}
                        style={{
                            left: `${cp.x * 100}%`,
                            top: `${cp.y * 100}%`,
                            width: `${cp.width * 100}%`,
                            height: `${cp.height * 100}%`,
                        }}
                        className="pointer-events-none absolute flex flex-col justify-end rounded-xs border border-emerald-400 bg-emerald-50/80 px-2 py-1 text-[10px] text-emerald-900"
                    >
                        <div className="truncate font-semibold">Signed by {cp.signer_name}</div>
                    </div>
                ))}

            {/* Sender-designated Required Signature Target Areas */}
            {!isSignedReadOnly &&
                requiredFields.map(({ field, globalIndex }) => {
                    const alreadyFilled = placements.some(
                        (p) =>
                            p.requiredFieldIndex === globalIndex ||
                            (Math.abs(p.x - field.x) < 0.06 && Math.abs(p.y - field.y) < 0.05)
                    );
                    if (alreadyFilled) return null;

                    return (
                        <div
                            key={`req-${globalIndex}`}
                            onClick={(e) => {
                                e.stopPropagation();
                                onSnapToRequiredField(field, globalIndex);
                            }}
                            onDragOver={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                            }}
                            onDrop={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setDragOverPage(false);
                                onSnapToRequiredField(field, globalIndex);
                            }}
                            style={{
                                left: `${field.x * 100}%`,
                                top: `${field.y * 100}%`,
                                width: `${field.width * 100}%`,
                                height: `${field.height * 100}%`,
                            }}
                            title={field.label || 'Required signature'}
                            className="group absolute z-10 flex cursor-pointer items-stretch rounded-xs border border-[#d9a400] bg-[#ffe98a]/85 shadow-md transition-colors hover:bg-[#ffdf5c]"
                        >
                            <span className="flex flex-col items-center justify-center gap-0.5 bg-[#ffcc19] px-2 text-[11px] font-bold tracking-wide text-[#3d2c00] uppercase">
                                Sign
                                <PenTool className="h-3.5 w-3.5" />
                            </span>
                            <span className="flex min-w-0 flex-1 flex-col justify-center px-2 text-left">
                                <span className="truncate text-2xs font-bold text-[#3d2c00]">
                                    {field.label || 'Required signature'}
                                </span>
                                <span className="truncate text-[10px] text-[#5c4500]">Click or drop your signature</span>
                            </span>
                        </div>
                    );
                })}

            {/* Interactive Placed Draggable & Resizable Signature Stamps */}
            {!isSignedReadOnly &&
                placements.map((pl) => {
                    const isSelected = selectedPlacementId === pl.id;
                    return (
                        <div
                            key={pl.id}
                            onClick={(e) => {
                                e.stopPropagation();
                                onSelectPlacement(pl.id);
                            }}
                            onPointerDown={(e) => {
                                e.stopPropagation();
                                onSelectPlacement(pl.id);
                                e.currentTarget.setPointerCapture(e.pointerId);
                                interactionRef.current = {
                                    id: pl.id,
                                    type: 'move',
                                    startClientX: e.clientX,
                                    startClientY: e.clientY,
                                    origX: pl.x,
                                    origY: pl.y,
                                    origW: pl.width,
                                    origH: pl.height,
                                };
                            }}
                            style={{
                                left: `${pl.x * 100}%`,
                                top: `${pl.y * 100}%`,
                                width: `${pl.width * 100}%`,
                                height: `${pl.height * 100}%`,
                            }}
                            className={cn(
                                'group absolute z-20 flex cursor-move touch-none flex-col justify-between rounded-xs px-2 py-1 transition-shadow',
                                isSelected
                                    ? 'bg-blue-50/40 ring-2 ring-blue-600 shadow-lg'
                                    : 'bg-white/40 ring-1 ring-blue-600/60 hover:bg-blue-50/30 hover:ring-2 hover:ring-blue-600'
                            )}
                        >
                            {/* Floating Action Pill */}
                            <div
                                className={cn(
                                    'absolute -top-7 left-0 flex items-center gap-1 rounded-xs bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-white shadow-md',
                                    isSelected ? 'flex' : 'hidden group-hover:flex'
                                )}
                            >
                                <Move className="h-3 w-3" />
                                <span>Drag to position</span>
                                <button
                                    type="button"
                                    title="Remove this signature placement"
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onRemovePlacement(pl.id);
                                    }}
                                    className="ml-1 rounded p-0.5 text-slate-300 hover:bg-red-600 hover:text-white cursor-pointer"
                                >
                                    <X className="h-3 w-3" />
                                </button>
                            </div>

                            {/* Signature Visual Area */}
                            <div className="flex min-h-0 flex-1 items-end overflow-hidden pb-0.5">
                                {signaturePreviewNode}
                            </div>

                            {/* Baseline + Displayed Name + Optional Timestamp */}
                            <div className="shrink-0 border-t border-slate-400/80 pt-0.5 leading-tight">
                                <div className="truncate text-[10px] font-bold text-slate-900">
                                    {displayName.trim() || 'Signer'}
                                </div>
                                {includeTimestamp && (
                                    <div className="truncate text-[9px] text-slate-600">
                                        {timestampPreview}
                                    </div>
                                )}
                            </div>

                            {/* Bottom-Right Resize Handle */}
                            <div
                                title="Drag corner to resize signature"
                                onPointerDown={(e) => {
                                    e.stopPropagation();
                                    onSelectPlacement(pl.id);
                                    e.currentTarget.setPointerCapture(e.pointerId);
                                    interactionRef.current = {
                                        id: pl.id,
                                        type: 'resize',
                                        startClientX: e.clientX,
                                        startClientY: e.clientY,
                                        origX: pl.x,
                                        origY: pl.y,
                                        origW: pl.width,
                                        origH: pl.height,
                                    };
                                }}
                                className="absolute -right-1.5 -bottom-1.5 flex h-4 w-4 cursor-nwse-resize items-center justify-center rounded-full border border-white bg-blue-600 shadow-xs"
                            >
                                <span className="h-1.5 w-1.5 rounded-full bg-white" />
                            </div>
                        </div>
                    );
                })}
        </div>
    );
}

export default function ExternalSign({
    token,
    signer,
    coSignerPlacements = [],
    signatureRequest,
}: {
    token: string;
    signer: {
        id: string;
        name: string;
        email: string;
        role: string;
        status: string;
        signed_at: string | null;
        display_name?: string;
        include_timestamp?: boolean;
        required_fields?: SignatureFieldBox[];
        placements?: PlacedSignature[];
    };
    coSignerPlacements?: CoSignerPlacement[];
    signatureRequest: {
        id: string;
        title: string;
        message: string | null;
        status: string;
        organization_name: string;
        document_name: string;
        is_completed?: boolean;
    };
}) {
    const { flash } = usePage<PageProps>().props;
    const isSigned = signer.status === 'signed';
    const isDeclined = signer.status === 'declined';
    const isClosed =
        !isSigned &&
        (isDeclined || ['declined', 'voided', 'completed'].includes(signatureRequest.status));
    const isReadOnly = isSigned || isClosed;

    // Signature creation controls
    const [mode, setMode] = useState<SignatureMode>('drawn');
    const [typedSignature, setTypedSignature] = useState(signer.name);
    const [fontChoice, setFontChoice] = useState<SignatureFontChoice>('script');
    const [inkColor, setInkColor] = useState<string>('#0F172A');

    // Displayed Name & Optional Timestamp controls
    const [displayName, setDisplayName] = useState<string>(signer.display_name || signer.name);
    const [includeTimestamp, setIncludeTimestamp] = useState<boolean>(
        signer.include_timestamp ?? true
    );
    const [timestampPreview, setTimestampPreview] = useState<string>(() =>
        formatUtcTimestampPreview(new Date())
    );

    // Refresh live timestamp preview every 30s while preparing signature
    useEffect(() => {
        if (isSigned) return;
        const id = window.setInterval(() => {
            setTimestampPreview(formatUtcTimestampPreview(new Date()));
        }, 30000);
        return () => window.clearInterval(id);
    }, [isSigned]);

    // Drawn signature pad state
    const padCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const drawingRef = useRef(false);
    const [drawnDataUrl, setDrawnDataUrl] = useState<string | null>(null);

    // Uploaded signature image state
    const [uploadedFile, setUploadedFile] = useState<File | null>(null);
    const [uploadedDataUrl, setUploadedDataUrl] = useState<string | null>(null);
    const [removeUploadBackground, setRemoveUploadBackground] = useState<boolean>(true);
    const [processingUpload, setProcessingUpload] = useState<boolean>(false);
    const [uploadError, setUploadError] = useState<string | null>(null);
    const [uploadDragOver, setUploadDragOver] = useState<boolean>(false);

    useEffect(() => {
        if (!uploadedFile) {
            setUploadedDataUrl(null);
            return;
        }

        let cancelled = false;
        setProcessingUpload(true);
        setUploadError(null);

        prepareUploadedSignature(uploadedFile, removeUploadBackground)
            .then((dataUrl) => {
                if (cancelled) return;
                if (!dataUrl) {
                    setUploadedDataUrl(null);
                    setUploadError(
                        removeUploadBackground
                            ? 'No signature was found in this image. Try turning off "Remove background".'
                            : 'This image appears to be empty.'
                    );
                    return;
                }
                if (dataUrl.length > MAX_SIGNATURE_DATA_LENGTH) {
                    setUploadedDataUrl(null);
                    setUploadError('This image is too detailed. Crop it closer to your signature and try again.');
                    return;
                }
                setUploadedDataUrl(dataUrl);
                setValidationHint(null);
            })
            .catch((err: unknown) => {
                if (cancelled) return;
                setUploadedDataUrl(null);
                setUploadError(err instanceof Error ? err.message : 'This image could not be read.');
            })
            .finally(() => {
                if (!cancelled) setProcessingUpload(false);
            });

        return () => {
            cancelled = true;
        };
    }, [uploadedFile, removeUploadBackground]);

    const chooseSignatureImage = (chosen: File | null | undefined) => {
        if (!chosen) return;
        if (!ACCEPTED_SIGNATURE_IMAGE_TYPES.includes(chosen.type)) {
            setUploadError('Upload a PNG, JPG or WebP image of your signature.');
            return;
        }
        if (chosen.size > MAX_SIGNATURE_IMAGE_BYTES) {
            setUploadError('The image must be 5 MB or smaller.');
            return;
        }
        setUploadError(null);
        setUploadedFile(chosen);
    };

    const removeSignatureImage = () => {
        setUploadedFile(null);
        setUploadedDataUrl(null);
        setUploadError(null);
    };

    // PDF Viewer & Full-Wide Stage state
    const stageContainerRef = useRef<HTMLDivElement | null>(null);
    const pageElementsRef = useRef<Record<number, HTMLDivElement | null>>({});
    const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
    const [numPages, setNumPages] = useState<number>(0);
    const [activePage, setActivePage] = useState<number>(1);
    const [loadingPdf, setLoadingPdf] = useState<boolean>(true);
    const [pdfError, setPdfError] = useState<string | null>(null);
    const [stageWidth, setStageWidth] = useState<number>(1060);
    const [zoomMode, setZoomMode] = useState<'fit_wide' | number>('fit_wide');
    const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);

    // Placements state (drag-and-drop onto any page)
    const requiredFields = useMemo(() => signer.required_fields ?? [], [signer.required_fields]);
    const [placements, setPlacements] = useState<PlacedSignature[]>([]);
    const [selectedPlacementId, setSelectedPlacementId] = useState<string | null>(null);

    // Consent, validation message & inline decline bar
    const [agreed, setAgreed] = useState<boolean>(false);
    const [submitting, setSubmitting] = useState<boolean>(false);
    const [validationHint, setValidationHint] = useState<string | null>(null);
    const [declineOpen, setDeclineOpen] = useState<boolean>(false);
    const [declineReason, setDeclineReason] = useState<string>('');

    // Measure stage container width so Fit Wide truly spans full wide screen
    useEffect(() => {
        const el = stageContainerRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return;
        const obs = new ResizeObserver((entries) => {
            for (const entry of entries) {
                const avail = Math.floor(entry.contentRect.width - 48);
                if (avail > 280) {
                    setStageWidth(avail);
                }
            }
        });
        obs.observe(el);
        return () => obs.disconnect();
    }, [sidebarCollapsed]);

    // Load PDF Document via pdf.js
    useEffect(() => {
        let cancelled = false;
        const loadPdf = async () => {
            setLoadingPdf(true);
            setPdfError(null);
            try {
                const res = await fetch(`/sign/${token}/preview?t=${isSigned ? 'signed' : 'draft'}`);
                if (!res.ok) {
                    throw new Error('Unable to load document for signing.');
                }
                const buffer = await res.arrayBuffer();
                const loaded = await pdfjsLib.getDocument({ data: buffer }).promise;
                if (cancelled) return;
                setPdfDoc(loaded);
                setNumPages(loaded.numPages);
                setActivePage(1);
            } catch (err: any) {
                if (!cancelled) {
                    setPdfError(err?.message || 'Failed to render PDF document.');
                }
            } finally {
                if (!cancelled) {
                    setLoadingPdf(false);
                }
            }
        };

        loadPdf();
        return () => {
            cancelled = true;
        };
    }, [token, isSigned]);

    const targetPageWidthPx = useMemo(() => {
        const wideBase = Math.min(1260, Math.max(320, stageWidth));
        if (zoomMode === 'fit_wide') {
            return wideBase;
        }
        return Math.round(920 * zoomMode);
    }, [stageWidth, zoomMode]);

    const registerPageRef = useCallback((page: number, el: HTMLDivElement | null) => {
        pageElementsRef.current[page] = el;
    }, []);

    const scrollToPage = (page: number) => {
        const clamped = Math.max(1, Math.min(numPages || 1, page));
        setActivePage(clamped);
        pageElementsRef.current[clamped]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    // Signature Pad pointer drawing handlers
    const startDrawing = (e: React.PointerEvent<HTMLCanvasElement>) => {
        const canvas = padCanvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        canvas.setPointerCapture(e.pointerId);
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / Math.max(1, rect.width);
        const scaleY = canvas.height / Math.max(1, rect.height);

        drawingRef.current = true;
        ctx.strokeStyle = inkColor;
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo((e.clientX - rect.left) * scaleX, (e.clientY - rect.top) * scaleY);
    };

    const moveDrawing = (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (!drawingRef.current || !padCanvasRef.current) return;
        const canvas = padCanvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / Math.max(1, rect.width);
        const scaleY = canvas.height / Math.max(1, rect.height);
        ctx.lineTo((e.clientX - rect.left) * scaleX, (e.clientY - rect.top) * scaleY);
        ctx.stroke();
    };

    const finishDrawing = () => {
        if (!drawingRef.current) return;
        drawingRef.current = false;
        if (padCanvasRef.current) {
            const trimmed = exportTrimmedCanvasPng(padCanvasRef.current);
            setDrawnDataUrl(trimmed);
            if (trimmed) setValidationHint(null);
        }
    };

    const clearPad = () => {
        const canvas = padCanvasRef.current;
        if (!canvas) return;
        canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
        setDrawnDataUrl(null);
    };

    const activeSignatureData =
        mode === 'drawn' ? drawnDataUrl : mode === 'uploaded' ? uploadedDataUrl : typedSignature.trim();
    const hasValidSignatureGraphic = Boolean(activeSignatureData);

    // Placement helpers (drag-and-drop, click-to-place, snap-to-required)
    const addPlacementAt = useCallback(
        (
            page: number,
            centerX: number,
            centerY: number,
            dims?: { width: number; height: number; isTopLeft?: boolean; requiredFieldIndex?: number }
        ) => {
            const w = dims?.width ?? 0.24;
            const h = dims?.height ?? (includeTimestamp ? 0.095 : 0.08);
            const rawX = dims?.isTopLeft ? centerX : centerX - w / 2;
            const rawY = dims?.isTopLeft ? centerY : centerY - h / 2;
            const x = Math.max(0.01, Math.min(1 - w - 0.01, rawX));
            const y = Math.max(0.01, Math.min(1 - h - 0.01, rawY));

            const newId = `sig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            setPlacements((prev) => {
                // Replace if snapping to the exact same required field index
                const filtered =
                    dims?.requiredFieldIndex !== undefined
                        ? prev.filter((p) => p.requiredFieldIndex !== dims.requiredFieldIndex)
                        : prev;
                return [
                    ...filtered,
                    {
                        id: newId,
                        page,
                        x,
                        y,
                        width: w,
                        height: h,
                        requiredFieldIndex: dims?.requiredFieldIndex,
                    },
                ];
            });
            setSelectedPlacementId(newId);
            setValidationHint(null);
        },
        [includeTimestamp]
    );

    const updatePlacement = useCallback((id: string, patch: Partial<PlacedSignature>) => {
        setPlacements((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    }, []);

    const removePlacement = useCallback((id: string) => {
        setPlacements((prev) => prev.filter((p) => p.id !== id));
        setSelectedPlacementId((cur) => (cur === id ? null : cur));
    }, []);

    const signaturePreviewNode = useMemo(() => {
        if (mode === 'uploaded') {
            return uploadedDataUrl ? (
                <img
                    src={uploadedDataUrl}
                    alt="Uploaded signature"
                    draggable={false}
                    className="max-h-full max-w-full object-contain object-left"
                />
            ) : (
                <span className="text-2xs italic text-slate-400">
                    Upload a signature image in the panel...
                </span>
            );
        }

        if (mode === 'drawn') {
            return drawnDataUrl ? (
                <img
                    src={drawnDataUrl}
                    alt="Drawn signature"
                    draggable={false}
                    className="max-h-full max-w-full object-contain object-left"
                />
            ) : (
                <span className="text-2xs italic text-slate-400">
                    Draw signature in panel...
                </span>
            );
        }

        return (
            <span
                style={{
                    fontFamily: cssFontForChoice(fontChoice),
                    color: inkColor,
                    fontStyle: 'italic',
                }}
                className="truncate text-xl font-semibold leading-none sm:text-2xl"
            >
                {typedSignature.trim() || signer.name}
            </span>
        );
    }, [mode, drawnDataUrl, uploadedDataUrl, fontChoice, inkColor, typedSignature, signer.name]);

    const submitSignature = (e?: React.FormEvent) => {
        if (e) e.preventDefault();

        if (!hasValidSignatureGraphic) {
            setValidationHint(
                mode === 'drawn'
                    ? 'Please draw your signature on the signature pad first.'
                    : mode === 'uploaded'
                      ? 'Please upload an image of your signature first.'
                      : 'Please type your signature text first.'
            );
            setSidebarCollapsed(false);
            return;
        }

        if (placements.length === 0) {
            setValidationHint(
                'Drag and drop your signature card onto the required signing area on the document (or click "Place on Page").'
            );
            setSidebarCollapsed(false);
            return;
        }

        const unsignedRequiredField = requiredFields.find(
            (field, idx) =>
                !placements.some(
                    (p) =>
                        p.requiredFieldIndex === idx ||
                        (p.page === field.page &&
                            Math.abs(p.x - field.x) < 0.06 &&
                            Math.abs(p.y - field.y) < 0.05)
                )
        );
        if (unsignedRequiredField) {
            setValidationHint(
                `Please sign every required area. Still missing: Page ${unsignedRequiredField.page}${
                    unsignedRequiredField.label ? ` (${unsignedRequiredField.label})` : ''
                }.`
            );
            scrollToPage(unsignedRequiredField.page);
            return;
        }

        if (!agreed) {
            setValidationHint(
                'Please check the electronic signature consent box before completing.'
            );
            setSidebarCollapsed(false);
            return;
        }

        setValidationHint(null);
        setSubmitting(true);

        const signatureData = activeSignatureData!;
        const effectiveName = displayName.trim() || signer.name;

        router.post(
            `/sign/${token}/submit`,
            {
                signature_type: mode,
                signature_data: signatureData,
                display_name: effectiveName,
                signature_color: inkColor,
                signature_font: fontChoice,
                include_timestamp: includeTimestamp,
                placements: placements.map((p) => ({
                    page: p.page,
                    x: Number(p.x.toFixed(4)),
                    y: Number(p.y.toFixed(4)),
                    width: Number(p.width.toFixed(4)),
                    height: Number(p.height.toFixed(4)),
                    show_name: true,
                    display_name: effectiveName,
                    include_timestamp: includeTimestamp,
                })),
            },
            {
                onFinish: () => setSubmitting(false),
            }
        );
    };

    const submitDecline = (e: React.FormEvent) => {
        e.preventDefault();
        if (!declineReason.trim()) return;
        router.post(
            `/sign/${token}/decline`,
            { reason: declineReason.trim() },
            { onSuccess: () => setDeclineOpen(false) }
        );
    };

    const currentZoomNumeric =
        zoomMode === 'fit_wide'
            ? Math.round((targetPageWidthPx / 920) * 100) / 100
            : zoomMode;

    const filledRequiredCount = requiredFields.filter((field, idx) =>
        placements.some(
            (p) =>
                p.requiredFieldIndex === idx ||
                (p.page === field.page && Math.abs(p.x - field.x) < 0.06 && Math.abs(p.y - field.y) < 0.05)
        )
    ).length;

    const stepHeading = (step: number, title: string, aside?: React.ReactNode) => (
        <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2.5 whitespace-nowrap text-sm font-bold text-slate-900 dark:text-white">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-2xs font-bold text-white dark:bg-white dark:text-slate-900">
                    {step}
                </span>
                {title}
            </h2>
            {aside}
        </div>
    );

    const statusStrip = (() => {
        if (flash?.error || validationHint) {
            return {
                tone: 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-900',
                text: flash?.error || validationHint,
                dismissible: Boolean(validationHint),
            };
        }
        if (flash?.success) {
            return {
                tone: 'bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-900',
                text: flash.success,
                dismissible: false,
            };
        }
        if (isSigned) {
            return {
                tone: 'bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-900',
                text: signatureRequest.is_completed
                    ? 'Everyone has signed. Your copy includes all signatures and a certificate of completion.'
                    : 'You have signed. The document will be completed once the remaining recipients sign.',
                dismissible: false,
            };
        }
        if (isClosed) {
            return {
                tone: 'bg-red-50 text-red-900 border-red-200 dark:bg-red-950/60 dark:text-red-200 dark:border-red-900',
                text: isDeclined
                    ? `You declined to sign this document. Contact ${signatureRequest.organization_name} if this was a mistake.`
                    : `This document is no longer accepting signatures. Contact ${signatureRequest.organization_name} if you still need to sign.`,
                dismissible: false,
            };
        }
        return {
            tone: 'bg-white text-slate-700 border-card-rule dark:bg-slate-900 dark:text-slate-300 dark:border-slate-800',
            text:
                requiredFields.length > 0
                    ? `Review the document, sign the ${requiredFields.length === 1 ? 'highlighted area' : `${requiredFields.length} highlighted areas`}, then select Finish.`
                    : 'Review the document, place your signature where it belongs, then select Finish.',
            dismissible: false,
        };
    })();

    return (
        <div className="flex min-h-screen flex-col bg-[#f7f6f7] lg:h-dvh lg:min-h-0 lg:overflow-hidden dark:bg-slate-950">
            <Head title={`Sign: ${signatureRequest.title}`} />

            {/* Top bar */}
            <header className="sticky top-0 z-40 shrink-0 border-b border-[#e7e5ea] bg-white dark:border-slate-800 dark:bg-slate-900">
                <div className="flex min-h-16 flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2 sm:px-6">
                    <div className="flex min-w-0 flex-1 items-center gap-4">
                        <BrandLogo />
                        <span className="hidden h-8 w-px bg-[#e7e5ea] sm:block dark:bg-slate-800" />
                        <div className="min-w-0">
                            <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
                                {signatureRequest.title}
                            </div>
                            <div className="truncate text-xs text-slate-500">
                                Sent by {signatureRequest.organization_name} · {signatureRequest.document_name}
                            </div>
                        </div>
                    </div>

                    {numPages > 0 && (
                        <div className="hidden items-center gap-1 text-sm text-slate-700 md:flex dark:text-slate-300">
                            <button
                                type="button"
                                aria-label="Previous page"
                                disabled={activePage <= 1}
                                onClick={() => scrollToPage(activePage - 1)}
                                className="rounded-xs p-1.5 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800 cursor-pointer"
                            >
                                <ChevronLeft className="h-4 w-4" />
                            </button>
                            <span className="min-w-[92px] text-center font-medium">
                                Page {activePage} of {numPages}
                            </span>
                            <button
                                type="button"
                                aria-label="Next page"
                                disabled={activePage >= numPages}
                                onClick={() => scrollToPage(activePage + 1)}
                                className="rounded-xs p-1.5 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800 cursor-pointer"
                            >
                                <ChevronRight className="h-4 w-4" />
                            </button>
                            <span className="mx-2 h-5 w-px bg-[#e7e5ea] dark:bg-slate-800" />
                            <button
                                type="button"
                                aria-label="Zoom out"
                                onClick={() =>
                                    setZoomMode(Math.max(0.7, Math.round((currentZoomNumeric - 0.15) * 100) / 100))
                                }
                                className="rounded-xs p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                                <ZoomOut className="h-4 w-4" />
                            </button>
                            <button
                                type="button"
                                title={zoomMode === 'fit_wide' ? 'Fit to width' : 'Back to fit width'}
                                onClick={() => setZoomMode(zoomMode === 'fit_wide' ? 1.0 : 'fit_wide')}
                                className="min-w-[56px] rounded-xs px-2 py-1 text-center text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                                {zoomMode === 'fit_wide' ? 'Fit' : `${Math.round(currentZoomNumeric * 100)}%`}
                            </button>
                            <button
                                type="button"
                                aria-label="Zoom in"
                                onClick={() =>
                                    setZoomMode(Math.min(2.0, Math.round((currentZoomNumeric + 0.15) * 100) / 100))
                                }
                                className="rounded-xs p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                                <ZoomIn className="h-4 w-4" />
                            </button>
                        </div>
                    )}

                    <div className="flex items-center gap-2">
                        {isSigned ? (
                            <a href={`/sign/${token}/download`}>
                                <Button>
                                    <Download className="h-4 w-4" />
                                    Download PDF
                                </Button>
                            </a>
                        ) : isClosed ? null : (
                            <>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setDeclineOpen(!declineOpen)}
                                >
                                    Decline
                                </Button>
                                <Button type="button" disabled={submitting} onClick={() => submitSignature()}>
                                    {submitting ? (
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                    ) : (
                                        <CheckCircle2 className="h-4 w-4" />
                                    )}
                                    {submitting ? 'Signing...' : 'Finish'}
                                </Button>
                            </>
                        )}
                    </div>
                </div>
            </header>

            {/* Status strip */}
            <div className={cn('shrink-0 border-b px-4 py-3 text-sm sm:px-6', statusStrip.tone)} role="status">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                        {isSigned ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0" />
                        ) : isClosed ? (
                            <X className="h-4 w-4 shrink-0" />
                        ) : (
                            <ShieldCheck className="h-4 w-4 shrink-0" />
                        )}
                        <span>{statusStrip.text}</span>
                    </div>
                    <div className="flex items-center gap-3">
                        {!isReadOnly && requiredFields.length > 0 && (
                            <span className="text-xs font-semibold">
                                {filledRequiredCount} of {requiredFields.length} required signed
                            </span>
                        )}
                        {statusStrip.dismissible && (
                            <button
                                type="button"
                                aria-label="Dismiss message"
                                onClick={() => setValidationHint(null)}
                                className="rounded-xs p-0.5 hover:bg-black/5 cursor-pointer"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        )}
                    </div>
                </div>

                {declineOpen && !isReadOnly && (
                    <form onSubmit={submitDecline} className="mt-3 flex flex-wrap items-center gap-2">
                        <Label htmlFor="decline-reason" className="font-semibold text-slate-900 dark:text-white">
                            Reason for declining
                        </Label>
                        <Input
                            id="decline-reason"
                            value={declineReason}
                            onChange={(e) => setDeclineReason(e.target.value)}
                            placeholder="Let the sender know why you are declining"
                            required
                            className="min-w-[260px] flex-1"
                        />
                        <Button type="submit" variant="danger">
                            Decline to sign
                        </Button>
                        <Button type="button" variant="outline" onClick={() => setDeclineOpen(false)}>
                            Cancel
                        </Button>
                    </form>
                )}
            </div>

            <div className="flex flex-1 flex-col lg:min-h-0 lg:flex-row">
                {/* Signature panel */}
                {!isReadOnly && !sidebarCollapsed && (
                    <aside className="w-full shrink-0 border-b border-[#e7e5ea] bg-[#f7f6f7] lg:w-[380px] lg:overflow-y-auto lg:border-r lg:border-b-0 dark:border-slate-800 dark:bg-slate-900">
                        <form onSubmit={submitSignature} className="divide-y divide-[#e7e5ea] dark:divide-slate-800">
                            <div className="flex items-center justify-between gap-3 px-6 py-5">
                                <div className="flex min-w-0 items-center gap-3">
                                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#caf4fc] text-sm font-bold text-[#035a6c]">
                                        {(signer.name.match(/\b\w/g) ?? ['?']).slice(0, 2).join('').toUpperCase()}
                                    </span>
                                    <div className="min-w-0">
                                        <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
                                            {signer.name}
                                        </div>
                                        <div className="truncate text-xs text-slate-500">
                                            {signer.email} · {signer.role}
                                        </div>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    title="Hide panel"
                                    aria-label="Hide signature panel"
                                    onClick={() => setSidebarCollapsed(true)}
                                    className="hidden rounded-xs p-1.5 text-slate-500 hover:bg-slate-200 lg:block dark:hover:bg-slate-800 cursor-pointer"
                                >
                                    <PanelLeftClose className="h-4 w-4" />
                                </button>
                            </div>

                            {/* Step 1 */}
                            <section className="space-y-3 px-6 py-5">
                                {stepHeading(
                                    1,
                                    'Adopt your signature',
                                    <div
                                        role="tablist"
                                        aria-label="Signature method"
                                        className="inline-flex rounded-xs border border-[#cccccc] bg-white p-0.5 dark:border-slate-700 dark:bg-slate-950"
                                    >
                                        {(
                                            [
                                                { value: 'drawn', label: 'Draw', icon: PenTool },
                                                { value: 'typed', label: 'Type', icon: Type },
                                                { value: 'uploaded', label: 'Upload', icon: ImageUp },
                                            ] as const
                                        ).map((option) => (
                                            <button
                                                key={option.value}
                                                type="button"
                                                role="tab"
                                                aria-selected={mode === option.value}
                                                onClick={() => {
                                                    setMode(option.value);
                                                    setValidationHint(null);
                                                }}
                                                className={cn(
                                                    'inline-flex items-center gap-1 rounded-[2px] px-2 py-1 text-xs font-medium transition-colors cursor-pointer',
                                                    mode === option.value
                                                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                                                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                                                )}
                                            >
                                                <option.icon className="h-3 w-3" /> {option.label}
                                            </button>
                                        ))}
                                    </div>
                                )}

                                {/* Kept mounted while hidden so a drawing survives switching tabs */}
                                <div className={cn('space-y-1.5', mode !== 'drawn' && 'hidden')}>
                                        <div className="relative overflow-hidden rounded-xs border border-slate-300 bg-white dark:border-slate-700">
                                            <canvas
                                                ref={padCanvasRef}
                                                width={640}
                                                height={200}
                                                onPointerDown={startDrawing}
                                                onPointerMove={moveDrawing}
                                                onPointerUp={finishDrawing}
                                                onPointerLeave={finishDrawing}
                                                className="h-32 w-full touch-none bg-white cursor-crosshair"
                                            />
                                            <div className="pointer-events-none absolute right-4 bottom-6 left-4 border-b border-dashed border-slate-300" />
                                        </div>
                                        <div className="flex items-center justify-between">
                                            <div className="flex items-center gap-1.5">
                                                {INK_COLORS.map((c) => (
                                                    <button
                                                        key={c.value}
                                                        type="button"
                                                        title={c.label}
                                                        onClick={() => setInkColor(c.value)}
                                                        style={{ backgroundColor: c.value }}
                                                        className={cn(
                                                            'h-5 w-5 rounded-full ring-offset-1 transition-transform cursor-pointer',
                                                            inkColor === c.value
                                                                ? 'scale-110 ring-2 ring-blue-600'
                                                                : 'opacity-70 hover:opacity-100'
                                                        )}
                                                    />
                                                ))}
                                            </div>
                                            <button
                                                type="button"
                                                onClick={clearPad}
                                                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                                            >
                                                <RotateCcw className="h-3 w-3" /> Clear pad
                                            </button>
                                        </div>
                                    </div>

                                {mode === 'uploaded' && (
                                    <div className="space-y-2">
                                        {uploadedDataUrl || processingUpload ? (
                                            <div
                                                className="relative flex h-32 items-center justify-center overflow-hidden rounded-xs border border-slate-300 p-3 dark:border-slate-700"
                                                style={{
                                                    backgroundColor: '#ffffff',
                                                    backgroundImage:
                                                        'linear-gradient(45deg,#f1f0f3 25%,transparent 25%),linear-gradient(-45deg,#f1f0f3 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#f1f0f3 75%),linear-gradient(-45deg,transparent 75%,#f1f0f3 75%)',
                                                    backgroundSize: '16px 16px',
                                                    backgroundPosition: '0 0,0 8px,8px -8px,-8px 0',
                                                }}
                                            >
                                                {processingUpload ? (
                                                    <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
                                                ) : (
                                                    <img
                                                        src={uploadedDataUrl!}
                                                        alt="Uploaded signature preview"
                                                        className="max-h-full max-w-full object-contain"
                                                    />
                                                )}
                                            </div>
                                        ) : (
                                            <label
                                                onDragOver={(e) => {
                                                    e.preventDefault();
                                                    setUploadDragOver(true);
                                                }}
                                                onDragLeave={() => setUploadDragOver(false)}
                                                onDrop={(e) => {
                                                    e.preventDefault();
                                                    setUploadDragOver(false);
                                                    chooseSignatureImage(e.dataTransfer.files?.[0]);
                                                }}
                                                className={cn(
                                                    'flex h-32 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xs border-2 border-dashed px-4 text-center transition-colors',
                                                    uploadDragOver
                                                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40'
                                                        : 'border-slate-300 bg-slate-50 hover:border-blue-600 dark:border-slate-700 dark:bg-slate-950'
                                                )}
                                            >
                                                <ImageUp className="h-6 w-6 text-slate-500" />
                                                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                                                    Upload an image of your signature
                                                </span>
                                                <span className="text-2xs text-slate-500">
                                                    Drop a file here or click to browse · PNG, JPG or WebP up to 5 MB
                                                </span>
                                                <input
                                                    type="file"
                                                    accept={ACCEPTED_SIGNATURE_IMAGE_TYPES.join(',')}
                                                    className="sr-only"
                                                    onChange={(e) => {
                                                        chooseSignatureImage(e.target.files?.[0]);
                                                        e.target.value = '';
                                                    }}
                                                />
                                            </label>
                                        )}

                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={removeUploadBackground}
                                                    onChange={(e) => setRemoveUploadBackground(e.target.checked)}
                                                    className="h-4 w-4 rounded border-slate-300"
                                                />
                                                Remove white background
                                            </label>
                                            {uploadedFile && (
                                                <div className="flex items-center gap-3">
                                                    <label className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer">
                                                        <ImageUp className="h-3 w-3" /> Replace
                                                        <input
                                                            type="file"
                                                            accept={ACCEPTED_SIGNATURE_IMAGE_TYPES.join(',')}
                                                            className="sr-only"
                                                            onChange={(e) => {
                                                                chooseSignatureImage(e.target.files?.[0]);
                                                                e.target.value = '';
                                                            }}
                                                        />
                                                    </label>
                                                    <button
                                                        type="button"
                                                        onClick={removeSignatureImage}
                                                        className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-600 cursor-pointer"
                                                    >
                                                        <Trash2 className="h-3 w-3" /> Remove
                                                    </button>
                                                </div>
                                            )}
                                        </div>

                                        {uploadError ? (
                                            <p className="text-2xs font-medium text-red-600">{uploadError}</p>
                                        ) : (
                                            <p className="text-2xs text-slate-500">
                                                Tip: sign on plain white paper and photograph it in good light. The image is cropped to your signature automatically.
                                            </p>
                                        )}
                                    </div>
                                )}

                                {mode === 'typed' && (
                                    <div className="space-y-2">
                                        <Input
                                            value={typedSignature}
                                            onChange={(e) => setTypedSignature(e.target.value)}
                                            placeholder="Type your signature..."
                                            style={{
                                                fontFamily: cssFontForChoice(fontChoice),
                                                color: inkColor,
                                                fontStyle: 'italic',
                                            }}
                                            className="h-11 text-xl"
                                        />
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex flex-wrap gap-1">
                                                {FONT_CHOICES.map((fc) => (
                                                    <button
                                                        key={fc.value}
                                                        type="button"
                                                        onClick={() => setFontChoice(fc.value)}
                                                        className={cn(
                                                            'rounded-xs border px-2 py-0.5 text-2xs font-medium cursor-pointer',
                                                            fontChoice === fc.value
                                                                ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                                                                : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-400'
                                                        )}
                                                    >
                                                        {fc.label}
                                                    </button>
                                                ))}
                                            </div>
                                            <div className="flex items-center gap-1">
                                                {INK_COLORS.map((c) => (
                                                    <button
                                                        key={c.value}
                                                        type="button"
                                                        title={c.label}
                                                        onClick={() => setInkColor(c.value)}
                                                        style={{ backgroundColor: c.value }}
                                                        className={cn(
                                                            'h-4 w-4 rounded-full cursor-pointer',
                                                            inkColor === c.value &&
                                                                'ring-2 ring-blue-600 ring-offset-1'
                                                        )}
                                                    />
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </section>

                            {/* Step 2 */}
                            <section className="space-y-3 px-6 py-5">
                                {stepHeading(2, 'Name and date')}
                                <div>
                                    <Label htmlFor="display-name">Name shown under your signature</Label>
                                    <Input
                                        id="display-name"
                                        value={displayName}
                                        onChange={(e) => setDisplayName(e.target.value)}
                                        placeholder={signer.name}
                                        required
                                        className="mt-1 bg-white"
                                    />
                                </div>
                                <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={includeTimestamp}
                                        onChange={(e) => setIncludeTimestamp(e.target.checked)}
                                        className="h-4 w-4 rounded-xs border-slate-400"
                                    />
                                    <Clock className="h-4 w-4 text-slate-500" />
                                    Show date and time under signature
                                </label>
                            </section>

                            {/* Step 3 */}
                            <section className="space-y-3 px-6 py-5">
                                {stepHeading(
                                    3,
                                    'Place on the document',
                                    <span className="text-xs font-medium text-slate-500">{placements.length} placed</span>
                                )}
                                <p className="text-xs text-slate-500">
                                    Drag this card onto the document, or click a yellow <strong>Sign</strong> tag.
                                </p>

                                <div
                                    draggable
                                    onDragStart={(e) => {
                                        e.dataTransfer.setData('text/plain', 'boxdocs-signature');
                                        e.dataTransfer.effectAllowed = 'copy';
                                    }}
                                    className="group flex cursor-grab items-center gap-3 rounded-xs border border-[#dad3d3] bg-white p-3 shadow-card transition-colors hover:border-blue-600 active:cursor-grabbing dark:border-slate-700 dark:bg-slate-950"
                                >
                                    <GripVertical className="h-5 w-5 shrink-0 text-slate-400 group-hover:text-blue-600" />
                                    <div className="min-w-0 flex-1">
                                        <div className="flex h-10 items-end overflow-hidden pb-0.5">{signaturePreviewNode}</div>
                                        <div className="border-t border-slate-300 pt-1 leading-tight dark:border-slate-700">
                                            <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                                                {displayName.trim() || signer.name}
                                            </div>
                                            {includeTimestamp && (
                                                <div className="truncate text-2xs text-slate-500">{timestampPreview}</div>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {requiredFields.length > 0 && (
                                    <div className="space-y-1.5">
                                        {requiredFields.map((rf, idx) => {
                                            const isFilled = placements.some(
                                                (p) =>
                                                    p.requiredFieldIndex === idx ||
                                                    (p.page === rf.page &&
                                                        Math.abs(p.x - rf.x) < 0.06 &&
                                                        Math.abs(p.y - rf.y) < 0.05)
                                            );
                                            return (
                                                <button
                                                    key={idx}
                                                    type="button"
                                                    onClick={() => {
                                                        scrollToPage(rf.page);
                                                        if (!isFilled) {
                                                            addPlacementAt(rf.page, rf.x, rf.y, {
                                                                width: rf.width,
                                                                height: rf.height,
                                                                isTopLeft: true,
                                                                requiredFieldIndex: idx,
                                                            });
                                                        }
                                                    }}
                                                    className="flex w-full items-center justify-between gap-2 rounded-xs border border-[#dad3d3] bg-white px-3 py-2 text-left text-xs hover:border-slate-500 dark:border-slate-700 dark:bg-slate-950 cursor-pointer"
                                                >
                                                    <span className="flex min-w-0 items-center gap-2">
                                                        {isFilled ? (
                                                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                                                        ) : (
                                                            <Target className="h-4 w-4 shrink-0 text-amber-600" />
                                                        )}
                                                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                                                            {rf.label || `Signature ${idx + 1}`}
                                                        </span>
                                                    </span>
                                                    <span className="shrink-0 text-slate-500">
                                                        {isFilled ? 'Signed' : `Page ${rf.page}`}
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}

                                <div className="flex flex-wrap gap-2">
                                    <Button
                                        type="button"
                                        size="xs"
                                        variant="outline"
                                        onClick={() => addPlacementAt(activePage, 0.72, 0.82)}
                                    >
                                        <Plus className="h-3.5 w-3.5" />
                                        Place on page {activePage}
                                    </Button>
                                    {numPages > 1 && activePage !== numPages && (
                                        <Button
                                            type="button"
                                            size="xs"
                                            variant="outline"
                                            onClick={() => {
                                                scrollToPage(numPages);
                                                addPlacementAt(numPages, 0.72, 0.82);
                                            }}
                                        >
                                            Place on last page
                                        </Button>
                                    )}
                                </div>

                                {placements.length > 0 && (
                                    <ul className="space-y-1">
                                        {placements.map((pl, idx) => (
                                            <li
                                                key={pl.id}
                                                className="flex items-center justify-between rounded-xs px-1 py-1 text-xs"
                                            >
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setSelectedPlacementId(pl.id);
                                                        scrollToPage(pl.page);
                                                    }}
                                                    className="font-medium text-slate-700 underline-offset-2 hover:underline dark:text-slate-300 cursor-pointer"
                                                >
                                                    Signature {idx + 1} · page {pl.page}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => removePlacement(pl.id)}
                                                    className="text-slate-400 hover:text-red-600 cursor-pointer"
                                                    title="Remove placement"
                                                    aria-label={`Remove signature ${idx + 1}`}
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </section>

                            {/* Step 4 */}
                            <section className="space-y-4 px-6 py-5">
                                {stepHeading(4, 'Agree and finish')}
                                <label className="flex items-start gap-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={agreed}
                                        onChange={(e) => {
                                            setAgreed(e.target.checked);
                                            if (e.target.checked) setValidationHint(null);
                                        }}
                                        className="mt-0.5 h-4 w-4 shrink-0 rounded-xs border-slate-400"
                                    />
                                    <span>
                                        I agree to sign this document electronically and acknowledge that my electronic signature is legally binding.
                                    </span>
                                </label>
                                <Button type="submit" disabled={submitting} className="w-full">
                                    <CheckCircle2 className="h-4 w-4" />
                                    {submitting ? 'Recording signature...' : 'Finish'}
                                </Button>
                            </section>
                        </form>
                    </aside>
                )}

                {/* Document stage */}
                <main ref={stageContainerRef} className="relative flex-1 overflow-x-auto px-3 py-8 sm:px-6 lg:overflow-y-auto">
                    {!isReadOnly && sidebarCollapsed && (
                        <button
                            type="button"
                            onClick={() => setSidebarCollapsed(false)}
                            className="sticky top-0 z-30 mb-4 inline-flex items-center gap-1.5 rounded-xs border border-[#cccccc] bg-white px-3 py-1.5 text-xs font-medium text-slate-800 shadow-card hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
                        >
                            <PanelLeftOpen className="h-4 w-4" /> Show signature panel
                        </button>
                    )}

                    {loadingPdf ? (
                        <div className="flex h-96 flex-col items-center justify-center gap-2 text-slate-500">
                            <Loader2 className="h-7 w-7 animate-spin" />
                            <span className="text-sm">Loading document...</span>
                        </div>
                    ) : pdfError || !pdfDoc ? (
                        <Card className="mx-auto max-w-3xl p-8 text-center">
                            <p className="text-sm font-semibold text-red-600">
                                {pdfError || 'Unable to load PDF preview.'}
                            </p>
                        </Card>
                    ) : (
                        <div className="space-y-6 pb-16">
                            {Array.from({ length: numPages }, (_, idx) => {
                                const pageNumber = idx + 1;
                                const pageReqFields = requiredFields
                                    .map((field, globalIndex) => ({ field, globalIndex }))
                                    .filter((item) => item.field.page === pageNumber);
                                const pagePlacements = placements.filter((p) => p.page === pageNumber);
                                const pageCoSigners = coSignerPlacements.filter((cp) => cp.page === pageNumber);

                                return (
                                    <PdfPageSurface
                                        key={pageNumber}
                                        pdfDoc={pdfDoc}
                                        pageNumber={pageNumber}
                                        targetWidthPx={targetPageWidthPx}
                                        isSignedReadOnly={isReadOnly}
                                        requiredFields={pageReqFields}
                                        coSignerPlacements={pageCoSigners}
                                        placements={pagePlacements}
                                        selectedPlacementId={selectedPlacementId}
                                        onSelectPlacement={setSelectedPlacementId}
                                        onUpdatePlacement={updatePlacement}
                                        onRemovePlacement={removePlacement}
                                        onDropNewSignature={(pg, nx, ny) => addPlacementAt(pg, nx, ny)}
                                        onSnapToRequiredField={(field, globalIndex) =>
                                            addPlacementAt(field.page, field.x, field.y, {
                                                width: field.width,
                                                height: field.height,
                                                isTopLeft: true,
                                                requiredFieldIndex: globalIndex,
                                            })
                                        }
                                        signaturePreviewNode={signaturePreviewNode}
                                        displayName={displayName}
                                        includeTimestamp={includeTimestamp}
                                        timestampPreview={timestampPreview}
                                        registerPageRef={registerPageRef}
                                        onVisiblePage={setActivePage}
                                    />
                                );
                            })}
                        </div>
                    )}
                </main>
            </div>
        </div>
    );
}
