import { Head, Link } from '@inertiajs/react';
import {
    ArrowLeft,
    Calendar,
    Download,
    Edit3,
    ExternalLink,
    Eye,
    FileSpreadsheet,
    FileText,
    Folder,
    History,
    Info,
    User,
    X,
} from 'lucide-react';
import { useState } from 'react';
import CollaboraFrame, { type CollaboraLaunchConfig } from '@/components/CollaboraFrame';
import { Badge, Button } from '@/components/ui/primitives';
import { formatBytes, formatDateTime } from '@/lib/utils';

interface DocumentVersion {
    id: string;
    version_number: number;
    size_bytes: number;
    notes: string | null;
    created_at: string | null;
    uploader: { name: string } | null;
}

interface ViewerDocument {
    id: string;
    name: string;
    original_filename: string;
    mime_type: string;
    extension: string;
    size_bytes: number;
    description: string | null;
    current_version: number;
    is_previewable: boolean;
    is_office?: boolean;
    source: string;
    created_at: string | null;
    updated_at: string | null;
    owner: { id: number; name: string; email: string } | null;
    folder: { id: string; name: string } | null;
    tags: { id: number; name: string; color: string }[];
    versions: DocumentVersion[];
}

interface Props {
    document: ViewerDocument;
    collabora?: CollaboraLaunchConfig | null;
    canEdit?: boolean;
}

