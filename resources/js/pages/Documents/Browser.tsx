import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Head, Link, router } from '@inertiajs/react';
import {
    ArrowUpDown,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    Copy,
    Download,
    Eye,
    FileSpreadsheet,
    FileText,
    Folder as FolderIcon,
    FolderPlus,
    Grid,
    History,
    List,
    MoreVertical,
    RotateCcw,
    Search,
    Share2,
    Star,
    Trash2,
    Upload,
    ExternalLink,
    Edit3,
    Tag as TagIcon,
    X,
} from 'lucide-react';
import { DocumentsLayout } from '@/layouts/DocumentsLayout';
import {
    Badge,
    Button,
    Card,
    EmptyState,
    Input,
    Label,
    Modal,
    Select,
} from '@/components/ui/primitives';
import { cn, formatBytes, formatDate, formatDateTime } from '@/lib/utils';

const OFFICE_EXTENSIONS = new Set([
    'docx',
    'doc',
    'odt',
    'rtf',
    'xlsx',
    'xls',
    'ods',
    'csv',
    'pptx',
    'ppt',
    'odp',
]);

function isOfficeDoc(extension: string): boolean {
    return OFFICE_EXTENSIONS.has(extension.toLowerCase());
}

interface FolderRow {
    id: string;
    name: string;
    parent_id: string | null;
    documents_count?: number;
    children_count?: number;
    created_at?: string;
    updated_at?: string;
    owner?: { id: number; name: string } | null;
    source?: string;
}

function formatDocusignTimestamp(iso?: string | null): { date: string; time: string } | null {
    if (!iso) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const yyyy = d.getFullYear();
    const rawHours = d.getHours();
    const period = rawHours >= 12 ? 'pm' : 'am';
    const hh = String(rawHours % 12 || 12).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    const sec = String(d.getSeconds()).padStart(2, '0');
    return { date: `${mm}/${dd}/${yyyy}`, time: `${hh}:${min}:${sec} ${period}` };
}

function YellowFolderIcon({ className = 'h-6 w-6' }: { className?: string }) {
    return (
        <svg
            viewBox="0 0 36 30"
            className={cn('shrink-0 drop-shadow-[0_1px_1px_rgba(0,0,0,0.08)]', className)}
            fill="none"
            aria-hidden="true"
        >
            <path
                d="M2.5 5.5C2.5 3.843 3.843 2.5 5.5 2.5H13.1C14.02 2.5 14.89 2.92 15.46 3.64L17.1 5.7H30.5C32.157 5.7 33.5 7.043 33.5 8.7V24.5C33.5 26.157 32.157 27.5 30.5 27.5H5.5C3.843 27.5 2.5 26.157 2.5 24.5V5.5Z"
                fill="#F59E0B"
            />
            <path
                d="M2.5 10.2C2.5 8.543 3.843 7.2 5.5 7.2H30.5C32.157 7.2 33.5 8.543 33.5 10.2V24.5C33.5 26.157 32.157 27.5 30.5 27.5H5.5C3.843 27.5 2.5 26.157 2.5 24.5V10.2Z"
                fill="#FACC15"
            />
            <path
                d="M5.5 7.2H30.5C32.157 7.2 33.5 8.543 33.5 10.2V11.2C33.5 9.543 32.157 8.2 30.5 8.2H5.5C3.843 8.2 2.5 9.543 2.5 11.2V10.2C2.5 8.543 3.843 7.2 5.5 7.2Z"
                fill="#FEF08A"
                fillOpacity="0.85"
            />
        </svg>
    );
}

function buildFolderTreeOptions(
    allFolders: { id: string; name: string; parent_id: string | null }[]
): { id: string; label: string }[] {
    const byParent = new Map<string | null, { id: string; name: string; parent_id: string | null }[]>();
    for (const f of allFolders) {
        const key = f.parent_id ?? null;
        const list = byParent.get(key) ?? [];
        list.push(f);
        byParent.set(key, list);
    }
    const result: { id: string; label: string }[] = [];
    const walk = (parentId: string | null, depth: number) => {
        const children = byParent.get(parentId) ?? [];
        for (const child of children) {
            const prefix = depth > 0 ? `${'\u00A0\u00A0'.repeat(depth)}↳ ` : '';
            result.push({ id: child.id, label: `${prefix}${child.name}` });
            walk(child.id, depth + 1);
        }
    };
    walk(null, 0);
    return result;
}

interface VersionRow {
    id: string;
    version_number: number;
    size_bytes: number;
    notes: string | null;
    created_at: string;
    uploader?: { name: string } | null;
}

interface ShareRow {
    id: string;
    permission: string;
    allow_download: boolean;
    expires_at: string | null;
    recipient?: { id: number; name: string; email: string } | null;
    view_count?: number;
    download_count?: number;
    last_viewed_at?: string | null;
}

/** Total times this document's external share links were opened. */
function linkViewCount(doc: { shares?: ShareRow[] }): { links: number; views: number } {
    const links = (doc.shares ?? []).filter((share) => !share.recipient);
    return { links: links.length, views: links.reduce((sum, share) => sum + (share.view_count ?? 0), 0) };
}

function plural(count: number, word: string): string {
    return `${count} ${word}${count === 1 ? '' : 's'}`;
}

/** Views, downloads and last open across a document's external share links, for the Shared by Me list. */
function ShareViewsCell({ shares, onOpen }: { shares?: ShareRow[]; onOpen: () => void }) {
    const links = (shares ?? []).filter((share) => !share.recipient);
    if (links.length === 0) {
        return <span className="text-slate-500 dark:text-slate-400">Team only</span>;
    }
    const views = links.reduce((sum, share) => sum + (share.view_count ?? 0), 0);
    const downloads = links.reduce((sum, share) => sum + (share.download_count ?? 0), 0);
    const lastViewed = links
        .map((share) => share.last_viewed_at)
        .filter((value): value is string => !!value)
        .sort()
        .pop();

    return (
        <button type="button" onClick={onOpen} className="text-left cursor-pointer" title="See each link">
            <span className="flex items-center gap-1.5 text-[15px] font-semibold text-[#191823] dark:text-white">
                <Eye className="h-4 w-4 text-[#5B5966]" />
                {plural(views, 'view')}
            </span>
            <span className="block text-slate-500 dark:text-slate-400">
                {plural(downloads, 'download')} · {plural(links.length, 'link')}
            </span>
            <span className="block text-slate-500 dark:text-slate-400">
                {lastViewed ? `Last opened ${formatDateTime(lastViewed)}` : 'Not opened yet'}
            </span>
        </button>
    );
}

interface TagRow {
    id: number;
    name: string;
    color: string;
}

interface AccessLogRow {
    id: number;
    action: string;
    ip_address: string | null;
    created_at: string;
    user?: { name: string } | null;
}

interface DocumentRow {
    id: string;
    name: string;
    original_filename: string;
    mime_type: string;
    extension: string;
    size_bytes: number;
    description: string | null;
    is_starred: boolean;
    source: string;
    source_reference_id: string | null;
    current_version: number;
    created_at: string;
    updated_at: string;
    folder_id: string | null;
    owner?: { id: number; name: string; email: string } | null;
    folder?: { id: string; name: string } | null;
    tags: TagRow[];
    versions: VersionRow[];
    shares: ShareRow[];
    access_logs?: AccessLogRow[];
}

const SECTION_TITLES: Record<string, string> = {
    files: 'My Files',
    recent: 'Recent Documents',
    'shared-with-me': 'Shared with Me',
    'shared-by-me': 'Shared by Me',
    starred: 'Starred Documents',
    folders: 'Folders',
    trash: 'Trash',
};

