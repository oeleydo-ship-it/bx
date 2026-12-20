import { Head, Link } from '@inertiajs/react';
import { ArrowLeft, Download, Edit3, Eye, FileSpreadsheet, FileText, Presentation } from 'lucide-react';
import CollaboraFrame, { type CollaboraLaunchConfig } from '@/components/CollaboraFrame';
import { Badge, Button } from '@/components/ui/primitives';
import { formatBytes } from '@/lib/utils';

interface OfficeDocument {
    id: string;
    name: string;
    extension: string;
    size_bytes: number;
    current_version: number;
    folder_id: string | null;
    updated_at: string | null;
}

interface Props {
    document: OfficeDocument;
    collabora: CollaboraLaunchConfig;
    canEdit: boolean;
}

function getOfficeIcon(ext: string) {
    const lower = ext.toLowerCase();
    if (['xlsx', 'xls', 'ods', 'csv'].includes(lower)) {
        return <FileSpreadsheet className="h-4 w-4 text-emerald-600" />;
    }
    if (['pptx', 'ppt', 'odp'].includes(lower)) {
        return <Presentation className="h-4 w-4 text-orange-600" />;
    }
    return <FileText className="h-4 w-4 text-blue-600" />;
}

export default function OfficeViewer({ document, collabora, canEdit }: Props) {
    const backUrl = document.folder_id
        ? `/app/documents/files?folder=${document.folder_id}`
        : '/app/documents/files';
    const downloadUrl = `/app/documents/items/${document.id}/download`;
    const isEditMode = collabora.mode === 'edit';

    return (
        <>
            <Head title={`${document.name} · Collabora Online`} />
            <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
                <header className="sticky top-0 z-20 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex min-w-0 items-center gap-3">
                        <Link
                            href={backUrl}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                            <ArrowLeft className="h-3.5 w-3.5" />
                            Back to Files
                        </Link>
                        <div className="flex min-w-0 items-center gap-2">
                            {getOfficeIcon(document.extension)}
                            <h1 className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                                {document.name}
                            </h1>
                            <Badge variant="default">v{document.current_version}</Badge>
                            <Badge variant={isEditMode ? 'green' : 'blue'}>
                                {isEditMode ? 'Editing' : 'View Only'}
                            </Badge>
                            <span className="hidden text-xs text-slate-500 sm:inline">
                                {formatBytes(document.size_bytes)}
                            </span>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        {canEdit && (
                            <Link
                                href={
                                    isEditMode
                                        ? `/app/documents/items/${document.id}/office`
                                        : `/app/documents/items/${document.id}/office?mode=edit`
                                }
                            >
                                <Button variant={isEditMode ? 'outline' : 'primary'} size="sm">
                                    {isEditMode ? (
                                        <>
                                            <Eye className="h-3.5 w-3.5" />
                                            Switch to View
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
                        <a href={downloadUrl}>
                            <Button variant="outline" size="sm">
                                <Download className="h-3.5 w-3.5" />
                                Download
                            </Button>
                        </a>
                    </div>
                </header>

                <CollaboraFrame
                    config={collabora}
                    documentName={document.name}
                    downloadUrl={downloadUrl}
                />
            </div>
        </>
    );
}
