import React, { useMemo, useRef, useState } from 'react';
import { Head, Link, router } from '@inertiajs/react';
import {
    ArrowRight,
    ChevronDown,
    Download,
    ExternalLink,
    FileSpreadsheet,
    FileText,
    Filter,
    Folder,
    FolderKanban,
    FolderPlus,
    HardDrive,
    Image as ImageIcon,
    Link2,
    Lock,
    MoreHorizontal,
    Plus,
    Share2,
    Star,
    Trash2,
    Upload,
} from 'lucide-react';
import { DocumentsLayout } from '@/layouts/DocumentsLayout';
import { Button, Input, Label, Modal } from '@/components/ui/primitives';
import { cn, formatBytes, formatDate } from '@/lib/utils';

interface DocItem {
    id: string;
    name: string;
    extension: string;
    size_bytes: number;
    source: string;
    is_starred?: boolean;
    shares_count?: number;
    created_at: string;
    last_accessed_at: string | null;
    owner?: { name: string } | null;
    folder?: { name: string } | null;
}

interface FolderItem {
    id: string;
    name: string;
    documents_count: number;
    source: string;
}

type FileFilter = 'all' | 'pdf' | 'image' | 'private' | 'shared';

function FileTypeBadge({ extension }: { extension: string }) {
    const ext = (extension || '').toLowerCase();

    if (ext === 'pdf') {
        return (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 ring-1 ring-blue-500/15 dark:bg-blue-950/50 dark:text-blue-400">
                <FileText className="h-4 w-4" />
            </div>
        );
    }

    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) {
        return (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 ring-1 ring-blue-500/15 dark:bg-blue-950/50 dark:text-blue-400">
                <ImageIcon className="h-4 w-4" />
            </div>
        );
    }

    if (['xls', 'xlsx', 'csv'].includes(ext)) {
        return (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-emerald-500/15 dark:bg-emerald-950/50 dark:text-emerald-400">
                <FileSpreadsheet className="h-4 w-4" />
            </div>
        );
    }

    return (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 ring-1 ring-blue-500/15 dark:bg-blue-950/50 dark:text-blue-400">
            <FileText className="h-4 w-4" />
        </div>
    );
}

function FolderGlyph() {
    return (
        <div className="relative flex h-10 w-10 shrink-0 items-center justify-center">
            <svg
                viewBox="0 0 36 30"
                className="h-9 w-9 drop-shadow-[0_1px_1px_rgba(0,0,0,0.08)]"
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
        </div>
    );
}