export default function DocumentsBrowser({
    section,
    currentFolder,
    breadcrumbs,
    folders,
    allFolders,
    documents,
    tags = [],
    orgMembers,
    filters,
}: {
    section: string;
    currentFolder: FolderRow | null;
    breadcrumbs: { id: string; name: string }[];
    folders: FolderRow[];
    allFolders: FolderRow[];
    documents: DocumentRow[];
    tags?: TagRow[];
    orgMembers: { id: number; name: string; email: string }[];
    filters: { search: string; type: string; tag?: string; sort: string; folder: string | null };
}) {
    const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
    const [dragging, setDragging] = useState(false);
    const [uploadProgress, setUploadProgress] = useState<number | null>(null);
    const [search, setSearch] = useState(filters.search || '');
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [selectedFolderIds, setSelectedFolderIds] = useState<string[]>([]);
    const [starredFolderIds, setStarredFolderIds] = useState<string[]>([]);
    const [bulkMoveFolder, setBulkMoveFolder] = useState('');

    const [folderModal, setFolderModal] = useState(false);
    const [folderName, setFolderName] = useState('');

    const [activeDoc, setActiveDoc] = useState<DocumentRow | null>(null);
    const [previewTab, setPreviewTab] = useState<'preview' | 'versions' | 'details' | 'activity'>('preview');
    const [newTagName, setNewTagName] = useState('');

    const [shareDoc, setShareDoc] = useState<DocumentRow | null>(null);
    const [shareType, setShareType] = useState<'external' | 'internal'>('external');
    const [shareUserId, setShareUserId] = useState<string>('');
    const [sharePassword, setSharePassword] = useState('');
    const [shareErrors, setShareErrors] = useState<Record<string, string>>({});
    const [shareExpires, setShareExpires] = useState('');
    const [shareDownload, setShareDownload] = useState(true);

    const [renameDoc, setRenameDoc] = useState<DocumentRow | null>(null);
    const [renameName, setRenameName] = useState('');
    const [renameDesc, setRenameDesc] = useState('');
    const [moveFolderId, setMoveFolderId] = useState<string>('');

    const [versionNotes, setVersionNotes] = useState('');
    const [openActionMenuId, setOpenActionMenuId] = useState<string | null>(null);
    const [perPage, setPerPage] = useState<number>(25);
    const [currentPage, setCurrentPage] = useState<number>(1);
    const versionInputRef = useRef<HTMLInputElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const uploadButtonRef = useRef<HTMLButtonElement>(null);
    const [uploadRequested] = useState(
        () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('upload') === '1'
    );
    const isFoldersRoot = section === 'folders' && !currentFolder;

    useEffect(() => {
        if (uploadRequested) {
            uploadButtonRef.current?.focus();
        }
    }, [uploadRequested]);

    const isTrash = section === 'trash';
    const isSharedByMe = section === 'shared-by-me';

    useEffect(() => {
        if (!openActionMenuId) return;
        const close = () => setOpenActionMenuId(null);
        document.addEventListener('click', close);
        return () => document.removeEventListener('click', close);
    }, [openActionMenuId]);

    useEffect(() => {
        setCurrentPage(1);
    }, [section, currentFolder?.id, filters.search, filters.type, filters.tag, filters.sort, perPage]);

    const inlineFolders = useMemo(
        () => (section === 'files' ? folders : []),
        [section, folders]
    );
    const totalListItems = inlineFolders.length + documents.length;
    const totalPages = Math.max(1, Math.ceil(totalListItems / perPage));
    const safePage = Math.min(currentPage, totalPages);
    const startIdx = (safePage - 1) * perPage;
    const endIdx = startIdx + perPage;

    const pagedFolders = useMemo(
        () => inlineFolders.slice(startIdx, Math.min(endIdx, inlineFolders.length)),
        [inlineFolders, startIdx, endIdx]
    );
    const pagedDocuments = useMemo(() => {
        const docStart = Math.max(0, startIdx - inlineFolders.length);
        const docEnd = Math.max(0, endIdx - inlineFolders.length);
        return documents.slice(docStart, docEnd);
    }, [documents, inlineFolders.length, startIdx, endIdx]);

    const uploadFiles = (fileList: FileList | null) => {
        if (!fileList || fileList.length === 0) return;
        const formData = new FormData();
        Array.from(fileList).forEach((f) => formData.append('files[]', f));
        if (currentFolder) formData.append('folder_id', currentFolder.id);

        router.post('/app/documents/upload', formData, {
            onProgress: (p) => setUploadProgress(p?.percentage ?? null),
            onFinish: () => setUploadProgress(null),
        });
    };

    const applyFilters = (overrides: Record<string, string | null> = {}) => {
        router.get(
            `/app/documents/${section}`,
            {
                search,
                type: filters.type,
                tag: filters.tag || '',
                sort: filters.sort,
                folder: currentFolder?.id ?? undefined,
                ...overrides,
            },
            { preserveState: true }
        );
    };

    const toggleSelect = (id: string) => {
        setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    };

    const toggleSelectFolder = (id: string) => {
        setSelectedFolderIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    };

    const toggleStarFolder = (id: string) => {
        setStarredFolderIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    };

    const runBulkAction = (action: 'trash' | 'move' | 'star') => {
        if (selectedIds.length === 0) return;
        router.post(
            '/app/documents/bulk',
            {
                action,
                document_ids: selectedIds,
                folder_id: action === 'move' ? bulkMoveFolder || null : null,
            },
            { onSuccess: () => setSelectedIds([]) }
        );
    };

    const createFolder = (e: React.FormEvent) => {
        e.preventDefault();
        router.post(
            '/app/documents/folders',
            { name: folderName, parent_id: currentFolder?.id ?? null },
            {
                onSuccess: () => {
                    setFolderName('');
                    setFolderModal(false);
                },
            }
        );
    };

    const submitRenameMove = (e: React.FormEvent) => {
        e.preventDefault();
        if (!renameDoc) return;
        router.put(
            `/app/documents/items/${renameDoc.id}`,
            { name: renameName, description: renameDesc || null, folder_id: moveFolderId || null },
            { onSuccess: () => setRenameDoc(null) }
        );
    };

    const submitShare = (e: React.FormEvent) => {
        e.preventDefault();
        if (!shareDoc) return;
        setShareErrors({});
        router.post(
            `/app/documents/items/${shareDoc.id}/shares`,
            {
                shared_with_user_id: shareType === 'internal' ? Number(shareUserId) || null : null,
                allow_download: shareDownload,
                password: shareType === 'external' && sharePassword ? sharePassword : null,
                expires_at: shareExpires || null,
            },
            {
                preserveScroll: true,
                onError: (errors) => setShareErrors(errors),
                onSuccess: () => {
                    setShareErrors({});
                    setSharePassword('');
                    setShareExpires('');
                    setShareDoc(null);
                },
            }
        );
    };

    const uploadNewVersion = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (!activeDoc || !e.target.files?.[0]) return;
        const fd = new FormData();
        fd.append('file', e.target.files[0]);
        if (versionNotes) fd.append('notes', versionNotes);
        router.post(`/app/documents/items/${activeDoc.id}/versions`, fd, {
            onSuccess: () => {
                setVersionNotes('');
                setActiveDoc(null);
            },
        });
    };

    return (
        <DocumentsLayout>
            <Head title={SECTION_TITLES[section] || 'Documents'} />

            <div
                className="page-body lg:px-10 lg:py-8 flex min-h-[calc(100dvh-118px)] flex-col space-y-6 bg-white dark:bg-slate-950"
                onDragOver={(e) => {
                    e.preventDefault();
                    if (!isTrash && !isFoldersRoot) setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    if (!isTrash && !isFoldersRoot) uploadFiles(e.dataTransfer.files);
                }}
            >
                {/* Header & Breadcrumbs (Upload Files & New Folder kept in exact top-right spot) */}
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div>
                        <div className="flex flex-wrap items-center gap-2">
                            <Link
                                href={`/app/documents/${section}`}
                                className="document-title hover:text-link dark:hover:text-blue-300"
                            >
                                {SECTION_TITLES[section] || 'My Files'}
                            </Link>
                            {breadcrumbs.map((bc) => (
                                <React.Fragment key={bc.id}>
                                    <ChevronRight className="h-5 w-5 text-[#767483]" />
                                    <Link
                                        href={`/app/documents/files?folder=${bc.id}`}
                                        className="document-title hover:text-link dark:hover:text-blue-300"
                                    >
                                        {bc.name}
                                    </Link>
                                </React.Fragment>
                            ))}
                        </div>
                        {isTrash && (
                            <p className="mt-1 text-[13px] text-nav dark:text-slate-400">
                                Restore deleted files or permanently remove them to reclaim storage.
                            </p>
                        )}
                    </div>

                    {!isTrash ? (
                        <div className="flex items-center gap-2.5">
                            {!isFoldersRoot && (
                                <>
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        multiple
                                        className="hidden"
                                        onChange={(e) => uploadFiles(e.target.files)}
                                    />
                                    <Button
                                        ref={uploadButtonRef}
                                        className={cn(
                                            'h-10 text-base font-semibold',
                                            uploadRequested && 'ring-4 ring-blue-600/30 ring-offset-2'
                                        )}
                                        onClick={() => fileInputRef.current?.click()}
                                    >
                                        <Upload className="h-4 w-4" />
                                        Upload Files
                                    </Button>
                                </>
                            )}
                            <Button
                                className="h-10 border-field text-base"
                                variant={isFoldersRoot ? 'primary' : 'outline'}
                                onClick={() => setFolderModal(true)}
                            >
                                <FolderPlus className="h-4 w-4" />
                                New Folder
                            </Button>
                        </div>
                    ) : (
                        (documents.length > 0 || folders.length > 0) && (
                            <Button
                                variant="danger"
                                size="sm"
                                onClick={() => {
                                    if (confirm('Permanently delete all items in Trash and reclaim storage?')) {
                                        router.delete('/app/documents/trash/empty');
                                    }
                                }}
                            >
                                <Trash2 className="h-4 w-4" />
                                Empty Trash
                            </Button>
                        )
                    )}
                </div>

                {/* Drag-and-drop indicator & Upload Progress */}
                {dragging && (
                    <div className="rounded-[4px] border-2 border-dashed border-[#26065D] bg-[#F4F1FA] p-6 text-center text-[14px] font-medium text-[#26065D] dark:bg-blue-950/40 dark:text-blue-300">
                        Drop files here to upload to {currentFolder ? currentFolder.name : 'My Files'}
                    </div>
                )}

                {uploadProgress !== null && (
                    <div className="rounded-[4px] border border-[#CFC3E8] bg-[#F4F1FA] p-3 dark:border-blue-900 dark:bg-blue-950/40">
                        <div className="flex justify-between text-[13px] font-medium text-[#26065D] dark:text-blue-300">
                            <span>Uploading files...</span>
                            <span>{uploadProgress}%</span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-[2px] bg-[#E7E1F3]">
                            <div
                                className="h-full bg-[#26065D] transition-all"
                                style={{ width: `${uploadProgress}%` }}
                            />
                        </div>
                    </div>
                )}

                {/* Docusign Filter Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            applyFilters();
                        }}
                        className="flex flex-1 flex-wrap items-center gap-2"
                    >
                        <div className="relative w-full sm:w-[248px]">
                            <Search
                                className="pointer-events-none absolute top-1/2 left-2.5 h-[15px] w-[15px] -translate-y-1/2 text-slate-900 dark:text-slate-300"
                                strokeWidth={2}
                            />
                            <input
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder={`Search ${SECTION_TITLES[section] || 'My Files'}`}
                                className="h-8 w-full rounded-[4px] border border-field bg-white pr-3 pl-8 text-base font-normal text-slate-900 placeholder:text-nav focus:border-[#26065D] focus:ring-1 focus:ring-[#26065D] focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                            />
                        </div>

                        {section === 'files' && allFolders.length > 0 && (
                            <select
                                value={currentFolder?.id || ''}
                                onChange={(e) => applyFilters({ folder: e.target.value || null })}
                                aria-label="Filter by folder"
                                className="h-8 rounded-[4px] border border-field bg-white px-3 text-xs font-normal text-slate-900 focus:border-[#26065D] focus:ring-1 focus:ring-[#26065D] focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                            >
                                <option value="">All Folders</option>
                                {buildFolderTreeOptions(allFolders).map((f) => (
                                    <option key={f.id} value={f.id}>
                                        {f.label}
                                    </option>
                                ))}
                            </select>
                        )}

                        <select
                            value={filters.type}
                            onChange={(e) => applyFilters({ type: e.target.value })}
                            aria-label="Filter by file type"
                            className="h-8 rounded-[4px] border border-field bg-white px-3 text-xs font-normal text-slate-900 focus:border-[#26065D] focus:ring-1 focus:ring-[#26065D] focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                        >
                            <option value="">All Types</option>
                            <option value="pdf">PDF</option>
                            <option value="docx">DOCX</option>
                            <option value="xlsx">XLSX</option>
                            <option value="pptx">PPTX</option>
                            <option value="png">PNG</option>
                            <option value="jpg">JPG</option>
                            <option value="csv">CSV</option>
                            <option value="txt">TXT</option>
                            <option value="zip">ZIP</option>
                        </select>

                        <select
                            value={filters.sort}
                            onChange={(e) => applyFilters({ sort: e.target.value })}
                            aria-label="Sort files"
                            className="h-8 rounded-[4px] border border-field bg-white px-3 text-xs font-normal text-slate-900 focus:border-[#26065D] focus:ring-1 focus:ring-[#26065D] focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                        >
                            <option value="updated_desc">Date: Newest</option>
                            <option value="name_asc">Name (A–Z)</option>
                            <option value="name_desc">Name (Z–A)</option>
                            <option value="size_desc">Size: Largest</option>
                        </select>

                        {tags.length > 0 && (
                            <select
                                value={filters.tag || ''}
                                onChange={(e) => applyFilters({ tag: e.target.value })}
                                aria-label="Filter by tag"
                                className="h-8 rounded-[4px] border border-field bg-white px-3 text-xs font-normal text-slate-900 focus:border-[#26065D] focus:ring-1 focus:ring-[#26065D] focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                            >
                                <option value="">All Tags</option>
                                {tags.map((t) => (
                                    <option key={t.id} value={String(t.id)}>
                                        #{t.name}
                                    </option>
                                ))}
                            </select>
                        )}

                        <button
                            type="button"
                            onClick={() => {
                                setSearch('');
                                router.get(`/app/documents/${section}`, {}, { preserveState: false });
                            }}
                            className="ml-1 h-8 rounded-[4px] bg-[#ECEBF0] px-4 text-xs font-medium text-slate-900 transition-colors hover:bg-[#DFDDE6] dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                        >
                            Clear
                        </button>
                    </form>

                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            title="List view"
                            onClick={() => setViewMode('list')}
                            className={cn(
                                'flex h-8 w-[34px] items-center justify-center rounded-[4px] transition-colors cursor-pointer',
                                viewMode === 'list'
                                    ? 'bg-[#ECEBF0] text-slate-900 dark:bg-slate-800 dark:text-white'
                                    : 'text-nav hover:bg-[#F7F6F9] hover:text-slate-900'
                            )}
                        >
                            <List className="h-4 w-4" />
                        </button>
                        <button
                            type="button"
                            title="Grid view"
                            onClick={() => setViewMode('grid')}
                            className={cn(
                                'flex h-8 w-[34px] items-center justify-center rounded-[4px] transition-colors cursor-pointer',
                                viewMode === 'grid'
                                    ? 'bg-[#ECEBF0] text-slate-900 dark:bg-slate-800 dark:text-white'
                                    : 'text-nav hover:bg-[#F7F6F9] hover:text-slate-900'
                            )}
                        >
                            <Grid className="h-4 w-4" />
                        </button>
                    </div>
                </div>

                {/* Folders Grid (shown on Folders and Trash views; My Files displays folders inline) */}
                {section !== 'files' && folders.length > 0 && (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                        {folders.map((folder) => (
                            <div
                                key={folder.id}
                                className="group flex items-center justify-between rounded-[4px] border border-[#E6E5EA] bg-white p-3.5 hover:border-[#26065D] dark:border-slate-800 dark:bg-slate-900"
                            >
                                <Link
                                    href={`/app/documents/files?folder=${folder.id}`}
                                    className="flex min-w-0 flex-1 items-center gap-3"
                                >
                                    <YellowFolderIcon className="h-7 w-7" />
                                    <div className="min-w-0">
                                        <div className="document-link truncate text-base">
                                            {folder.name}
                                        </div>
                                        <div className="text-[12px] text-nav">
                                            {folder.documents_count ?? 0}{' '}
                                            {(folder.documents_count ?? 0) === 1 ? 'file' : 'files'}
                                            {(folder.children_count ?? 0) > 0 &&
                                                ` · ${folder.children_count} ${folder.children_count === 1 ? 'subfolder' : 'subfolders'}`}
                                        </div>
                                    </div>
                                </Link>
                                {!isTrash ? (
                                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100">
                                        <button
                                            type="button"
                                            title="Rename folder"
                                            onClick={() => {
                                                const next = prompt('Rename folder:', folder.name);
                                                if (next && next.trim() && next.trim() !== folder.name) {
                                                    router.put(`/app/documents/folders/${folder.id}`, {
                                                        name: next.trim(),
                                                    });
                                                }
                                            }}
                                            className="rounded p-1 text-nav hover:text-[#26065D] cursor-pointer"
                                        >
                                            <Edit3 className="h-3.5 w-3.5" />
                                        </button>
                                        <button
                                            type="button"
                                            title="Move folder to trash"
                                            onClick={() => {
                                                if (confirm(`Move folder "${folder.name}" to trash?`)) {
                                                    router.delete(`/app/documents/folders/${folder.id}`);
                                                }
                                            }}
                                            className="rounded p-1 text-nav hover:text-red-600 cursor-pointer"
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                    </div>
                                ) : (
                                    <Button
                                        size="xs"
                                        variant="outline"
                                        onClick={() => router.post(`/app/documents/folders/${folder.id}/restore`)}
                                    >
                                        Restore
                                    </Button>
                                )}
                            </div>
                        ))}
                    </div>
                )}

                {/* Bulk Action Toolbar */}
                {!isTrash && (selectedIds.length > 0 || selectedFolderIds.length > 0) && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[4px] border border-[#CFC3E8] bg-[#F4F1FA] px-4 py-2.5 text-[13px] dark:border-blue-900 dark:bg-blue-950/50">
                        <span className="font-semibold text-slate-900 dark:text-blue-200">
                            {selectedIds.length + selectedFolderIds.length} item
                            {selectedIds.length + selectedFolderIds.length === 1 ? '' : 's'} selected
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                            {selectedIds.length > 0 && (
                                <>
                                    <Select
                                        value={bulkMoveFolder}
                                        onChange={(e) => setBulkMoveFolder(e.target.value)}
                                        className="h-8 w-44 text-[13px]"
                                    >
                                        <option value="">Root (My Files)</option>
                                        {allFolders.map((f) => (
                                            <option key={f.id} value={f.id}>
                                                {f.name}
                                            </option>
                                        ))}
                                    </Select>
                                    <Button size="xs" variant="outline" onClick={() => runBulkAction('move')}>
                                        Move
                                    </Button>
                                    <Button size="xs" variant="outline" onClick={() => runBulkAction('star')}>
                                        Star
                                    </Button>
                                    <Button size="xs" variant="danger" onClick={() => runBulkAction('trash')}>
                                        Move to Trash
                                    </Button>
                                </>
                            )}
                            <Button
                                size="xs"
                                variant="secondary"
                                onClick={() => {
                                    setSelectedIds([]);
                                    setSelectedFolderIds([]);
                                }}
                            >
                                Clear
                            </Button>
                        </div>
                    </div>
                )}

                {/* Documents & Inline Folders List or Grid */}
                {documents.length === 0 && folders.length === 0 ? (
                    <EmptyState
                        icon={FileText}
                        title={isTrash ? 'Trash is empty' : 'No documents found'}
                        description={
                            isTrash
                                ? 'Deleted documents will appear here during the retention period.'
                                : 'Upload your first document or create a folder to get started.'
                        }
                        action={
                            !isTrash ? (
                                isFoldersRoot ? (
                                    <Button onClick={() => setFolderModal(true)}>
                                        <FolderPlus className="h-4 w-4" /> New Folder
                                    </Button>
                                ) : (
                                    <Button onClick={() => fileInputRef.current?.click()}>
                                        <Upload className="h-4 w-4" /> Upload Files
                                    </Button>
                                )
                            ) : undefined
                        }
                    />
                ) : documents.length === 0 && (section !== 'files' || folders.length === 0) ? null : viewMode === 'grid' ? (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        {section === 'files' &&
                            folders.map((folder) => (
                                <Card
                                    key={`folder-${folder.id}`}
                                    className="group flex flex-col justify-between p-4 transition-colors hover:border-[#26065D]"
                                >
                                    <Link
                                        href={`/app/documents/files?folder=${folder.id}`}
                                        className="block"
                                    >
                                        <div className="flex items-start justify-between">
                                            <YellowFolderIcon className="h-9 w-9" />
                                            <Badge variant="default">Folder</Badge>
                                        </div>
                                        <div className="mt-3 document-link truncate text-base">
                                            {folder.name}
                                        </div>
                                        <div className="mt-1 text-[12px] text-nav">
                                            {folder.documents_count ?? 0}{' '}
                                            {(folder.documents_count ?? 0) === 1 ? 'file' : 'files'}
                                            {(folder.children_count ?? 0) > 0 &&
                                                ` · ${folder.children_count} ${folder.children_count === 1 ? 'subfolder' : 'subfolders'}`}
                                        </div>
                                    </Link>
                                    <div className="mt-4 flex items-center justify-between border-t border-[#E6E5EA] pt-3 dark:border-slate-800">
                                        <Link href={`/app/documents/files?folder=${folder.id}`}>
                                            <Button size="xs">Open</Button>
                                        </Link>
                                        <div className="flex items-center gap-1">
                                            <button
                                                type="button"
                                                title="Rename folder"
                                                onClick={() => {
                                                    const next = prompt('Rename folder:', folder.name);
                                                    if (next && next.trim() && next.trim() !== folder.name) {
                                                        router.put(`/app/documents/folders/${folder.id}`, {
                                                            name: next.trim(),
                                                        });
                                                    }
                                                }}
                                                className="rounded p-1 text-nav hover:text-[#26065D] cursor-pointer"
                                            >
                                                <Edit3 className="h-3.5 w-3.5" />
                                            </button>
                                            <button
                                                type="button"
                                                title="Move folder to trash"
                                                onClick={() => {
                                                    if (confirm(`Move folder "${folder.name}" to trash?`)) {
                                                        router.delete(`/app/documents/folders/${folder.id}`);
                                                    }
                                                }}
                                                className="rounded p-1 text-nav hover:text-red-600 cursor-pointer"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                        </div>
                                    </div>
                                </Card>
                            ))}
                        {documents.map((doc) => (
                            <Card key={doc.id} className="flex flex-col justify-between p-4 hover:border-[#26065D]">
                                <div>
                                    <div className="flex items-start justify-between">
                                        <div className="flex h-9 w-9 items-center justify-center rounded-[4px] bg-[#F4F1FA] text-[11px] font-bold text-[#26065D] uppercase dark:bg-blue-950/60 dark:text-blue-300">
                                            {doc.extension || 'FILE'}
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                router.put(`/app/documents/items/${doc.id}`, {
                                                    is_starred: !doc.is_starred,
                                                })
                                            }
                                            className="cursor-pointer"
                                        >
                                            <Star
                                                className={cn(
                                                    'h-[18px] w-[18px]',
                                                    doc.is_starred
                                                        ? 'fill-[#26065D] text-[#26065D]'
                                                        : 'text-[#353342] hover:text-[#26065D]'
                                                )}
                                                strokeWidth={1.75}
                                            />
                                        </button>
                                    </div>
                                    <a
                                        href={`/app/documents/items/${doc.id}/view`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="mt-3 block document-link truncate text-base"
                                    >
                                        {doc.name}
                                    </a>
                                    <div className="mt-1 flex items-center gap-2 text-[12px] text-nav">
                                        <span>{formatBytes(doc.size_bytes)}</span>
                                        <span>· v{doc.current_version}</span>
                                    </div>
                                    {doc.source === 'client_portal' && (
                                        <Badge variant="purple" className="mt-2">
                                            Source: Client Portal
                                        </Badge>
                                    )}
                                </div>
                                <div className="mt-4 flex items-center justify-between border-t border-[#E6E5EA] pt-3 dark:border-slate-800">
                                    <a
                                        href={`/app/documents/items/${doc.id}/view`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        <Button size="xs">Open</Button>
                                    </a>
                                    <a
                                        href={`/app/documents/items/${doc.id}/download`}
                                        className="text-[13px] font-medium text-[#26065D] hover:underline dark:text-blue-300"
                                    >
                                        Download
                                    </a>
                                </div>
                            </Card>
                        ))}
                    </div>
                ) : (
                    /* Exact Docusign Borderless Flat Table + Pagination Footer */
                    <div className="flex flex-1 flex-col justify-between">
                        <div className="overflow-x-visible">
                            <table className="w-full border-collapse text-left">
                                <thead>
                                    <tr className="border-b border-[#E6E5EA] text-[12px] font-bold text-slate-900 dark:border-slate-800 dark:text-slate-100">
                                        {!isTrash && (
                                            <th className="w-11 py-3 pr-2 pl-2">
                                                <input
                                                    type="checkbox"
                                                    aria-label="Select all items"
                                                    checked={
                                                        totalListItems > 0 &&
                                                        selectedIds.length === documents.length &&
                                                        selectedFolderIds.length === inlineFolders.length
                                                    }
                                                    onChange={(e) => {
                                                        setSelectedIds(
                                                            e.target.checked ? documents.map((d) => d.id) : []
                                                        );
                                                        setSelectedFolderIds(
                                                            e.target.checked ? inlineFolders.map((f) => f.id) : []
                                                        );
                                                    }}
                                                    className="h-[18px] w-[18px] rounded-[2px] border border-field accent-[#26065D] cursor-pointer"
                                                />
                                            </th>
                                        )}
                                        {!isTrash && <th className="w-10 py-3 px-1" aria-label="Favorite" />}
                                        <th className="py-3 px-3">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    applyFilters({
                                                        sort:
                                                            filters.sort === 'name_asc'
                                                                ? 'name_desc'
                                                                : 'name_asc',
                                                    })
                                                }
                                                className="inline-flex items-center gap-1 font-bold text-slate-900 hover:text-[#26065D] dark:text-slate-100 cursor-pointer"
                                            >
                                                <span>Name</span>
                                                <ArrowUpDown className="h-3.5 w-3.5 text-slate-900 dark:text-slate-300" />
                                            </button>
                                        </th>
                                        <th className="hidden py-3 px-3 md:table-cell">
                                            <span className="inline-flex items-center gap-1">
                                                <span>Owner</span>
                                                <ArrowUpDown className="h-3.5 w-3.5 text-slate-900 dark:text-slate-300" />
                                            </span>
                                        </th>
                                        <th className="hidden py-3 px-3 sm:table-cell">
                                            <button
                                                type="button"
                                                onClick={() => applyFilters({ sort: 'size_desc' })}
                                                className="inline-flex items-center gap-1 font-bold text-slate-900 hover:text-[#26065D] dark:text-slate-100 cursor-pointer"
                                            >
                                                <span>Size</span>
                                                <ArrowUpDown className="h-3.5 w-3.5 text-slate-900 dark:text-slate-300" />
                                            </button>
                                        </th>
                                        <th className="hidden py-3 px-3 lg:table-cell">
                                            <span className="inline-flex items-center gap-1">
                                                <span>Created Date</span>
                                                <ArrowUpDown className="h-3.5 w-3.5 text-slate-900 dark:text-slate-300" />
                                            </span>
                                        </th>
                                        <th className="py-3 px-3">
                                            <button
                                                type="button"
                                                onClick={() => applyFilters({ sort: 'updated_desc' })}
                                                className="inline-flex items-center gap-1 font-bold text-slate-900 hover:text-[#26065D] dark:text-slate-100 cursor-pointer"
                                            >
                                                <span>Last Change</span>
                                                <ChevronDown className="h-3.5 w-3.5 text-slate-900 dark:text-slate-300" />
                                            </button>
                                        </th>
                                        <th className="hidden py-3 px-3 xl:table-cell">Folders</th>
                                        {isSharedByMe && <th className="py-3 px-3">Link views</th>}
                                        <th className="py-3 pr-2 pl-3 text-right" aria-label="Actions" />
                                    </tr>
                                </thead>

                                <tbody className="divide-y divide-[#E6E5EA] border-b border-[#E6E5EA] dark:divide-slate-800 dark:border-slate-800">
                                    {pagedFolders.map((folder) => {
                                        const createdTs = formatDocusignTimestamp(folder.created_at || folder.updated_at);
                                        const updatedTs = formatDocusignTimestamp(folder.updated_at);
                                        const menuKey = `folder:${folder.id}`;

                                        return (
                                            <tr
                                                key={`folder-row-${folder.id}`}
                                                className="group transition-colors hover:bg-[#F7F6F9] dark:hover:bg-slate-900/60"
                                            >
                                                {!isTrash && (
                                                    <td className="py-3.5 pr-2 pl-2">
                                                        <input
                                                            type="checkbox"
                                                            aria-label={`Select folder ${folder.name}`}
                                                            checked={selectedFolderIds.includes(folder.id)}
                                                            onChange={() => toggleSelectFolder(folder.id)}
                                                            className="h-[18px] w-[18px] rounded-[2px] border border-field accent-[#26065D] cursor-pointer"
                                                        />
                                                    </td>
                                                )}
                                                {!isTrash && (
                                                    <td className="py-3.5 px-1">
                                                        <button
                                                            type="button"
                                                            aria-label={
                                                                starredFolderIds.includes(folder.id)
                                                                    ? 'Unstar folder'
                                                                    : 'Star folder'
                                                            }
                                                            onClick={() => toggleStarFolder(folder.id)}
                                                            className="flex h-7 w-7 items-center justify-center rounded-[4px] hover:bg-[#ECEBF0] cursor-pointer"
                                                        >
                                                            <Star
                                                                className={cn(
                                                                    'h-[18px] w-[18px]',
                                                                    starredFolderIds.includes(folder.id)
                                                                        ? 'fill-[#26065D] text-[#26065D] dark:fill-blue-300 dark:text-blue-300'
                                                                        : 'text-slate-900 hover:text-[#26065D] dark:text-slate-300'
                                                                )}
                                                                strokeWidth={1.75}
                                                            />
                                                        </button>
                                                    </td>
                                                )}
                                                <td className="py-3.5 px-3">
                                                    <Link
                                                        href={`/app/documents/files?folder=${folder.id}`}
                                                        className="flex items-center gap-3"
                                                    >
                                                        <YellowFolderIcon className="h-6 w-6" />
                                                        <div className="min-w-0">
                                                            <div className="document-link truncate text-base">
                                                                {folder.name}
                                                            </div>
                                                            <div className="text-[12px] text-nav dark:text-slate-400">
                                                                Folder
                                                                {(folder.children_count ?? 0) > 0 &&
                                                                    ` · ${folder.children_count} ${folder.children_count === 1 ? 'subfolder' : 'subfolders'}`}
                                                            </div>
                                                        </div>
                                                    </Link>
                                                </td>
                                                <td className="hidden whitespace-nowrap py-3.5 px-3 text-xs text-slate-900 md:table-cell dark:text-slate-200">
                                                    {folder.owner?.name || '—'}
                                                </td>
                                                <td className="hidden whitespace-nowrap py-3.5 px-3 text-xs text-slate-900 sm:table-cell dark:text-slate-300">
                                                    {folder.documents_count ?? 0}{' '}
                                                    {(folder.documents_count ?? 0) === 1 ? 'file' : 'files'}
                                                </td>
                                                <td className="hidden whitespace-nowrap py-3.5 px-3 lg:table-cell">
                                                    {createdTs ? (
                                                        <div className="leading-tight">
                                                            <div className="text-xs text-slate-900 dark:text-slate-200">
                                                                {createdTs.date}
                                                            </div>
                                                            <div className="text-[12px] text-[#353342] dark:text-slate-400">
                                                                {createdTs.time}
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <span className="text-[13px] text-nav">—</span>
                                                    )}
                                                </td>
                                                <td className="whitespace-nowrap py-3.5 px-3">
                                                    {updatedTs ? (
                                                        <div className="leading-tight">
                                                            <div className="text-xs text-slate-900 dark:text-slate-200">
                                                                {updatedTs.date}
                                                            </div>
                                                            <div className="text-[12px] text-[#353342] dark:text-slate-400">
                                                                {updatedTs.time}
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <span className="text-[13px] text-nav">—</span>
                                                    )}
                                                </td>
                                                <td className="hidden whitespace-nowrap py-3.5 px-3 text-xs text-nav xl:table-cell">
                                                    {currentFolder?.name || ''}
                                                </td>
                                                {isSharedByMe && <td className="py-3.5 px-3" />}
                                                <td className="whitespace-nowrap py-3.5 pr-2 pl-3 text-right">
                                                    <div className="relative inline-flex items-center justify-end gap-3">
                                                        <Link
                                                            href={`/app/documents/files?folder=${folder.id}`}
                                                            className="inline-flex h-8 min-w-[74px] items-center justify-center rounded-[4px] bg-[#26065D] px-4 text-xs font-medium text-white transition-colors hover:bg-[#1B0442]"
                                                        >
                                                            Open
                                                        </Link>
                                                        <button
                                                            type="button"
                                                            aria-label="Folder actions"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setOpenActionMenuId((prev) =>
                                                                    prev === menuKey ? null : menuKey
                                                                );
                                                            }}
                                                            className="flex h-8 w-8 items-center justify-center rounded-[4px] text-slate-900 hover:bg-[#ECEBF0] dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                                                        >
                                                            <MoreVertical className="h-[18px] w-[18px]" />
                                                        </button>

                                                        {openActionMenuId === menuKey && (
                                                            <div
                                                                onClick={(e) => e.stopPropagation()}
                                                                className="absolute top-full right-0 z-30 mt-1 w-48 rounded-[4px] border border-[#E6E5EA] bg-white py-1.5 text-left shadow-lg dark:border-slate-700 dark:bg-slate-900"
                                                            >
                                                                <Link
                                                                    href={`/app/documents/files?folder=${folder.id}`}
                                                                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs text-slate-900 hover:bg-[#F7F6F9] dark:text-slate-100 dark:hover:bg-slate-800"
                                                                >
                                                                    <FolderIcon className="h-4 w-4 text-[#353342]" />
                                                                    Open Folder
                                                                </Link>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setOpenActionMenuId(null);
                                                                        const next = prompt('Rename folder:', folder.name);
                                                                        if (next && next.trim() && next.trim() !== folder.name) {
                                                                            router.put(`/app/documents/folders/${folder.id}`, {
                                                                                name: next.trim(),
                                                                            });
                                                                        }
                                                                    }}
                                                                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs text-slate-900 hover:bg-[#F7F6F9] dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                                                >
                                                                    <Edit3 className="h-4 w-4 text-[#353342]" />
                                                                    Rename
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setOpenActionMenuId(null);
                                                                        if (confirm(`Move folder "${folder.name}" to trash?`)) {
                                                                            router.delete(`/app/documents/folders/${folder.id}`);
                                                                        }
                                                                    }}
                                                                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                                                                >
                                                                    <Trash2 className="h-4 w-4" />
                                                                    Move to Trash
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}

                                    {pagedDocuments.map((doc) => {
                                        const createdTs = formatDocusignTimestamp(doc.created_at);
                                        const updatedTs = formatDocusignTimestamp(doc.updated_at);
                                        const menuKey = `doc:${doc.id}`;
                                        const officeFile = isOfficeDoc(doc.extension);

                                        return (
                                            <tr
                                                key={doc.id}
                                                className="group transition-colors hover:bg-[#F7F6F9] dark:hover:bg-slate-900/60"
                                            >
                                                {!isTrash && (
                                                    <td className="py-3.5 pr-2 pl-2">
                                                        <input
                                                            type="checkbox"
                                                            aria-label={`Select ${doc.name}`}
                                                            checked={selectedIds.includes(doc.id)}
                                                            onChange={() => toggleSelect(doc.id)}
                                                            className="h-[18px] w-[18px] rounded-[2px] border border-field accent-[#26065D] cursor-pointer"
                                                        />
                                                    </td>
                                                )}
                                                {!isTrash && (
                                                    <td className="py-3.5 px-1">
                                                        <button
                                                            type="button"
                                                            aria-label={doc.is_starred ? 'Unstar document' : 'Star document'}
                                                            onClick={() =>
                                                                router.put(`/app/documents/items/${doc.id}`, {
                                                                    is_starred: !doc.is_starred,
                                                                })
                                                            }
                                                            className="flex h-7 w-7 items-center justify-center rounded-[4px] hover:bg-[#ECEBF0] cursor-pointer"
                                                        >
                                                            <Star
                                                                className={cn(
                                                                    'h-[18px] w-[18px]',
                                                                    doc.is_starred
                                                                        ? 'fill-[#26065D] text-[#26065D] dark:fill-blue-300 dark:text-blue-300'
                                                                        : 'text-slate-900 hover:text-[#26065D] dark:text-slate-300'
                                                                )}
                                                                strokeWidth={1.75}
                                                            />
                                                        </button>
                                                    </td>
                                                )}
                                                <td className="py-3.5 px-3">
                                                    <div className="min-w-0">
                                                        <a
                                                            href={`/app/documents/items/${doc.id}/view`}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="text-[14px] font-semibold text-slate-900 hover:text-[#26065D] hover:underline dark:text-white"
                                                        >
                                                            {doc.name}
                                                        </a>
                                                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-nav dark:text-slate-400">
                                                            <span className="font-medium uppercase">
                                                                {doc.extension}
                                                            </span>
                                                            <span>·</span>
                                                            <span>v{doc.current_version}</span>
                                                            {doc.tags?.map((t) => (
                                                                <Badge key={t.id} variant="blue">
                                                                    #{t.name}
                                                                </Badge>
                                                            ))}
                                                            {doc.source === 'client_portal' && (
                                                                <Link
                                                                    href={
                                                                        doc.source_reference_id
                                                                            ? `/app/client-portal/requests/${doc.source_reference_id}`
                                                                            : '/app/client-portal'
                                                                    }
                                                                >
                                                                    <Badge variant="purple">
                                                                        Client Portal
                                                                        <ExternalLink className="h-2.5 w-2.5" />
                                                                    </Badge>
                                                                </Link>
                                                            )}
                                                            {linkViewCount(doc).links > 0 && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setShareDoc(doc)}
                                                                    title="Times this file's share links were opened"
                                                                    className="inline-flex items-center gap-1 rounded-[4px] bg-[#ECEBF0] px-1.5 py-0.5 font-medium text-[#353342] hover:bg-[#E3E1E8] cursor-pointer dark:bg-slate-800 dark:text-slate-300"
                                                                >
                                                                    <Eye className="h-3 w-3" />
                                                                    {plural(linkViewCount(doc).views, 'view')}
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="hidden whitespace-nowrap py-3.5 px-3 text-xs text-slate-900 md:table-cell dark:text-slate-200">
                                                    {doc.owner?.name || '—'}
                                                </td>
                                                <td className="hidden whitespace-nowrap py-3.5 px-3 text-xs text-slate-900 sm:table-cell dark:text-slate-300">
                                                    {formatBytes(doc.size_bytes)}
                                                </td>
                                                <td className="hidden whitespace-nowrap py-3.5 px-3 lg:table-cell">
                                                    {createdTs ? (
                                                        <div className="leading-tight">
                                                            <div className="text-xs text-slate-900 dark:text-slate-200">
                                                                {createdTs.date}
                                                            </div>
                                                            <div className="text-[12px] text-[#353342] dark:text-slate-400">
                                                                {createdTs.time}
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <span className="text-[13px] text-nav">—</span>
                                                    )}
                                                </td>
                                                <td className="whitespace-nowrap py-3.5 px-3">
                                                    {updatedTs ? (
                                                        <div className="leading-tight">
                                                            <div className="text-xs text-slate-900 dark:text-slate-200">
                                                                {updatedTs.date}
                                                            </div>
                                                            <div className="text-[12px] text-[#353342] dark:text-slate-400">
                                                                {updatedTs.time}
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <span className="text-[13px] text-nav">—</span>
                                                    )}
                                                </td>
                                                <td className="hidden whitespace-nowrap py-3.5 px-3 text-xs text-slate-900 xl:table-cell dark:text-slate-300">
                                                    {doc.folder?.name || ''}
                                                </td>
                                                {isSharedByMe && (
                                                    <td className="whitespace-nowrap py-3.5 px-3 text-xs">
                                                        <ShareViewsCell shares={doc.shares} onOpen={() => setShareDoc(doc)} />
                                                    </td>
                                                )}
                                                <td className="whitespace-nowrap py-3.5 pr-2 pl-3 text-right">
                                                    {isTrash ? (
                                                        <div className="flex justify-end gap-2">
                                                            <Button
                                                                variant="outline"
                                                                size="xs"
                                                                onClick={() =>
                                                                    router.post(`/app/documents/items/${doc.id}/restore`)
                                                                }
                                                            >
                                                                <RotateCcw className="h-3.5 w-3.5" /> Restore
                                                            </Button>
                                                            <Button
                                                                variant="danger"
                                                                size="xs"
                                                                onClick={() => {
                                                                    if (confirm('Permanently delete this file?')) {
                                                                        router.delete(
                                                                            `/app/documents/items/${doc.id}/force`
                                                                        );
                                                                    }
                                                                }}
                                                            >
                                                                Delete Forever
                                                            </Button>
                                                        </div>
                                                    ) : (
                                                        <div className="relative inline-flex items-center justify-end gap-3">
                                                            <a
                                                                href={`/app/documents/items/${doc.id}/view`}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="inline-flex h-8 min-w-[74px] items-center justify-center rounded-[4px] bg-[#26065D] px-4 text-xs font-medium text-white transition-colors hover:bg-[#1B0442]"
                                                            >
                                                                Open
                                                            </a>
                                                            <button
                                                                type="button"
                                                                aria-label="Document actions"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    setOpenActionMenuId((prev) =>
                                                                        prev === menuKey ? null : menuKey
                                                                    );
                                                                }}
                                                                className="flex h-8 w-8 items-center justify-center rounded-[4px] text-slate-900 hover:bg-[#ECEBF0] dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                                                            >
                                                                <MoreVertical className="h-[18px] w-[18px]" />
                                                            </button>

                                                            {openActionMenuId === menuKey && (
                                                                <div
                                                                    onClick={(e) => e.stopPropagation()}
                                                                    className="absolute top-full right-0 z-30 mt-1 w-56 rounded-[4px] border border-[#E6E5EA] bg-white py-1.5 text-left shadow-lg dark:border-slate-700 dark:bg-slate-900"
                                                                >
                                                                    <a
                                                                        href={`/app/documents/items/${doc.id}/view`}
                                                                        target="_blank"
                                                                        rel="noopener noreferrer"
                                                                        onClick={() => setOpenActionMenuId(null)}
                                                                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs text-slate-900 hover:bg-[#F7F6F9] dark:text-slate-100 dark:hover:bg-slate-800"
                                                                    >
                                                                        <Eye className="h-4 w-4 text-[#353342]" />
                                                                        Open Full View
                                                                    </a>
                                                                    {officeFile && (
                                                                        <a
                                                                            href={`/app/documents/items/${doc.id}/office?mode=edit`}
                                                                            target="_blank"
                                                                            rel="noopener noreferrer"
                                                                            onClick={() => setOpenActionMenuId(null)}
                                                                            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs text-slate-900 hover:bg-[#F7F6F9] dark:text-slate-100 dark:hover:bg-slate-800"
                                                                        >
                                                                            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                                                                            Edit in Collabora Online
                                                                        </a>
                                                                    )}
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            setOpenActionMenuId(null);
                                                                            setPreviewTab('versions');
                                                                            setActiveDoc(doc);
                                                                        }}
                                                                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs text-slate-900 hover:bg-[#F7F6F9] dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                                                    >
                                                                        <History className="h-4 w-4 text-[#353342]" />
                                                                        Versions &amp; Details
                                                                    </button>
                                                                    <a
                                                                        href={`/app/documents/items/${doc.id}/download`}
                                                                        onClick={() => setOpenActionMenuId(null)}
                                                                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs text-slate-900 hover:bg-[#F7F6F9] dark:text-slate-100 dark:hover:bg-slate-800"
                                                                    >
                                                                        <Download className="h-4 w-4 text-[#353342]" />
                                                                        Download
                                                                    </a>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            setOpenActionMenuId(null);
                                                                            setShareDoc(doc);
                                                                        }}
                                                                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs text-slate-900 hover:bg-[#F7F6F9] dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                                                    >
                                                                        <Share2 className="h-4 w-4 text-[#353342]" />
                                                                        Share
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            setOpenActionMenuId(null);
                                                                            setRenameDoc(doc);
                                                                            setRenameName(doc.name);
                                                                            setRenameDesc(doc.description || '');
                                                                            setMoveFolderId(doc.folder_id || '');
                                                                        }}
                                                                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs text-slate-900 hover:bg-[#F7F6F9] dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                                                    >
                                                                        <Edit3 className="h-4 w-4 text-[#353342]" />
                                                                        Rename / Move
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            setOpenActionMenuId(null);
                                                                            router.post(`/app/documents/items/${doc.id}/duplicate`);
                                                                        }}
                                                                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs text-slate-900 hover:bg-[#F7F6F9] dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                                                    >
                                                                        <Copy className="h-4 w-4 text-[#353342]" />
                                                                        Duplicate
                                                                    </button>
                                                                    <div className="my-1 border-t border-[#E6E5EA] dark:border-slate-700" />
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            setOpenActionMenuId(null);
                                                                            router.delete(`/app/documents/items/${doc.id}`);
                                                                        }}
                                                                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                                                                    >
                                                                        <Trash2 className="h-4 w-4" />
                                                                        Move to Trash
                                                                    </button>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {/* Docusign Bottom Pagination Bar */}
                        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[#E6E5EA] pt-4 dark:border-slate-800">
                            <div>
                                <select
                                    value={perPage}
                                    onChange={(e) => setPerPage(Number(e.target.value))}
                                    aria-label="Items per page"
                                    className="h-9 rounded-[4px] border border-field bg-white px-3 text-xs font-normal text-slate-900 focus:border-[#26065D] focus:ring-1 focus:ring-[#26065D] focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                                >
                                    <option value={10}>10 / Page</option>
                                    <option value={25}>25 / Page</option>
                                    <option value={50}>50 / Page</option>
                                    <option value={100}>100 / Page</option>
                                </select>
                            </div>

                            <div className="flex items-center gap-3 text-[12.5px] font-bold text-slate-900 dark:text-slate-200">
                                <span>Page {safePage}</span>
                                <div className="flex items-center gap-1">
                                    <button
                                        type="button"
                                        aria-label="Previous page"
                                        disabled={safePage <= 1}
                                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                                        className="flex h-7 w-7 items-center justify-center rounded-[4px] text-[#353342] hover:bg-[#ECEBF0] disabled:pointer-events-none disabled:opacity-35 dark:text-slate-300 cursor-pointer"
                                    >
                                        <ChevronLeft className="h-4 w-4" />
                                    </button>
                                    <button
                                        type="button"
                                        aria-label="Next page"
                                        disabled={safePage >= totalPages}
                                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                                        className="flex h-7 w-7 items-center justify-center rounded-[4px] text-[#353342] hover:bg-[#ECEBF0] disabled:pointer-events-none disabled:opacity-35 dark:text-slate-300 cursor-pointer"
                                    >
                                        <ChevronRight className="h-4 w-4" />
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Create Folder Modal */}
            <Modal open={folderModal} onClose={() => setFolderModal(false)} title="Create New Folder">
                <form onSubmit={createFolder} className="space-y-4">
                    <div>
                        <Label htmlFor="new-folder">Folder Name</Label>
                        <Input
                            id="new-folder"
                            value={folderName}
                            onChange={(e) => setFolderName(e.target.value)}
                            placeholder="e.g., Contracts"
                            required
                            autoFocus
                            className="mt-1"
                        />
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setFolderModal(false)}>
                            Cancel
                        </Button>
                        <Button type="submit">Create</Button>
                    </div>
                </form>
            </Modal>

            {/* Preview & Version History Modal */}
            <Modal
                open={!!activeDoc}
                onClose={() => setActiveDoc(null)}
                title={activeDoc?.name || ''}
                description={
                    activeDoc
                        ? `${formatBytes(activeDoc.size_bytes)} · Version ${activeDoc.current_version} · ${activeDoc.mime_type}`
                        : ''
                }
                maxWidth="max-w-3xl"
            >
                {activeDoc && (
                    <div className="space-y-4">
                        <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
                            <div className="flex gap-2">
                                {(['preview', 'versions', 'details', 'activity'] as const).map((tab) => (
                                    <button
                                        key={tab}
                                        type="button"
                                        onClick={() => setPreviewTab(tab)}
                                        className={cn(
                                            'rounded-lg px-3 py-1.5 text-xs font-medium capitalize cursor-pointer',
                                            previewTab === tab
                                                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                                                : 'text-slate-500 hover:bg-slate-100'
                                        )}
                                    >
                                        {tab}
                                    </button>
                                ))}
                            </div>
                            <a href={`/app/documents/items/${activeDoc.id}/download`}>
                                <Button size="sm" variant="outline">
                                    <Download className="h-3.5 w-3.5" /> Download
                                </Button>
                            </a>
                        </div>

                        {previewTab === 'preview' && (
                            <div className="flex min-h-[360px] items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
                                {activeDoc.mime_type.startsWith('image/') ? (
                                    <img
                                        src={`/app/documents/items/${activeDoc.id}/preview`}
                                        alt={activeDoc.name}
                                        className="max-h-[420px] object-contain"
                                    />
                                ) : activeDoc.mime_type === 'application/pdf' ||
                                  activeDoc.mime_type.startsWith('text/') ? (
                                    <iframe
                                        src={`/app/documents/items/${activeDoc.id}/preview`}
                                        title={activeDoc.name}
                                        className="h-[420px] w-full bg-white"
                                    />
                                ) : isOfficeDoc(activeDoc.extension) ? (
                                    <div className="flex flex-col items-center gap-3 p-8 text-center">
                                        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
                                            <FileSpreadsheet className="h-6 w-6" />
                                        </div>
                                        <div className="space-y-1">
                                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                                Open in Collabora Online
                                            </p>
                                            <p className="max-w-sm text-xs text-slate-500">
                                                View or edit <span className="font-medium">.{activeDoc.extension.toUpperCase()}</span> directly in your browser using Collabora Online (CODE).
                                            </p>
                                        </div>
                                        <div className="flex flex-wrap items-center justify-center gap-2">
                                            <a
                                                href={`/app/documents/items/${activeDoc.id}/office`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                <Button size="sm" variant="outline">
                                                    <Eye className="h-3.5 w-3.5" /> View Online
                                                </Button>
                                            </a>
                                            <a
                                                href={`/app/documents/items/${activeDoc.id}/office?mode=edit`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                <Button size="sm" variant="primary">
                                                    <Edit3 className="h-3.5 w-3.5" /> Edit in Collabora
                                                </Button>
                                            </a>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="p-8 text-center text-xs text-slate-500">
                                        Inline preview is available for PDF, Image, Text, and Office files. Use Download to
                                        open .{activeDoc.extension} locally.
                                    </div>
                                )}
                            </div>
                        )}

                        {previewTab === 'versions' && (
                            <div className="space-y-4">
                                <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-950">
                                    <Input
                                        value={versionNotes}
                                        onChange={(e) => setVersionNotes(e.target.value)}
                                        placeholder="Optional version notes..."
                                        className="flex-1"
                                    />
                                    <input
                                        ref={versionInputRef}
                                        type="file"
                                        className="hidden"
                                        onChange={uploadNewVersion}
                                    />
                                    <Button size="sm" onClick={() => versionInputRef.current?.click()}>
                                        <Upload className="h-3.5 w-3.5" /> Upload New Version
                                    </Button>
                                </div>

                                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                                    {activeDoc.versions.map((ver) => (
                                        <div
                                            key={ver.id}
                                            className="flex items-center justify-between px-4 py-3 text-xs"
                                        >
                                            <div>
                                                <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
                                                    <History className="h-3.5 w-3.5 text-slate-400" />
                                                    Version {ver.version_number}
                                                    {ver.version_number === activeDoc.current_version && (
                                                        <Badge variant="blue">Current</Badge>
                                                    )}
                                                </div>
                                                <p className="mt-0.5 text-2xs text-slate-500">
                                                    {formatBytes(ver.size_bytes)} · {ver.uploader?.name || 'External'} ·{' '}
                                                    {formatDateTime(ver.created_at)}
                                                    {ver.notes ? ` — ${ver.notes}` : ''}
                                                </p>
                                            </div>
                                            {ver.version_number !== activeDoc.current_version && (
                                                <Button
                                                    variant="outline"
                                                    size="xs"
                                                    onClick={() =>
                                                        router.post(
                                                            `/app/documents/items/${activeDoc.id}/versions/${ver.id}/restore`,
                                                            {},
                                                            { onSuccess: () => setActiveDoc(null) }
                                                        )
                                                    }
                                                >
                                                    Restore
                                                </Button>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {previewTab === 'details' && (
                            <div className="space-y-5">
                                <dl className="grid grid-cols-2 gap-3 text-xs">
                                    <div>
                                        <dt className="text-slate-500">Original Filename</dt>
                                        <dd className="font-medium text-slate-900 dark:text-white">
                                            {activeDoc.original_filename}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-slate-500">Owner</dt>
                                        <dd className="font-medium text-slate-900 dark:text-white">
                                            {activeDoc.owner?.name || 'Client Portal'}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-slate-500">Source</dt>
                                        <dd className="font-medium capitalize text-slate-900 dark:text-white">
                                            {activeDoc.source.replace('_', ' ')}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-slate-500">Uploaded</dt>
                                        <dd className="font-medium text-slate-900 dark:text-white">
                                            {formatDateTime(activeDoc.created_at)}
                                        </dd>
                                    </div>
                                </dl>

                                <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                                    <Label className="mb-2 flex items-center gap-1.5">
                                        <TagIcon className="h-3.5 w-3.5" /> Tags
                                    </Label>
                                    <div className="mb-3 flex flex-wrap gap-1.5">
                                        {activeDoc.tags?.length ? (
                                            activeDoc.tags.map((t) => (
                                                <span
                                                    key={t.id}
                                                    className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                                                >
                                                    #{t.name}
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            router.delete(
                                                                `/app/documents/items/${activeDoc.id}/tags/${t.id}`,
                                                                { onSuccess: () => setActiveDoc(null) }
                                                            )
                                                        }
                                                        className="hover:text-red-600 cursor-pointer"
                                                    >
                                                        <X className="h-3 w-3" />
                                                    </button>
                                                </span>
                                            ))
                                        ) : (
                                            <span className="text-xs text-slate-400">No tags assigned.</span>
                                        )}
                                    </div>
                                    <form
                                        onSubmit={(e) => {
                                            e.preventDefault();
                                            if (!newTagName.trim()) return;
                                            router.post(
                                                `/app/documents/items/${activeDoc.id}/tags`,
                                                { name: newTagName.trim() },
                                                {
                                                    onSuccess: () => {
                                                        setNewTagName('');
                                                        setActiveDoc(null);
                                                    },
                                                }
                                            );
                                        }}
                                        className="flex gap-2"
                                    >
                                        <Input
                                            value={newTagName}
                                            onChange={(e) => setNewTagName(e.target.value)}
                                            placeholder="Add tag (e.g., Tax, Urgent, 2026)..."
                                            className="flex-1"
                                        />
                                        <Button type="submit" size="sm" variant="outline">
                                            Add Tag
                                        </Button>
                                    </form>
                                </div>
                            </div>
                        )}

                        {previewTab === 'activity' && (
                            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                                {!activeDoc.access_logs?.length ? (
                                    <p className="p-5 text-xs text-slate-500">No access logs recorded yet.</p>
                                ) : (
                                    activeDoc.access_logs.map((log) => (
                                        <div
                                            key={log.id}
                                            className="flex items-center justify-between px-4 py-2.5 text-xs"
                                        >
                                            <div>
                                                <Badge variant="default">{log.action}</Badge>
                                                <span className="ml-2 text-slate-600 dark:text-slate-400">
                                                    {log.user?.name || 'External Share'}
                                                </span>
                                                {log.ip_address && (
                                                    <span className="ml-2 font-mono text-2xs text-slate-400">
                                                        {log.ip_address}
                                                    </span>
                                                )}
                                            </div>
                                            <span className="text-slate-400">{formatDateTime(log.created_at)}</span>
                                        </div>
                                    ))
                                )}
                            </div>
                        )}
                    </div>
                )}
            </Modal>

            {/* Rename / Move Modal */}
            <Modal open={!!renameDoc} onClose={() => setRenameDoc(null)} title="Rename or Move Document">
                <form onSubmit={submitRenameMove} className="space-y-4">
                    <div>
                        <Label htmlFor="rename-input">File Name</Label>
                        <Input
                            id="rename-input"
                            value={renameName}
                            onChange={(e) => setRenameName(e.target.value)}
                            required
                            className="mt-1"
                        />
                    </div>
                    <div>
                        <Label htmlFor="rename-desc">Description (Optional)</Label>
                        <Input
                            id="rename-desc"
                            value={renameDesc}
                            onChange={(e) => setRenameDesc(e.target.value)}
                            placeholder="Brief notes about this document..."
                            className="mt-1"
                        />
                    </div>
                    <div>
                        <Label htmlFor="move-folder">Folder</Label>
                        <Select
                            id="move-folder"
                            value={moveFolderId}
                            onChange={(e) => setMoveFolderId(e.target.value)}
                            className="mt-1"
                        >
                            <option value="">Root (My Files)</option>
                            {allFolders.map((f) => (
                                <option key={f.id} value={f.id}>
                                    {f.name}
                                </option>
                            ))}
                        </Select>
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setRenameDoc(null)}>
                            Cancel
                        </Button>
                        <Button type="submit">Save Changes</Button>
                    </div>
                </form>
            </Modal>

            {/* Share Modal */}
            <Modal
                open={!!shareDoc}
                onClose={() => {
                    setShareErrors({});
                    setShareDoc(null);
                }}
                title={`Share "${shareDoc?.name || ''}"`}
                description="Share internally with team members or generate a secure external link."
            >
                {shareDoc && (
                    <div className="space-y-4">
                        <div className="flex gap-2">
                            <Button
                                type="button"
                                size="sm"
                                variant={shareType === 'external' ? 'primary' : 'outline'}
                                onClick={() => setShareType('external')}
                            >
                                Secure External Link
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                variant={shareType === 'internal' ? 'primary' : 'outline'}
                                onClick={() => setShareType('internal')}
                            >
                                Team Member
                            </Button>
                        </div>

                        <form onSubmit={submitShare} className="space-y-3">
                            {shareType === 'internal' ? (
                                <div>
                                    <Label htmlFor="share-user">Select Team Member</Label>
                                    <Select
                                        id="share-user"
                                        value={shareUserId}
                                        onChange={(e) => setShareUserId(e.target.value)}
                                        required
                                        className="mt-1"
                                    >
                                        <option value="">Choose a colleague...</option>
                                        {orgMembers.map((m) => (
                                            <option key={m.id} value={m.id}>
                                                {m.name} ({m.email})
                                            </option>
                                        ))}
                                    </Select>
                                </div>
                            ) : (
                                <div>
                                    <Label htmlFor="share-password">Optional Password Protection</Label>
                                    <Input
                                        id="share-password"
                                        type="password"
                                        value={sharePassword}
                                        onChange={(e) => setSharePassword(e.target.value)}
                                        placeholder="Leave blank for link-only access"
                                        minLength={4}
                                        maxLength={64}
                                        autoComplete="new-password"
                                        aria-describedby="share-password-hint"
                                        aria-invalid={!!shareErrors.password}
                                        className="mt-1"
                                    />
                                    {shareErrors.password ? (
                                        <p id="share-password-hint" className="mt-1 text-xs text-red-600">
                                            {shareErrors.password}
                                        </p>
                                    ) : (
                                        <p id="share-password-hint" className="mt-1 text-xs text-slate-500">
                                            At least 4 characters.
                                        </p>
                                    )}
                                </div>
                            )}

                            <div>
                                <Label htmlFor="share-exp">Expiration Date (Optional)</Label>
                                <Input
                                    id="share-exp"
                                    type="date"
                                    value={shareExpires}
                                    onChange={(e) => setShareExpires(e.target.value)}
                                    className="mt-1"
                                />
                                {shareErrors.expires_at && (
                                    <p className="mt-1 text-xs text-red-600">{shareErrors.expires_at}</p>
                                )}
                            </div>

                            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                                <input
                                    type="checkbox"
                                    checked={shareDownload}
                                    onChange={(e) => setShareDownload(e.target.checked)}
                                    className="rounded border-slate-300"
                                />
                                Allow file download
                            </label>

                            {shareErrors.shared_with_user_id && (
                                <p className="text-xs text-red-600">{shareErrors.shared_with_user_id}</p>
                            )}
                            <Button type="submit" className="w-full">
                                {shareType === 'external' ? 'Generate Secure Share Link' : 'Share with Member'}
                            </Button>
                        </form>

                        {shareDoc.shares.length > 0 && (
                            <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                                <div className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                                    Active Shares ({shareDoc.shares.length})
                                </div>
                                <div className="space-y-1.5">
                                    {shareDoc.shares.map((s) => (
                                        <div
                                            key={s.id}
                                            className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800"
                                        >
                                            <span className="min-w-0">
                                                <span className="block">
                                                    {s.recipient ? s.recipient.name : 'External Link'}
                                                    {s.expires_at ? ` · Expires ${formatDate(s.expires_at)}` : ''}
                                                </span>
                                                {!s.recipient && (
                                                    <span className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                                                        <Eye className="h-3 w-3" />
                                                        {plural(s.view_count ?? 0, 'view')} · {plural(s.download_count ?? 0, 'download')}
                                                        {s.last_viewed_at
                                                            ? ` · last opened ${formatDateTime(s.last_viewed_at)}`
                                                            : ' · not opened yet'}
                                                    </span>
                                                )}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => router.delete(`/app/documents/shares/${s.id}`)}
                                                className="text-red-600 hover:underline cursor-pointer"
                                            >
                                                Revoke
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </Modal>
        </DocumentsLayout>
    );
}
