import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    ArrowDown,
    ArrowUp,
    Check,
    FileImage,
    FileText,
    Folder,
    Loader2,
    Search,
    X,
} from 'lucide-react';
import { Badge, Input } from '@/components/ui/primitives';
import { cn, formatBytes } from '@/lib/utils';

export interface SearchableDocumentItem {
    id: string;
    name: string;
    size_bytes: number;
    extension?: string;
    folder_id?: string | null;
    folder_name?: string | null;
    folder?: { id: string; name: string } | null;
    updated_at?: string | null;
}

function highlightMatch(text: string, query: string): React.ReactNode {
    const trimmed = query.trim();
    if (!trimmed) return text;

    const lowerText = text.toLowerCase();
    const lowerQuery = trimmed.toLowerCase();
    const idx = lowerText.indexOf(lowerQuery);
    if (idx === -1) return text;

    return (
        <>
            {text.slice(0, idx)}
            <mark className="rounded-xs bg-blue-100 px-0.5 font-semibold text-blue-800 dark:bg-blue-900/70 dark:text-blue-200">
                {text.slice(idx, idx + trimmed.length)}
            </mark>
            {text.slice(idx + trimmed.length)}
        </>
    );
}

export function DocumentSearchCombobox({
    fileType = 'pdf',
    mode = 'single',
    initialSuggestions = [],
    selectedId = '',
    onSelectSingle,
    selectedIds = [],
    onChangeMultiple,
    placeholder,
    searchEndpoint = '/app/pdf-tools/documents/search',
}: {
    fileType?: 'pdf' | 'image' | 'office';
    mode?: 'single' | 'multiple';
    initialSuggestions?: SearchableDocumentItem[];
    selectedId?: string;
    onSelectSingle?: (doc: SearchableDocumentItem | null) => void;
    selectedIds?: string[];
    onChangeMultiple?: (ids: string[], docs: SearchableDocumentItem[]) => void;
    placeholder?: string;
    searchEndpoint?: string;
}) {
    const [query, setQuery] = useState('');
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [results, setResults] = useState<SearchableDocumentItem[]>(initialSuggestions);
    const [activeIndex, setActiveIndex] = useState(0);
    const [knownDocsMap, setKnownDocsMap] = useState<Record<string, SearchableDocumentItem>>(() => {
        const map: Record<string, SearchableDocumentItem> = {};
        for (const item of initialSuggestions) {
            map[item.id] = item;
        }
        return map;
    });

    const containerRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    // Sync initial suggestions when switching tools (e.g. PDF vs Image)
    useEffect(() => {
        setResults(initialSuggestions);
        setKnownDocsMap((prev) => {
            const next = { ...prev };
            for (const item of initialSuggestions) {
                next[item.id] = item;
            }
            return next;
        });
    }, [initialSuggestions, fileType]);

    // Close dropdown on outside click
    useEffect(() => {
        const handleOutside = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, []);

    // Debounced live search & suggestion query against backend
    useEffect(() => {
        if (!open) return;

        const trimmed = query.trim();
        if (trimmed === '' && initialSuggestions.length > 0) {
            setResults(initialSuggestions.slice(0, 6));
        }

        const controller = new AbortController();
        const timer = window.setTimeout(async () => {
            setLoading(true);
            try {
                const params = new URLSearchParams({
                    type: fileType,
                    limit: trimmed === '' ? '6' : '12',
                });
                if (trimmed !== '') {
                    params.set('q', trimmed);
                }

                const res = await fetch(`${searchEndpoint}?${params.toString()}`, {
                    headers: { Accept: 'application/json' },
                    signal: controller.signal,
                });

                if (res.ok) {
                    const json = (await res.json()) as { documents?: SearchableDocumentItem[] };
                    const fetched = json.documents ?? [];
                    setResults(fetched);
                    setActiveIndex(0);
                    setKnownDocsMap((prev) => {
                        const next = { ...prev };
                        for (const d of fetched) {
                            next[d.id] = d;
                        }
                        return next;
                    });
                }
            } catch (err: any) {
                if (err?.name !== 'AbortError') {
                    // Keep existing cached suggestions on transient error
                }
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        }, trimmed === '' ? 40 : 180);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [query, open, fileType, initialSuggestions, searchEndpoint]);

    const selectedSingleDoc = useMemo(
        () => (selectedId ? knownDocsMap[selectedId] ?? null : null),
        [selectedId, knownDocsMap]
    );

    const selectedMultiDocs = useMemo(
        () => selectedIds.map((id) => knownDocsMap[id]).filter(Boolean),
        [selectedIds, knownDocsMap]
    );

    const handleChooseItem = (doc: SearchableDocumentItem) => {
        setKnownDocsMap((prev) => ({ ...prev, [doc.id]: doc }));

        if (mode === 'single') {
            onSelectSingle?.(doc);
            setQuery('');
            setOpen(false);
        } else {
            const exists = selectedIds.includes(doc.id);
            const nextIds = exists
                ? selectedIds.filter((id) => id !== doc.id)
                : [...selectedIds, doc.id];
            const nextMap = { ...knownDocsMap, [doc.id]: doc };
            onChangeMultiple?.(
                nextIds,
                nextIds.map((id) => nextMap[id]).filter(Boolean)
            );
            setQuery('');
            inputRef.current?.focus();
        }
    };

    const moveMultiItem = (index: number, delta: number) => {
        const target = index + delta;
        if (target < 0 || target >= selectedIds.length) return;
        const nextIds = [...selectedIds];
        const [moved] = nextIds.splice(index, 1);
        nextIds.splice(target, 0, moved);
        onChangeMultiple?.(
            nextIds,
            nextIds.map((id) => knownDocsMap[id]).filter(Boolean)
        );
    };

    const removeMultiItem = (id: string) => {
        const nextIds = selectedIds.filter((x) => x !== id);
        onChangeMultiple?.(
            nextIds,
            nextIds.map((item) => knownDocsMap[item]).filter(Boolean)
        );
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
            setOpen(true);
            return;
        }
        if (!open) return;

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActiveIndex((prev) => (results.length > 0 ? (prev + 1) % results.length : 0));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActiveIndex((prev) =>
                results.length > 0 ? (prev - 1 + results.length) % results.length : 0
            );
        } else if (e.key === 'Enter' && results[activeIndex]) {
            e.preventDefault();
            handleChooseItem(results[activeIndex]);
        } else if (e.key === 'Escape') {
            setOpen(false);
        }
    };

    const resolvedFolderName = (doc: SearchableDocumentItem): string | null =>
        doc.folder_name ?? doc.folder?.name ?? null;

    const defaultPlaceholder =
        fileType === 'image'
            ? 'Search JPG / PNG images in Documents...'
            : 'Search PDF files by name or folder (or upload below)...';

    return (
        <div ref={containerRef} className="space-y-2">
            {/* Single-Select Active Selection Pill */}
            {mode === 'single' && selectedSingleDoc ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/50 px-3.5 py-2.5 text-xs dark:border-blue-900/70 dark:bg-blue-950/30">
                    <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
                            {fileType === 'image' ? (
                                <FileImage className="h-4 w-4" />
                            ) : (
                                <FileText className="h-4 w-4" />
                            )}
                        </div>
                        <div className="min-w-0">
                            <div className="truncate font-semibold text-slate-900 dark:text-white">
                                {selectedSingleDoc.name}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 text-2xs text-slate-500 dark:text-slate-400">
                                <span>{formatBytes(selectedSingleDoc.size_bytes)}</span>
                                {resolvedFolderName(selectedSingleDoc) && (
                                    <span className="inline-flex items-center gap-1">
                                        · <Folder className="h-3 w-3" />{' '}
                                        {resolvedFolderName(selectedSingleDoc)}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                        <button
                            type="button"
                            onClick={() => {
                                onSelectSingle?.(null);
                                setOpen(true);
                                window.setTimeout(() => inputRef.current?.focus(), 20);
                            }}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
                        >
                            Change
                        </button>
                        <button
                            type="button"
                            onClick={() => onSelectSingle?.(null)}
                            title="Clear selected file"
                            className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-red-600 dark:hover:bg-slate-800 cursor-pointer"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                </div>
            ) : (
                /* Search Input + Floating Suggestion Dropdown */
                <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <Input
                        ref={inputRef}
                        type="text"
                        role="combobox"
                        aria-expanded={open}
                        aria-autocomplete="list"
                        value={query}
                        placeholder={placeholder || defaultPlaceholder}
                        onFocus={() => setOpen(true)}
                        onChange={(e) => {
                            setQuery(e.target.value);
                            setOpen(true);
                        }}
                        onKeyDown={handleKeyDown}
                        className="pl-9 pr-9"
                    />
                    {loading ? (
                        <Loader2 className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 animate-spin text-blue-500" />
                    ) : query ? (
                        <button
                            type="button"
                            onClick={() => {
                                setQuery('');
                                inputRef.current?.focus();
                            }}
                            className="absolute right-2.5 top-2 rounded p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                            <X className="h-3.5 w-3.5" />
                        </button>
                    ) : null}

                    {open && (
                        <div
                            role="listbox"
                            className="absolute z-30 mt-1.5 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900"
                        >
                            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-3 py-1.5 text-2xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                                <span>
                                    {query.trim()
                                        ? `Search suggestions for "${query.trim()}"`
                                        : `Suggested recent ${fileType === 'image' ? 'images' : 'PDFs'}`}
                                </span>
                                <span>↑↓ navigate · Enter select</span>
                            </div>

                            {results.length === 0 ? (
                                <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                                    {loading
                                        ? 'Searching Documents...'
                                        : query.trim()
                                          ? `No ${fileType === 'image' ? 'images' : 'PDF files'} matching "${query.trim()}"`
                                          : `No ${fileType === 'image' ? 'images' : 'PDF files'} in Documents yet. Upload a file below.`}
                                </div>
                            ) : (
                                <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800/80">
                                    {results.map((doc, idx) => {
                                        const isHighlighted = idx === activeIndex;
                                        const multiOrder =
                                            mode === 'multiple' ? selectedIds.indexOf(doc.id) : -1;
                                        const isChosen =
                                            mode === 'single'
                                                ? selectedId === doc.id
                                                : multiOrder !== -1;
                                        const folderLabel = resolvedFolderName(doc);

                                        return (
                                            <li key={doc.id} role="option" aria-selected={isChosen}>
                                                <button
                                                    type="button"
                                                    onMouseEnter={() => setActiveIndex(idx)}
                                                    onClick={() => handleChooseItem(doc)}
                                                    className={cn(
                                                        'flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-xs transition-colors cursor-pointer',
                                                        isHighlighted
                                                            ? 'bg-blue-50/80 dark:bg-blue-950/40'
                                                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                                                    )}
                                                >
                                                    <div className="flex min-w-0 items-center gap-2.5">
                                                        <div
                                                            className={cn(
                                                                'flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-2xs font-bold uppercase',
                                                                isChosen
                                                                    ? 'bg-blue-600 text-white'
                                                                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                                            )}
                                                        >
                                                            {doc.extension || fileType}
                                                        </div>
                                                        <div className="min-w-0">
                                                            <div className="truncate font-medium text-slate-900 dark:text-slate-100">
                                                                {highlightMatch(doc.name, query)}
                                                            </div>
                                                            <div className="flex items-center gap-1.5 text-2xs text-slate-500 dark:text-slate-400">
                                                                <span>{formatBytes(doc.size_bytes)}</span>
                                                                <span>
                                                                    · {folderLabel ? `in ${folderLabel}` : 'Root (My Files)'}
                                                                </span>
                                                            </div>
                                                        </div>
                                                    </div>

                                                    {mode === 'multiple' && multiOrder !== -1 ? (
                                                        <Badge variant="red">#{multiOrder + 1}</Badge>
                                                    ) : isChosen ? (
                                                        <Check className="h-4 w-4 shrink-0 text-blue-600" />
                                                    ) : null}
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* Multi-Select Ordered Queue */}
            {mode === 'multiple' && selectedMultiDocs.length > 0 && (
                <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 dark:border-slate-800 dark:bg-slate-950/40">
                    <div className="px-1 text-2xs font-medium text-slate-500">
                        Selected {selectedMultiDocs.length}{' '}
                        {selectedMultiDocs.length === 1 ? 'file' : 'files'} (in merge order):
                    </div>
                    {selectedMultiDocs.map((doc, idx) => (
                        <div
                            key={doc.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900"
                        >
                            <div className="flex min-w-0 items-center gap-2">
                                <Badge variant="red">#{idx + 1}</Badge>
                                <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                                    {doc.name}
                                </span>
                                <span className="shrink-0 text-2xs text-slate-400">
                                    ({formatBytes(doc.size_bytes)})
                                </span>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                                <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => moveMultiItem(idx, -1)}
                                    title="Move earlier"
                                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                    <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                    type="button"
                                    disabled={idx === selectedMultiDocs.length - 1}
                                    onClick={() => moveMultiItem(idx, 1)}
                                    title="Move later"
                                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                    <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => removeMultiItem(doc.id)}
                                    title="Remove"
                                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 cursor-pointer"
                                >
                                    <X className="h-3.5 w-3.5" />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