export default function DocumentsOverview({
    stats,
    recentlyUploaded,
    recentlyAccessed,
    folders,
}: {
    stats: {
        total_documents: number;
        total_folders: number;
        shared_documents: number;
        storage: { storage_used_bytes: number; storage_limit_bytes: number; storage_percent: number };
    };
    recentlyUploaded: DocItem[];
    recentlyAccessed: DocItem[];
    folders: FolderItem[];
}) {
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [folderModalOpen, setFolderModalOpen] = useState(false);
    const [folderName, setFolderName] = useState('');
    const [newMenuOpen, setNewMenuOpen] = useState(false);
    const [activeTab, setActiveTab] = useState<'uploaded' | 'accessed'>('uploaded');
    const [filterMenuOpen, setFilterMenuOpen] = useState(false);
    const [fileFilter, setFileFilter] = useState<FileFilter>('all');
    const [openFolderMenuId, setOpenFolderMenuId] = useState<string | null>(null);
    const [openDocMenuId, setOpenDocMenuId] = useState<string | null>(null);

    const handleQuickUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (!e.target.files?.length) return;
        const formData = new FormData();
        Array.from(e.target.files).forEach((f) => formData.append('files[]', f));
        router.post('/app/documents/upload', formData);
        e.target.value = '';
    };

    const createFolder = (e: React.FormEvent) => {
        e.preventDefault();
        router.post(
            '/app/documents/folders',
            { name: folderName },
            {
                onSuccess: () => {
                    setFolderName('');
                    setFolderModalOpen(false);
                },
            }
        );
    };

    const activeDocs = useMemo(() => {
        const list = activeTab === 'uploaded' ? recentlyUploaded : recentlyAccessed;
        return list.filter((doc) => {
            const ext = (doc.extension || '').toLowerCase();
            const isShared = doc.source === 'client_portal' || (doc.shares_count ?? 0) > 0;
            if (fileFilter === 'pdf') return ext === 'pdf';
            if (fileFilter === 'image') return ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext);
            if (fileFilter === 'private') return !isShared;
            if (fileFilter === 'shared') return isShared;
            return true;
        });
    }, [activeTab, recentlyUploaded, recentlyAccessed, fileFilter]);

    const filterLabels: Record<FileFilter, string> = {
        all: 'Filter',
        pdf: 'PDFs',
        image: 'Images',
        private: 'Private',
        shared: 'Shared',
    };

    return (
        <DocumentsLayout>
            <Head title="Documents Overview" />

            <div className="page-body space-y-5 lg:px-10 lg:py-8">
                {/* Hidden file input */}
                <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={handleQuickUpload}
                />

                {/* Page Header */}
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <h1 className="document-title">
                        Overview
                    </h1>

                    <div className="flex items-center gap-2.5">
                        {/* + New Dropdown */}
                        <div className="relative">
                            <Button
                                variant="outline"
                                className="h-10 border-field px-3 text-base text-slate-900 dark:text-white"
                                onClick={() => setNewMenuOpen((o) => !o)}
                                
                            >
                                <Plus className="h-3.5 w-3.5" />
                                New
                                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                            </Button>

                            {newMenuOpen && (
                                <>
                                    <div
                                        className="fixed inset-0 z-20"
                                        onClick={() => setNewMenuOpen(false)}
                                    />
                                    <div className="absolute right-0 z-30 mt-1.5 w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setNewMenuOpen(false);
                                                setFolderModalOpen(true);
                                            }}
                                            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                                        >
                                            <FolderPlus className="h-4 w-4 text-amber-500" />
                                            New folder
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setNewMenuOpen(false);
                                                fileInputRef.current?.click();
                                            }}
                                            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                                        >
                                            <Upload className="h-4 w-4 text-blue-600" />
                                            Upload files
                                        </button>
                                        <Link
                                            href="/app/client-portal/requests"
                                            onClick={() => setNewMenuOpen(false)}
                                            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                                        >
                                            <FolderKanban className="h-4 w-4 text-blue-600" />
                                            Client collection
                                        </Link>
                                    </div>
                                </>
                            )}
                        </div>

                        {/* Upload files primary CTA */}
                        <Button
                            className="h-10 text-base font-semibold"
                            onClick={() => fileInputRef.current?.click()}
                        >
                            <Upload className="h-3.5 w-3.5" />
                            Upload files
                        </Button>
                    </div>
                </div>

                {/* Unified Horizontal KPI Stat Bar */}
                <div className="rounded-xs border border-card-line bg-white shadow-card dark:border-slate-800 dark:bg-slate-900">
                    <div className="grid grid-cols-2 divide-y divide-slate-200 sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-slate-800">
                        <div className="flex items-center min-w-0 gap-3 px-3 py-5 xl:px-6">
                            <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl 2xl:flex bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                                <FileText className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                    Documents
                                </div>
                                <div className="mt-0.5 text-2xl font-semibold text-slate-900 dark:text-blue-400">
                                    {stats.total_documents}
                                </div>
                            </div>
                        </div>

                        <div className="flex items-center min-w-0 gap-3 px-3 py-5 xl:px-6">
                            <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl 2xl:flex bg-amber-50 text-amber-500 dark:bg-amber-950/60 dark:text-amber-400">
                                <Folder className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                    Folders
                                </div>
                                <div className="mt-0.5 text-2xl font-semibold text-slate-900 dark:text-blue-400">
                                    {stats.total_folders}
                                </div>
                            </div>
                        </div>

                        <div className="flex items-center min-w-0 gap-3 px-3 py-5 xl:px-6">
                            <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl 2xl:flex bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                                <Share2 className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                    Shared
                                </div>
                                <div className="mt-0.5 text-2xl font-semibold text-slate-900 dark:text-blue-400">
                                    {stats.shared_documents}
                                </div>
                            </div>
                        </div>

                        <div className="flex items-center min-w-0 gap-3 px-3 py-5 xl:px-6">
                            <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl 2xl:flex bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                                <HardDrive className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                    Storage used
                                </div>
                                <div className="mt-0.5 text-2xl font-semibold text-slate-900 dark:text-blue-400">
                                    {formatBytes(stats.storage.storage_used_bytes)}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Folders Section */}
                {folders.length > 0 && (
                    <section>
                        <div className="mb-3.5 flex items-center justify-between">
                            <h2 className="text-[24px] leading-8 font-bold text-slate-900 dark:text-white">
                                Folders
                            </h2>
                            <Link
                                href="/app/documents/folders"
                                className="document-link inline-flex items-center gap-1 text-base"
                            >
                                View all
                                <ArrowRight className="h-3.5 w-3.5" />
                            </Link>
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            {folders.slice(0, 4).map((folder) => {
                                const menuOpen = openFolderMenuId === folder.id;

                                return (
                                    <div
                                        key={folder.id}
                                        className="group relative flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-xs transition-all hover:border-slate-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
                                    >
                                        <Link
                                            href={`/app/documents/files?folder=${folder.id}`}
                                            className="flex min-w-0 flex-1 items-center gap-3.5"
                                        >
                                            <FolderGlyph />
                                            <div className="min-w-0">
                                                <div className="document-link truncate text-base">
                                                    {folder.name}
                                                </div>
                                                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                                    {folder.documents_count}{' '}
                                                    {folder.documents_count === 1 ? 'file' : 'files'}
                                                </div>
                                            </div>
                                        </Link>

                                        <div className="relative ml-2">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setOpenFolderMenuId(menuOpen ? null : folder.id)
                                                }
                                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                                                aria-label="Folder options"
                                            >
                                                <MoreHorizontal className="h-4 w-4" />
                                            </button>

                                            {menuOpen && (
                                                <>
                                                    <div
                                                        className="fixed inset-0 z-20"
                                                        onClick={() => setOpenFolderMenuId(null)}
                                                    />
                                                    <div className="absolute right-0 z-30 mt-1 w-40 rounded-xl border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                                                        <Link
                                                            href={`/app/documents/files?folder=${folder.id}`}
                                                            onClick={() => setOpenFolderMenuId(null)}
                                                            className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                                                        >
                                                            <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                                                            Open folder
                                                        </Link>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setOpenFolderMenuId(null);
                                                                if (confirm(`Move folder "${folder.name}" to trash?`)) {
                                                                    router.delete(`/app/documents/folders/${folder.id}`);
                                                                }
                                                            }}
                                                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5" />
                                                            Move to trash
                                                        </button>
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                )}

                {/* Tabbed Recent Files Table */}
                <section className="rounded-xs border border-card-line bg-white shadow-card dark:border-slate-800 dark:bg-slate-900">
                    {/* Table Header Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-card-rule px-5 pt-2 dark:border-slate-800">
                        <div className="flex items-center gap-6">
                            <button
                                type="button"
                                onClick={() => setActiveTab('uploaded')}
                                className={cn(
                                    'relative pb-3.5 pt-2 text-base font-semibold transition-colors cursor-pointer',
                                    activeTab === 'uploaded'
                                        ? 'text-slate-900 after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:bg-blue-600 dark:text-white'
                                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                                )}
                            >
                                Recently uploaded
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveTab('accessed')}
                                className={cn(
                                    'relative pb-3.5 pt-2 text-base font-semibold transition-colors cursor-pointer',
                                    activeTab === 'accessed'
                                        ? 'text-slate-900 after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:bg-blue-600 dark:text-white'
                                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                                )}
                            >
                                Recently accessed
                            </button>
                        </div>

                        <div className="flex items-center gap-3 pb-2.5">
                            {/* Filter Dropdown */}
                            <div className="relative">
                                <button
                                    type="button"
                                    onClick={() => setFilterMenuOpen((o) => !o)}
                                    className={cn(
                                        'inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer',
                                        fileFilter !== 'all'
                                            ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                                            : 'border-field bg-white text-slate-900 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                                    )}
                                >
                                    <Filter className="h-3.5 w-3.5" />
                                    {filterLabels[fileFilter]}
                                </button>

                                {filterMenuOpen && (
                                    <>
                                        <div
                                            className="fixed inset-0 z-20"
                                            onClick={() => setFilterMenuOpen(false)}
                                        />
                                        <div className="absolute right-0 z-30 mt-1.5 w-40 rounded-xl border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                                            {(
                                                [
                                                    ['all', 'All files'],
                                                    ['pdf', 'PDF documents'],
                                                    ['image', 'Images'],
                                                    ['private', 'Private only'],
                                                    ['shared', 'Shared / Portal'],
                                                ] as [FileFilter, string][]
                                            ).map(([key, label]) => (
                                                <button
                                                    key={key}
                                                    type="button"
                                                    onClick={() => {
                                                        setFileFilter(key);
                                                        setFilterMenuOpen(false);
                                                    }}
                                                    className={cn(
                                                        'flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer',
                                                        fileFilter === key
                                                            ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                                                            : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                                                    )}
                                                >
                                                    {label}
                                                </button>
                                            ))}
                                        </div>
                                    </>
                                )}
                            </div>

                            <span className="h-4 w-px bg-slate-200 dark:bg-slate-800" />

                            <Link
                                href={activeTab === 'uploaded' ? '/app/documents/files' : '/app/documents/recent'}
                                className="document-link inline-flex items-center gap-1 text-base"
                            >
                                View all
                                <ArrowRight className="h-3.5 w-3.5" />
                            </Link>
                        </div>
                    </div>

                    {/* Table */}
                    {activeDocs.length === 0 ? (
                        <div className="px-6 py-12 text-center">
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                {activeTab === 'uploaded'
                                    ? 'No documents match the current filter.'
                                    : 'No recently accessed documents yet.'}
                            </p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-base">
                                <thead>
                                    <tr className="border-b border-card-rule text-xs font-medium text-nav dark:border-slate-800 dark:text-slate-500">
                                        <th className="px-5 py-3 font-medium">Name</th>
                                        <th className="px-4 py-3 font-medium">Size</th>
                                        <th className="px-4 py-3 font-medium">
                                            {activeTab === 'uploaded' ? 'Uploaded' : 'Accessed'}
                                        </th>
                                        <th className="px-4 py-3 font-medium">Access</th>
                                        <th className="px-5 py-3 text-right font-medium" />
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
                                    {activeDocs.map((doc) => {
                                        const isClientPortal = doc.source === 'client_portal';
                                        const isShared = (doc.shares_count ?? 0) > 0;
                                        const menuOpen = openDocMenuId === doc.id;

                                        return (
                                            <tr
                                                key={doc.id}
                                                className="group transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                                            >
                                                <td className="px-5 py-3.5">
                                                    <Link
                                                        href={`/app/documents/files?search=${encodeURIComponent(doc.name)}`}
                                                        className="flex items-center gap-3"
                                                    >
                                                        <FileTypeBadge extension={doc.extension} />
                                                        <span className="document-link max-w-xs truncate sm:max-w-md">
                                                            {doc.name}
                                                        </span>
                                                    </Link>
                                                </td>
                                                <td className="whitespace-nowrap px-4 py-3.5 text-slate-500 dark:text-slate-400">
                                                    {formatBytes(doc.size_bytes)}
                                                </td>
                                                <td className="whitespace-nowrap px-4 py-3.5 text-slate-500 dark:text-slate-400">
                                                    {formatDate(
                                                        activeTab === 'uploaded'
                                                            ? doc.created_at
                                                            : doc.last_accessed_at
                                                    )}
                                                </td>
                                                <td className="whitespace-nowrap px-4 py-3.5">
                                                    {isClientPortal ? (
                                                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                                                            <Link2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                                                            Client Portal
                                                        </span>
                                                    ) : isShared ? (
                                                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                                                            <Link2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                                                            Shared
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                                                            <Lock className="h-3.5 w-3.5 text-slate-400" />
                                                            Private
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="whitespace-nowrap px-5 py-3.5 text-right">
                                                    <div className="inline-flex items-center justify-end gap-1">
                                                        <a
                                                            href={`/app/documents/items/${doc.id}/download`}
                                                            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                                            title="Download"
                                                        >
                                                            <Download className="h-3.5 w-3.5" />
                                                        </a>

                                                        <div className="relative">
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    setOpenDocMenuId(menuOpen ? null : doc.id)
                                                                }
                                                                className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                                                                aria-label="More actions"
                                                            >
                                                                <MoreHorizontal className="h-4 w-4" />
                                                            </button>

                                                            {menuOpen && (
                                                                <>
                                                                    <div
                                                                        className="fixed inset-0 z-20"
                                                                        onClick={() => setOpenDocMenuId(null)}
                                                                    />
                                                                    <div className="absolute right-0 z-30 mt-1 w-44 rounded-xl border border-slate-200 bg-white p-1 text-left shadow-lg dark:border-slate-700 dark:bg-slate-900">
                                                                        <Link
                                                                            href={`/app/documents/files?search=${encodeURIComponent(doc.name)}`}
                                                                            onClick={() => setOpenDocMenuId(null)}
                                                                            className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                                                                        >
                                                                            <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                                                                            Open in My files
                                                                        </Link>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => {
                                                                                setOpenDocMenuId(null);
                                                                                router.put(`/app/documents/items/${doc.id}`, {
                                                                                    is_starred: !doc.is_starred,
                                                                                });
                                                                            }}
                                                                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                                                                        >
                                                                            <Star className="h-3.5 w-3.5 text-amber-500" />
                                                                            {doc.is_starred ? 'Remove star' : 'Star file'}
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => {
                                                                                setOpenDocMenuId(null);
                                                                                if (confirm(`Move "${doc.name}" to trash?`)) {
                                                                                    router.delete(`/app/documents/items/${doc.id}`);
                                                                                }
                                                                            }}
                                                                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                                                                        >
                                                                            <Trash2 className="h-3.5 w-3.5" />
                                                                            Move to trash
                                                                        </button>
                                                                    </div>
                                                                </>
                                                            )}
                                                        </div>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>
            </div>

            <Modal open={folderModalOpen} onClose={() => setFolderModalOpen(false)} title="Create Folder">
                <form onSubmit={createFolder} className="space-y-4">
                    <div>
                        <Label htmlFor="folder-name">Folder Name</Label>
                        <Input
                            id="folder-name"
                            value={folderName}
                            onChange={(e) => setFolderName(e.target.value)}
                            placeholder="e.g., Tax Returns 2026"
                            required
                            autoFocus
                            className="mt-1"
                        />
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setFolderModalOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="submit">Create Folder</Button>
                    </div>
                </form>
            </Modal>
        </DocumentsLayout>
    );
}
