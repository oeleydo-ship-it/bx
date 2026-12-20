import React, { useState } from 'react';
import { Head, Link, router } from '@inertiajs/react';
import { FileText, Folder, Search as SearchIcon, Send, Users } from 'lucide-react';
import { AppShellLayout } from '@/layouts/AppShellLayout';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Input } from '@/components/ui/primitives';
import { formatBytes, formatDate } from '@/lib/utils';

export default function SearchIndex({
    query,
    results,
}: {
    query: string;
    results: {
        documents: { id: string; name: string; extension: string; size_bytes: number; folder_id: string | null; source: string; updated_at: string }[];
        folders: { id: string; name: string; documents_count: number }[];
        clients: { id: string; name: string; email: string; company_name: string | null; status: string }[];
        requests: { id: string; title: string; status: string; due_date: string | null; client?: { name: string } }[];
    };
}) {
    const [term, setTerm] = useState(query || '');

    const total =
        results.documents.length +
        results.folders.length +
        results.clients.length +
        results.requests.length;

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        router.get('/search', { q: term });
    };

    return (
        <AppShellLayout>
            <Head title={query ? `Search: ${query}` : 'Search Workspace'} />

            <div className="page-body space-y-4">
                <div>
                    <h1 className="text-xl font-bold text-slate-900 dark:text-white">Workspace Search</h1>
                    <p className="text-xs text-slate-500">
                        Search across Documents, Folders, Clients, and Document Requests in your active workspace.
                    </p>
                </div>

                <form onSubmit={submit} className="flex gap-2">
                    <div className="relative flex-1">
                        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <Input
                            value={term}
                            onChange={(e) => setTerm(e.target.value)}
                            placeholder="Search files, tags, folders, clients, or requests..."
                            autoFocus
                            className="pl-9"
                        />
                    </div>
                    <Button type="submit">Search</Button>
                </form>

                {query && total === 0 && (
                    <EmptyState
                        icon={SearchIcon}
                        title={`No matches for "${query}"`}
                        description="Try searching by filename, tag, client name, email, or document request title."
                    />
                )}

                {results.documents.length > 0 && (
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <FileText className="h-4 w-4 text-blue-600" />
                                Documents ({results.documents.length})
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
                            {results.documents.map((doc) => (
                                <div key={doc.id} className="flex items-center justify-between px-5 py-3 text-xs">
                                    <div>
                                        <Link
                                            href={
                                                doc.folder_id
                                                    ? `/app/documents/files?folder=${doc.folder_id}`
                                                    : `/app/documents/files?search=${encodeURIComponent(doc.name)}`
                                            }
                                            className="font-semibold text-slate-900 hover:text-blue-600 dark:text-white"
                                        >
                                            {doc.name}
                                        </Link>
                                        <div className="mt-0.5 flex items-center gap-2 text-2xs text-slate-500">
                                            <span>{doc.extension.toUpperCase()}</span>
                                            <span>· {formatBytes(doc.size_bytes)}</span>
                                            <span>· {formatDate(doc.updated_at)}</span>
                                            {doc.source === 'client_portal' && (
                                                <Badge variant="purple">Client Portal</Badge>
                                            )}
                                        </div>
                                    </div>
                                    <a
                                        href={`/app/documents/items/${doc.id}/download`}
                                        className="text-blue-600 underline"
                                    >
                                        Download
                                    </a>
                                </div>
                            ))}
                        </CardContent>
                    </Card>
                )}

                {results.folders.length > 0 && (
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <Folder className="h-4 w-4 text-amber-500" />
                                Folders ({results.folders.length})
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
                            {results.folders.map((folder) => (
                                <Link
                                    key={folder.id}
                                    href={`/app/documents/files?folder=${folder.id}`}
                                    className="flex items-center justify-between px-5 py-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40"
                                >
                                    <span className="font-semibold text-slate-900 dark:text-white">{folder.name}</span>
                                    <span className="text-slate-500">{folder.documents_count} files</span>
                                </Link>
                            ))}
                        </CardContent>
                    </Card>
                )}

                {results.clients.length > 0 && (
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <Users className="h-4 w-4 text-blue-600" />
                                Clients ({results.clients.length})
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
                            {results.clients.map((c) => (
                                <Link
                                    key={c.id}
                                    href={`/app/client-portal/clients/${c.id}`}
                                    className="flex items-center justify-between px-5 py-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40"
                                >
                                    <div>
                                        <div className="font-semibold text-slate-900 dark:text-white">{c.name}</div>
                                        <div className="text-2xs text-slate-500">
                                            {c.email} {c.company_name ? `· ${c.company_name}` : ''}
                                        </div>
                                    </div>
                                    <Badge variant={c.status === 'active' ? 'green' : 'default'}>{c.status}</Badge>
                                </Link>
                            ))}
                        </CardContent>
                    </Card>
                )}

                {results.requests.length > 0 && (
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <Send className="h-4 w-4 text-blue-600" />
                                Document Requests ({results.requests.length})
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
                            {results.requests.map((r) => (
                                <Link
                                    key={r.id}
                                    href={`/app/client-portal/requests/${r.id}`}
                                    className="flex items-center justify-between px-5 py-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40"
                                >
                                    <div>
                                        <div className="font-semibold text-slate-900 dark:text-white">{r.title}</div>
                                        <div className="text-2xs text-slate-500">
                                            {r.client?.name} · Due {formatDate(r.due_date)}
                                        </div>
                                    </div>
                                    <Badge variant={r.status === 'completed' ? 'green' : 'purple'}>
                                        {r.status.replace('_', ' ')}
                                    </Badge>
                                </Link>
                            ))}
                        </CardContent>
                    </Card>
                )}
            </div>
        </AppShellLayout>
    );
}
