import React, { useEffect, useRef, useState } from 'react';
import { Head, Link, router } from '@inertiajs/react';
import {
    ArrowRight,
    Combine,
    Download,
    ExternalLink,
    FileDown,
    FileText,
    Hash,
    Image,
    Layers,
    Loader2,
    PenLine,
    RotateCw,
    Scissors,
    Stamp,
    Upload,
} from 'lucide-react';
import { PdfToolsLayout } from '@/layouts/PdfToolsLayout';
import { PdfVisualEditor } from '@/components/PdfVisualEditor';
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
    Select,
} from '@/components/ui/primitives';
import { extractPdfDesignForWord } from '@/lib/pdfToWordExtractor';
import { cn, formatBytes, formatDateTime } from '@/lib/utils';

interface OutputDoc {
    id: string;
    name: string;
    extension?: string;
    size_bytes: number;
    description: string | null;
    folder_id: string | null;
    created_at: string;
    owner?: { name: string } | null;
}

const TOOLS = [
    {
        key: 'editor',
        name: 'PDF Editor',
        desc: 'Visually add text, highlights, visual covers, signatures, and reorder or delete pages.',
        icon: PenLine,
        href: '/app/pdf-tools/editor',
    },
    {
        key: 'pdf-to-word',
        name: 'PDF to Word (.docx)',
        desc: 'Convert PDFs into editable Word (.docx) documents preserving original page design, graphics, images, colors, and typography.',
        icon: FileText,
        href: '/app/pdf-tools/pdf-to-word',
    },
    {
        key: 'office-to-pdf',
        name: 'Office to PDF',
        desc: 'Convert Word, Excel, PowerPoint, OpenDocument, CSV, and text files into PDF using Collabora Online.',
        icon: FileDown,
        href: '/app/pdf-tools/office-to-pdf',
    },
    {
        key: 'merge',
        name: 'Merge PDFs',
        desc: 'Combine multiple PDF documents into one ordered PDF.',
        icon: Combine,
        href: '/app/pdf-tools/merge',
    },
    {
        key: 'split',
        name: 'Split / Extract Pages',
        desc: 'Extract specific page ranges (e.g., 1-3, 5) into a new PDF.',
        icon: Scissors,
        href: '/app/pdf-tools/split',
    },
    {
        key: 'watermark',
        name: 'Add Watermark',
        desc: 'Stamp CONFIDENTIAL, DRAFT, or custom text on every page.',
        icon: Stamp,
        href: '/app/pdf-tools/watermark',
    },
    {
        key: 'rotate',
        name: 'Rotate Pages',
        desc: 'Rotate all pages by 90°, 180°, or 270° cleanly.',
        icon: RotateCw,
        href: '/app/pdf-tools/rotate',
    },
    {
        key: 'page-numbers',
        name: 'Add Page Numbers',
        desc: 'Add clean "Page X of N" numbering to every page footer.',
        icon: Hash,
        href: '/app/pdf-tools/page-numbers',
    },
    {
        key: 'images-to-pdf',
        name: 'Images to PDF',
        desc: 'Convert JPG or PNG images into a clean multi-page PDF.',
        icon: Image,
        href: '/app/pdf-tools/images-to-pdf',
    },
    {
        key: 'compress',
        name: 'Compress PDF',
        desc: 'Optimize PDF streams with flate compression to reduce size.',
        icon: FileDown,
        href: '/app/pdf-tools/compress',
    },
];

function deriveDefaultOutputName(tool: string, sourceFilename?: string): string {
    const base = sourceFilename
        ? sourceFilename
              .replace(/\.(pdf|png|jpe?g|webp|docx?|xlsx?|pptx?|odt|ods|odp|rtf|csv|txt)$/i, '')
              .trim()
        : '';

    if (tool === 'pdf-to-word') {
        return base ? `${base}.docx` : 'converted-document.docx';
    }

    if (tool === 'office-to-pdf') {
        return base ? `${base}.pdf` : 'converted-document.pdf';
    }

    return base ? `${tool}-${base}.pdf` : 'processed-document.pdf';
}