export default function DocumentViewer({ document, collabora, canEdit }: Props) {
    const [showDetails, setShowDetails] = useState(false);

    const previewUrl = `/app/documents/items/${document.id}/preview`;
    const downloadUrl = `/app/documents/items/${document.id}/download`;
    const backUrl = document.folder
        ? `/app/documents/files?folder=${document.folder.id}`
        : '/app/documents/files';

    const isImage = document.mime_type.startsWith('image/');
    const isPdf = document.mime_type === 'application/pdf';
    const isText = document.mime_type.startsWith('text/') && !document.is_office;
    const isOffice = Boolean(document.is_office && collabora);
    const isEditMode = collabora?.mode === 'edit';

    return (
        <>
            <Head title={document.name} />
            <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
                <header className="sticky top-0 z-20 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex min-w-0 items-center gap-3">
                        <Link
                            href={backUrl}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                            <ArrowLeft className="h-3.5 w-3.5" />
                            Back to Files
                        </Link>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <h1 className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                                    {document.name}
                                </h1>
                                <Badge variant="default">v{document.current_version}</Badge>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-2xs text-slate-500 dark:text-slate-400">
                                <span>{formatBytes(document.size_bytes)}</span>
                                <span>·</span>
                                <span>{document.mime_type}</span>
                                {document.folder && (
                                    <>
                                        <span>·</span>
                                        <span className="inline-flex items-center gap-1">
                                            <Folder className="h-3 w-3" />
                                            {document.folder.name}
                                        </span>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        {isOffice && canEdit && (
                            <Link
                                href={
                                    isEditMode
                                        ? `/app/documents/items/${document.id}/view`
                                        : `/app/documents/items/${document.id}/view?mode=edit`
                                }
                            >
                                <Button variant={isEditMode ? 'outline' : 'primary'} size="sm">
                                    {isEditMode ? (
                                        <>
                                            <Eye className="h-3.5 w-3.5" />
                                            View Mode
                                        </>
                                    ) : (
                                        <>
                                            <Edit3 className="h-3.5 w-3.5" />
                                            Edit in Collabora
                                        </>
                                    )}
                                </Button>
                            </Link>
                        )}
                        {isOffice && (
                            <Link
                                href={`/app/documents/items/${document.id}/office${isEditMode ? '?mode=edit' : ''}`}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                            >
                                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                                Fullscreen Office
                            </Link>
                        )}
                        <Button
                            variant={showDetails ? 'primary' : 'outline'}
                            size="sm"
                            onClick={() => setShowDetails((prev) => !prev)}
                        >
                            <Info className="h-3.5 w-3.5" />
                            Details &amp; Versions
                        </Button>
                        {document.is_previewable && (
                            <a
                                href={previewUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                            >
                                <ExternalLink className="h-3.5 w-3.5" />
                                Raw File
                            </a>
                        )}
                        <a
                            href={downloadUrl}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-blue-700"
                        >
                            <Download className="h-3.5 w-3.5" />
                            Download
                        </a>
                    </div>
                </header>

                <div className="flex min-h-0 flex-1 overflow-hidden">
                    <main className="flex min-h-0 flex-1 flex-col overflow-auto">
                        {isOffice && collabora ? (
                            <CollaboraFrame
                                config={collabora}
                                documentName={document.name}
                                downloadUrl={downloadUrl}
                            />
                        ) : isImage ? (
                            <div className="flex flex-1 items-center justify-center p-6">
                                <img
                                    src={previewUrl}
                                    alt={document.name}
                                    className="max-h-full max-w-full rounded-lg object-contain shadow-md"
                                />
                            </div>
                        ) : isPdf || isText ? (
                            <iframe
                                src={previewUrl}
                                title={document.name}
                                className="h-full w-full flex-1 border-0 bg-white"
                            />
                        ) : (
                            <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
                                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                    <FileText className="h-8 w-8" />
                                </div>
                                <div className="max-w-md space-y-1">
                                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                                        Preview not available in browser
                                    </h2>
                                    <p className="text-sm text-slate-500 dark:text-slate-400">
                                        {document.original_filename} ({document.mime_type}) cannot be rendered inline. Download the file to open it locally.
                                    </p>
                                </div>
                                <a
                                    href={downloadUrl}
                                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700"
                                >
                                    <Download className="h-4 w-4" />
                                    Download {document.original_filename}
                                </a>
                            </div>
                        )}
                    </main>

                    {showDetails && (
                        <aside className="w-80 shrink-0 overflow-y-auto border-l border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                                    Document Details
                                </h2>
                                <button
                                    type="button"
                                    onClick={() => setShowDetails(false)}
                                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                                    aria-label="Close details"
                                >
                                    <X className="h-4 w-4" />
                                </button>
                            </div>

                            <dl className="mt-4 space-y-3 text-xs">
                                <div>
                                    <dt className="text-slate-500 dark:text-slate-400">Original Filename</dt>
                                    <dd className="mt-0.5 break-all font-medium text-slate-900 dark:text-white">
                                        {document.original_filename}
                                    </dd>
                                </div>
                                {document.description && (
                                    <div>
                                        <dt className="text-slate-500 dark:text-slate-400">Description</dt>
                                        <dd className="mt-0.5 text-slate-700 dark:text-slate-300">
                                            {document.description}
                                        </dd>
                                    </div>
                                )}
                                {document.owner && (
                                    <div>
                                        <dt className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                                            <User className="h-3 w-3" /> Owner
                                        </dt>
                                        <dd className="mt-0.5 font-medium text-slate-900 dark:text-white">
                                            {document.owner.name}
                                        </dd>
                                    </div>
                                )}
                                {document.updated_at && (
                                    <div>
                                        <dt className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                                            <Calendar className="h-3 w-3" /> Last Updated
                                        </dt>
                                        <dd className="mt-0.5 text-slate-700 dark:text-slate-300">
                                            {formatDateTime(document.updated_at)}
                                        </dd>
                                    </div>
                                )}
                                {document.tags.length > 0 && (
                                    <div>
                                        <dt className="text-slate-500 dark:text-slate-400">Tags</dt>
                                        <dd className="mt-1 flex flex-wrap gap-1.5">
                                            {document.tags.map((tag) => (
                                                <Badge key={tag.id} variant="default">
                                                    {tag.name}
                                                </Badge>
                                            ))}
                                        </dd>
                                    </div>
                                )}
                            </dl>

                            <div className="mt-6 border-t border-slate-100 pt-4 dark:border-slate-800">
                                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                    <History className="h-3.5 w-3.5" />
                                    Version History ({document.versions.length})
                                </h3>
                                <ul className="mt-3 space-y-2.5">
                                    {document.versions.map((version) => (
                                        <li
                                            key={version.id}
                                            className="rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-800"
                                        >
                                            <div className="flex items-center justify-between font-medium text-slate-900 dark:text-white">
                                                <span>Version {version.version_number}</span>
                                                <span className="text-2xs text-slate-500">
                                                    {formatBytes(version.size_bytes)}
                                                </span>
                                            </div>
                                            {version.uploader && (
                                                <div className="mt-1 text-2xs text-slate-500 dark:text-slate-400">
                                                    By {version.uploader.name}
                                                    {version.created_at ? ` · ${formatDateTime(version.created_at)}` : ''}
                                                </div>
                                            )}
                                            {version.notes && (
                                                <p className="mt-1 text-2xs text-slate-600 dark:text-slate-300">
                                                    {version.notes}
                                                </p>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </aside>
                    )}
                </div>
            </div>
        </>
    );
}