export default function PdfToolsWorkspace({
    activeTool,
    pdfDocuments,
    imageDocuments,
    officeDocuments = [],
    recentOutputs,
    folders,
}: {
    activeTool: string;
    pdfDocuments: SearchableDocumentItem[];
    imageDocuments: SearchableDocumentItem[];
    officeDocuments?: SearchableDocumentItem[];
    recentOutputs: OutputDoc[];
    folders: { id: string; name: string }[];
}) {
    const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
    const [selectedSingleDocId, setSelectedSingleDocId] = useState<string>('');
    const uploadRef = useRef<HTMLInputElement>(null);
    const [uploadedFiles, setUploadedFiles] = useState<FileList | null>(null);
    const [outputName, setOutputName] = useState(() => deriveDefaultOutputName(activeTool));
    const [customNameEdited, setCustomNameEdited] = useState(false);
    const [folderId, setFolderId] = useState('');
    const [pageRange, setPageRange] = useState('1-2');
    const [degrees, setDegrees] = useState('90');
    const [watermarkText, setWatermarkText] = useState('CONFIDENTIAL');
    const [watermarkPosition, setWatermarkPosition] = useState('center');
    const [conversionMode, setConversionMode] = useState<'exact_layout' | 'flowing'>('flowing');
    const [processing, setProcessing] = useState(false);
    const [progressStep, setProgressStep] = useState<string | null>(null);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    useEffect(() => {
        setSelectedDocIds([]);
        setSelectedSingleDocId('');
        setUploadedFiles(null);
        if (uploadRef.current) uploadRef.current.value = '';
        setCustomNameEdited(false);
        setOutputName(deriveDefaultOutputName(activeTool));
        setProgressStep(null);
        setErrorMsg(null);
    }, [activeTool]);

    const handleSelectSingleDocument = (doc: SearchableDocumentItem | null) => {
        setSelectedSingleDocId(doc?.id ?? '');
        if (doc) {
            setUploadedFiles(null);
            if (uploadRef.current) uploadRef.current.value = '';
            if (!customNameEdited) {
                setOutputName(deriveDefaultOutputName(activeTool, doc.name));
            }
        } else if (!customNameEdited) {
            setOutputName(deriveDefaultOutputName(activeTool));
        }
    };

    const handleFileUploadChange = (files: FileList | null) => {
        setUploadedFiles(files);
        if (files && files.length > 0) {
            if (!isMulti) {
                setSelectedSingleDocId('');
            }
            if (!customNameEdited) {
                setOutputName(deriveDefaultOutputName(activeTool, files[0].name));
            }
        }
    };

    const submitTool = async (e: React.FormEvent) => {
        e.preventDefault();
        setProcessing(true);
        setProgressStep(null);
        setErrorMsg(null);

        try {
            const fd = new FormData();
            fd.append('output_name', outputName);
            if (folderId) fd.append('folder_id', folderId);

            if (activeTool === 'merge' || activeTool === 'images-to-pdf') {
                selectedDocIds.forEach((id) => fd.append('document_ids[]', id));
                if (uploadedFiles) {
                    Array.from(uploadedFiles).forEach((f) => fd.append('files[]', f));
                }
            } else {
                if (selectedSingleDocId) fd.append('document_id', selectedSingleDocId);
                if (uploadedFiles?.[0]) fd.append('file', uploadedFiles[0]);
                if (activeTool === 'split') fd.append('page_range', pageRange);
                if (activeTool === 'rotate') fd.append('degrees', degrees);
                if (activeTool === 'watermark') {
                    fd.append('watermark_text', watermarkText);
                    fd.append('position', watermarkPosition);
                }

                if (activeTool === 'pdf-to-word') {
                    fd.append('conversion_mode', conversionMode);

                    if (uploadedFiles?.[0] || selectedSingleDocId) {
                        try {
                            const layoutPayload = await extractPdfDesignForWord({
                                file: uploadedFiles?.[0] ?? null,
                                documentId: selectedSingleDocId || undefined,
                                onProgress: (step) => setProgressStep(step),
                            });
                            const jsonPayload = JSON.stringify(layoutPayload);
                            // Keep multipart payload safely under typical 8MB PHP post_max_size
                            if (jsonPayload.length < 5_500_000) {
                                fd.append('layout_payload', jsonPayload);
                            } else {
                                setProgressStep('Large PDF detected — converting on server...');
                            }
                        } catch {
                            // Gracefully fall back to server-side PHP layout & image extraction
                            setProgressStep('Converting PDF on server...');
                        }
                    }
                } else if (activeTool === 'office-to-pdf') {
                    setProgressStep('Converting Office document via Collabora Online...');
                }
            }

            router.post(`/app/pdf-tools/${activeTool}`, fd, {
                onError: (errors) => {
                    const firstErr = Object.values(errors)[0];
                    setErrorMsg(
                        typeof firstErr === 'string'
                            ? firstErr
                            : 'Failed to process file. Please check your selection and try again.'
                    );
                },
                onFinish: () => {
                    setProcessing(false);
                    setProgressStep(null);
                },
            });
        } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'Unexpected error while preparing file.');
            setProcessing(false);
            setProgressStep(null);
        }
    };

    const currentMeta = TOOLS.find((t) => t.key === activeTool);
    const isMulti = activeTool === 'merge' || activeTool === 'images-to-pdf';
    const isImageTool = activeTool === 'images-to-pdf';
    const isOfficeTool = activeTool === 'office-to-pdf';
    const fileType: 'pdf' | 'image' | 'office' = isImageTool
        ? 'image'
        : isOfficeTool
          ? 'office'
          : 'pdf';
    const initialSuggestions = isImageTool
        ? imageDocuments
        : isOfficeTool
          ? officeDocuments
          : pdfDocuments;
    const isFullPageEditor = activeTool === 'editor';

    return (
        <PdfToolsLayout>
            <Head title={currentMeta ? currentMeta.name : 'PDF Tools'} />

            {isFullPageEditor ? (
                <PdfVisualEditor pdfDocuments={pdfDocuments} folders={folders} />
            ) : (
                <div className="page-body space-y-4">
                    {activeTool === 'overview' ? (
                        <>
                            <div>
                                <h1 className="text-xl font-bold text-slate-900 dark:text-white">PDF Tools</h1>
                                <p className="text-xs text-slate-500">
                                    Merge, split, watermark, rotate, number, convert, and compress PDFs — saved directly
                                    to your Documents workspace.
                                </p>
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                {TOOLS.map((tool) => {
                                    const Icon = tool.icon;
                                    return (
                                        <Link key={tool.key} href={tool.href}>
                                            <Card className="group h-full transition-all hover:border-blue-300 hover:shadow-md dark:hover:border-blue-800">
                                                <CardContent className="flex h-full flex-col justify-between p-5">
                                                    <div>
                                                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-600/15 dark:bg-blue-950/60 dark:text-blue-400">
                                                            <Icon className="h-5 w-5" />
                                                        </div>
                                                        <h3 className="mt-4 text-sm font-semibold text-slate-900 dark:text-white">
                                                            {tool.name}
                                                        </h3>
                                                        <p className="mt-1 text-xs text-slate-500">{tool.desc}</p>
                                                    </div>
                                                    <div className="mt-4 flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400">
                                                        Open tool
                                                        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                                                    </div>
                                                </CardContent>
                                            </Card>
                                        </Link>
                                    );
                                })}
                            </div>
                        </>
                    ) : (
                        currentMeta && (
                            <>
                                <div>
                                    <Link
                                        href="/app/pdf-tools"
                                        className="text-xs font-medium text-blue-600 underline"
                                    >
                                        ← All PDF Tools
                                    </Link>
                                    <h1 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                                        {currentMeta.name}
                                    </h1>
                                    <p className="text-xs text-slate-500">{currentMeta.desc}</p>
                                </div>

                                <Card>
                                    <CardHeader>
                                        <CardTitle>Configure &amp; Run</CardTitle>
                                        <CardDescription>
                                            {activeTool === 'pdf-to-word'
                                                ? 'Search and pick an existing PDF from Documents or upload directly. The converted Word (.docx) file is saved automatically into Documents.'
                                                : 'Search and pick existing files from Documents or upload directly. The processed PDF is saved automatically into Documents.'}
                                        </CardDescription>
                                    </CardHeader>
                                    <CardContent>
                                        <form onSubmit={submitTool} className="space-y-5">
                                            {/* Search & Suggest Dropdown from Documents */}
                                            <div>
                                                <Label className="mb-1.5">
                                                    {isMulti
                                                        ? `Search & Select ${isImageTool ? 'Images' : 'PDFs'} from Documents (in order)`
                                                        : isOfficeTool
                                                          ? 'Select an Office / Document File from Documents'
                                                          : 'Select a PDF from Documents'}
                                                </Label>

                                                <DocumentSearchCombobox
                                                    fileType={fileType}
                                                    mode={isMulti ? 'multiple' : 'single'}
                                                    initialSuggestions={initialSuggestions}
                                                    selectedId={selectedSingleDocId}
                                                    onSelectSingle={handleSelectSingleDocument}
                                                    selectedIds={selectedDocIds}
                                                    onChangeMultiple={(ids) => setSelectedDocIds(ids)}
                                                    placeholder={
                                                        isMulti
                                                            ? `Type to search and add ${isImageTool ? 'JPG / PNG / WEBP images' : 'PDF files'}...`
                                                            : isOfficeTool
                                                              ? 'Type to search Word, Excel, PowerPoint, or text files...'
                                                              : 'Type to search PDF files by name or folder...'
                                                    }
                                                />
                                            </div>

                                            {/* Direct upload input */}
                                            <div>
                                                <Label htmlFor="pdf-upload">
                                                    {isMulti
                                                        ? `Or Upload ${isImageTool ? 'JPG / PNG / WEBP Images' : 'PDF Files'}`
                                                        : isOfficeTool
                                                          ? 'Or Upload a Word, Excel, PowerPoint, or Text File'
                                                          : 'Or Upload a PDF File'}
                                                </Label>
                                                <div className="mt-1 flex items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-950">
                                                    <Upload className="h-4 w-4 text-blue-600" />
                                                    <input
                                                        ref={uploadRef}
                                                        id="pdf-upload"
                                                        type="file"
                                                        multiple={isMulti}
                                                        accept={
                                                            isImageTool
                                                                ? 'image/jpeg,image/png,image/webp'
                                                                : isOfficeTool
                                                                  ? '.docx,.doc,.odt,.rtf,.xlsx,.xls,.ods,.csv,.pptx,.ppt,.odp,.txt'
                                                                  : 'application/pdf'
                                                        }
                                                        onChange={(e) => handleFileUploadChange(e.target.files)}
                                                        className="text-xs text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-blue-600 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white hover:file:bg-blue-700"
                                                    />
                                                </div>
                                                {errorMsg && (
                                                    <p className="mt-2 text-xs font-medium text-red-600">
                                                        {errorMsg}
                                                    </p>
                                                )}
                                            </div>

                                            {/* PDF to Word Layout Fidelity Selector */}
                                            {activeTool === 'pdf-to-word' && (
                                                <div>
                                                    <Label className="mb-1.5">Word Layout &amp; Visual Mode</Label>
                                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => setConversionMode('exact_layout')}
                                                            className={cn(
                                                                'flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer',
                                                                conversionMode === 'exact_layout'
                                                                    ? 'border-blue-600 bg-blue-50/60 ring-1 ring-blue-600/20 dark:border-blue-500 dark:bg-blue-950/30'
                                                                    : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                                                            )}
                                                        >
                                                            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
                                                                <Layers className="h-4 w-4" />
                                                            </div>
                                                            <div>
                                                                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                                                                    Exact PDF Design &amp; Images
                                                                </div>
                                                                <p className="mt-0.5 text-2xs text-slate-500 dark:text-slate-400">
                                                                    Best for slides and designed pages: keeps the exact page look, with each text block in its own positioned box.
                                                                </p>
                                                            </div>
                                                        </button>

                                                        <button
                                                            type="button"
                                                            onClick={() => setConversionMode('flowing')}
                                                            className={cn(
                                                                'flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer',
                                                                conversionMode === 'flowing'
                                                                    ? 'border-blue-600 bg-blue-50/60 ring-1 ring-blue-600/20 dark:border-blue-500 dark:bg-blue-950/30'
                                                                    : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                                                            )}
                                                        >
                                                            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-white dark:bg-slate-700">
                                                                <FileText className="h-4 w-4" />
                                                            </div>
                                                            <div>
                                                                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                                                                    Flowing Paragraphs &amp; Images (Recommended)
                                                                </div>
                                                                <p className="mt-0.5 text-2xs text-slate-500 dark:text-slate-400">
                                                                    Best for text documents: normal paragraphs that wrap and edit like any Word file, keeping fonts, bold and colors.
                                                                </p>
                                                            </div>
                                                        </button>
                                                    </div>
                                                </div>
                                            )}

                                            {/* Other Tool-Specific Controls */}
                                            {activeTool === 'split' && (
                                                <div>
                                                    <Label htmlFor="page-range">Page Range to Extract</Label>
                                                    <Input
                                                        id="page-range"
                                                        value={pageRange}
                                                        onChange={(e) => setPageRange(e.target.value)}
                                                        placeholder="e.g., 1-3, 5"
                                                        required
                                                        className="mt-1"
                                                    />
                                                </div>
                                            )}

                                            {activeTool === 'rotate' && (
                                                <div>
                                                    <Label htmlFor="degrees">Rotation Angle</Label>
                                                    <Select
                                                        id="degrees"
                                                        value={degrees}
                                                        onChange={(e) => setDegrees(e.target.value)}
                                                        className="mt-1"
                                                    >
                                                        <option value="90">90° Clockwise</option>
                                                        <option value="180">180° Upside Down</option>
                                                        <option value="270">270° (90° Counter-Clockwise)</option>
                                                    </Select>
                                                </div>
                                            )}

                                            {activeTool === 'watermark' && (
                                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                                    <div>
                                                        <Label htmlFor="wm-text">Watermark Text</Label>
                                                        <Input
                                                            id="wm-text"
                                                            value={watermarkText}
                                                            onChange={(e) => setWatermarkText(e.target.value)}
                                                            placeholder="CONFIDENTIAL"
                                                            required
                                                            className="mt-1"
                                                        />
                                                    </div>
                                                    <div>
                                                        <Label htmlFor="wm-pos">Position</Label>
                                                        <Select
                                                            id="wm-pos"
                                                            value={watermarkPosition}
                                                            onChange={(e) => setWatermarkPosition(e.target.value)}
                                                            className="mt-1"
                                                        >
                                                            <option value="center">Center Stamp</option>
                                                            <option value="header">Header Banner</option>
                                                            <option value="footer">Footer Banner</option>
                                                        </Select>
                                                    </div>
                                                </div>
                                            )}

                                            {/* Output Filename & Destination Folder */}
                                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                                <div>
                                                    <Label htmlFor="out-name">
                                                        {activeTool === 'pdf-to-word'
                                                            ? 'Output Word Filename (.docx)'
                                                            : 'Output PDF Filename'}
                                                    </Label>
                                                    <Input
                                                        id="out-name"
                                                        value={outputName}
                                                        onChange={(e) => {
                                                            setCustomNameEdited(true);
                                                            setOutputName(e.target.value);
                                                        }}
                                                        required
                                                        className="mt-1"
                                                    />
                                                </div>
                                                <div>
                                                    <Label htmlFor="dest-folder">Save to Documents Folder</Label>
                                                    <Select
                                                        id="dest-folder"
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
                                            </div>

                                            <div className="flex flex-wrap items-center justify-between gap-3">
                                                <div className="text-xs text-slate-500 dark:text-slate-400">
                                                    {progressStep && (
                                                        <span className="inline-flex items-center gap-1.5 font-medium text-blue-600 dark:text-blue-400">
                                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                            {progressStep}
                                                        </span>
                                                    )}
                                                </div>

                                                <Button
                                                    type="submit"
                                                    disabled={processing}
                                                    className="bg-blue-600 text-white hover:bg-blue-700"
                                                >
                                                    {processing
                                                        ? activeTool === 'pdf-to-word'
                                                            ? 'Converting to Word...'
                                                            : 'Processing PDF...'
                                                        : `Run ${currentMeta.name}`}
                                                </Button>
                                            </div>
                                        </form>
                                    </CardContent>
                                </Card>
                            </>
                        )
                    )}

                    {/* Recent PDF Tools Outputs */}
                    <Card>
                        <CardHeader>
                            <CardTitle>Recent Processed Files ({recentOutputs.length})</CardTitle>
                        </CardHeader>
                        <CardContent className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
                            {recentOutputs.length === 0 ? (
                                <p className="p-5 text-xs text-slate-500">
                                    Processed files will appear here and are automatically stored in Documents.
                                </p>
                            ) : (
                                recentOutputs.map((doc) => {
                                    const isPdf =
                                        doc.extension === 'pdf' || doc.name.toLowerCase().endsWith('.pdf');
                                    return (
                                        <div
                                            key={doc.id}
                                            className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
                                        >
                                            <div>
                                                <div className="font-semibold text-slate-900 dark:text-white">
                                                    {doc.name}
                                                </div>
                                                <div className="text-2xs text-slate-500">
                                                    {formatBytes(doc.size_bytes)} · {doc.description} ·{' '}
                                                    {formatDateTime(doc.created_at)}
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                {isPdf && (
                                                    <a
                                                        href={`/app/documents/items/${doc.id}/preview`}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                    >
                                                        <Button size="xs" variant="outline">
                                                            Preview
                                                        </Button>
                                                    </a>
                                                )}
                                                <a href={`/app/documents/items/${doc.id}/download`}>
                                                    <Button size="xs" variant="outline">
                                                        <Download className="h-3 w-3" /> Download
                                                    </Button>
                                                </a>
                                                <Link
                                                    href={
                                                        doc.folder_id
                                                            ? `/app/documents/files?folder=${doc.folder_id}`
                                                            : '/app/documents/files'
                                                    }
                                                    className="inline-flex items-center gap-1 text-blue-600 underline"
                                                >
                                                    View in Documents <ExternalLink className="h-3 w-3" />
                                                </Link>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </CardContent>
                    </Card>
                </div>
            )}
        </PdfToolsLayout>
    );
}
