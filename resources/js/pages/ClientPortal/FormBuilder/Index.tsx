import { Head, Link, router } from '@inertiajs/react';
import {
    Check,
    ClipboardList,
    Copy,
    ExternalLink,
    FileCheck2,
    FileUp,
    FolderKanban,
    LayoutGrid,
    LayoutTemplate,
    Link2,
    List,
    Pencil,
    Plus,
    Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, CardContent, EmptyState } from '@/components/ui/primitives';
import { FormsLayout } from '@/layouts/FormsLayout';
import { cn, formatDate } from '@/lib/utils';
import type { PortalFormRecord } from './types';

export default function FormBuilderIndex({ forms }: { forms: PortalFormRecord[] }) {
    const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
    const [copiedId, setCopiedId] = useState<string | null>(null);

    const statusBadge = (status: PortalFormRecord['status']) => {
        if (status === 'published') {
            return <Badge variant="green">Published</Badge>;
        }
        if (status === 'archived') {
            return <Badge variant="default">Archived</Badge>;
        }
        return <Badge variant="amber">Draft</Badge>;
    };

    const copyPublicUrl = (form: PortalFormRecord) => {
        if (!form.public_token) {
            return;
        }
        navigator.clipboard.writeText(`${window.location.origin}/forms/${form.public_token}`);
        setCopiedId(form.id);
        setTimeout(() => setCopiedId(null), 2000);
    };

    return (
        <FormsLayout>
            <Head title="Form Builder — Client Portal" />
            <div className="space-y-6 p-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                            Client Portal Form Builder
                        </h1>
                        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                            Build drag-and-drop intake &amp; document collection forms connected directly to Client Portal requests.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-800 dark:bg-slate-900">
                            <button
                                type="button"
                                onClick={() => setViewMode('list')}
                                title="List View"
                                className={cn(
                                    'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition cursor-pointer',
                                    viewMode === 'list'
                                        ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white'
                                        : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
                                )}
                            >
                                <List className="h-3.5 w-3.5" />
                                List
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode('grid')}
                                title="Grid View"
                                className={cn(
                                    'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition cursor-pointer',
                                    viewMode === 'grid'
                                        ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white'
                                        : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
                                )}
                            >
                                <LayoutGrid className="h-3.5 w-3.5" />
                                Grid
                            </button>
                        </div>

                        <Link href="/app/forms/submissions">
                            <Button variant="outline" size="sm">
                                <ClipboardList className="h-4 w-4" />
                                Submitted Forms
                            </Button>
                        </Link>
                        <Link href="/app/client-portal/requests">
                            <Button variant="outline" size="sm">
                                <FolderKanban className="h-4 w-4" />
                                Document Requests
                            </Button>
                        </Link>
                        <Link href="/app/forms/create">
                            <Button variant="primary" size="sm">
                                <Plus className="h-4 w-4" />
                                New Form
                            </Button>
                        </Link>
                    </div>
                </div>

                {forms.length === 0 ? (
                    <Card>
                        <CardContent className="py-12">
                            <EmptyState
                                icon={LayoutTemplate}
                                title="No collection forms yet"
                                description="Create your first drag-and-drop form with text, choice, and file upload fields, then attach it to any Client Portal Document Request."
                                action={
                                    <Link href="/app/forms/create">
                                        <Button variant="primary">
                                            <Plus className="h-4 w-4" />
                                            Create Form
                                        </Button>
                                    </Link>
                                }
                            />
                        </CardContent>
                    </Card>
                ) : viewMode === 'list' ? (
                    <Card>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                                <thead className="border-b border-slate-200 bg-slate-50 text-2xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                                    <tr>
                                        <th className="px-4 py-3">Form</th>
                                        <th className="px-4 py-3">Status</th>
                                        <th className="px-4 py-3 text-center">Fields</th>
                                        <th className="px-4 py-3 text-center">Requests</th>
                                        <th className="px-4 py-3 text-center">Submissions</th>
                                        <th className="px-4 py-3">Public URL</th>
                                        <th className="px-4 py-3">Updated</th>
                                        <th className="px-4 py-3 text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                    {forms.map((form) => (
                                        <tr
                                            key={form.id}
                                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                                        >
                                            <td className="max-w-xs px-4 py-3">
                                                <Link
                                                    href={`/app/forms/${form.id}/edit`}
                                                    className="block truncate text-sm font-semibold text-slate-900 hover:text-purple-600 dark:text-white dark:hover:text-purple-400"
                                                >
                                                    {form.name}
                                                </Link>
                                                {form.description && (
                                                    <p className="mt-0.5 truncate text-2xs text-slate-500 dark:text-slate-400">
                                                        {form.description}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="px-4 py-3 whitespace-nowrap">
                                                {statusBadge(form.status)}
                                            </td>
                                            <td className="px-4 py-3 text-center font-medium text-slate-700 dark:text-slate-300">
                                                {form.fields_count ?? 0}
                                            </td>
                                            <td className="px-4 py-3 text-center font-medium text-slate-700 dark:text-slate-300">
                                                {form.document_requests_count ?? 0}
                                            </td>
                                            <td className="px-4 py-3 text-center font-medium text-slate-700 dark:text-slate-300">
                                                {form.submissions_count ?? 0}
                                            </td>
                                            <td className="px-4 py-3 whitespace-nowrap">
                                                {form.is_public_enabled && form.public_token ? (
                                                    <div className="flex items-center gap-1.5">
                                                        <Button
                                                            variant="outline"
                                                            size="xs"
                                                            onClick={() => copyPublicUrl(form)}
                                                        >
                                                            {copiedId === form.id ? (
                                                                <Check className="h-3 w-3 text-emerald-600" />
                                                            ) : (
                                                                <Copy className="h-3 w-3" />
                                                            )}
                                                            {copiedId === form.id ? 'Copied' : 'Copy URL'}
                                                        </Button>
                                                        <a
                                                            href={`/forms/${form.public_token}`}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            title="Open Public Form"
                                                            className="inline-flex items-center rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                                                        >
                                                            <ExternalLink className="h-3.5 w-3.5" />
                                                        </a>
                                                    </div>
                                                ) : (
                                                    <Button
                                                        variant="outline"
                                                        size="xs"
                                                        onClick={() =>
                                                            router.post(`/app/forms/${form.id}/public-link`)
                                                        }
                                                    >
                                                        <Link2 className="h-3 w-3" />
                                                        Generate URL
                                                    </Button>
                                                )}
                                            </td>
                                            <td className="px-4 py-3 whitespace-nowrap text-slate-500">
                                                {form.updated_at ? formatDate(form.updated_at) : '—'}
                                            </td>
                                            <td className="px-4 py-3 text-right whitespace-nowrap">
                                                <div className="inline-flex items-center justify-end gap-1">
                                                    <Link href={`/app/forms/${form.id}/edit`}>
                                                        <Button variant="outline" size="xs">
                                                            <Pencil className="h-3 w-3" />
                                                            Edit
                                                        </Button>
                                                    </Link>
                                                    <Button
                                                        variant="ghost"
                                                        size="xs"
                                                        title="Clone Form"
                                                        onClick={() =>
                                                            router.post(`/app/forms/${form.id}/duplicate`)
                                                        }
                                                    >
                                                        <Copy className="h-3 w-3" />
                                                    </Button>
                                                    <Link
                                                        href={`/app/client-portal/requests?form=${form.id}`}
                                                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-purple-600 hover:bg-purple-50 dark:text-purple-400 dark:hover:bg-purple-900/20"
                                                        title="Use in Document Request"
                                                    >
                                                        <FileCheck2 className="h-3.5 w-3.5" />
                                                        Use
                                                    </Link>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            if (confirm(`Delete "${form.name}"?`)) {
                                                                router.delete(`/app/forms/${form.id}`);
                                                            }
                                                        }}
                                                        className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-900/20 cursor-pointer"
                                                        title="Delete Form"
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                ) : (
                    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                        {forms.map((form) => (
                            <Card key={form.id} className="flex flex-col justify-between transition hover:border-purple-300 dark:hover:border-purple-700">
                                <CardContent className="p-5">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <Link
                                                href={`/app/forms/${form.id}/edit`}
                                                className="block truncate text-base font-semibold text-slate-900 hover:text-purple-600 dark:text-white"
                                            >
                                                {form.name}
                                            </Link>
                                            {form.description && (
                                                <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                                                    {form.description}
                                                </p>
                                            )}
                                        </div>
                                        {statusBadge(form.status)}
                                    </div>

                                    <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-center dark:bg-slate-800/60">
                                        <div>
                                            <div className="text-sm font-bold text-slate-900 dark:text-white">
                                                {form.fields_count ?? 0}
                                            </div>
                                            <div className="text-2xs text-slate-500">Fields</div>
                                        </div>
                                        <div>
                                            <div className="text-sm font-bold text-slate-900 dark:text-white">
                                                {form.document_requests_count ?? 0}
                                            </div>
                                            <div className="text-2xs text-slate-500">Requests</div>
                                        </div>
                                        <div>
                                            <div className="text-sm font-bold text-slate-900 dark:text-white">
                                                {form.submissions_count ?? 0}
                                            </div>
                                            <div className="text-2xs text-slate-500">Submissions</div>
                                        </div>
                                    </div>

                                    <div className="mt-3 flex items-center justify-between text-2xs text-slate-500">
                                        <span className="inline-flex items-center gap-1">
                                            <FileUp className="h-3 w-3 text-purple-500" />
                                            Client Portal Connected
                                        </span>
                                        {form.updated_at && <span>Updated {formatDate(form.updated_at)}</span>}
                                    </div>

                                    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                                        {form.is_public_enabled && form.public_token ? (
                                            <>
                                                <Button
                                                    variant="outline"
                                                    size="xs"
                                                    onClick={() => copyPublicUrl(form)}
                                                >
                                                    {copiedId === form.id ? (
                                                        <Check className="h-3 w-3 text-emerald-600" />
                                                    ) : (
                                                        <Copy className="h-3 w-3" />
                                                    )}
                                                    {copiedId === form.id ? 'Copied URL' : 'Copy Form URL'}
                                                </Button>
                                                <a
                                                    href={`/forms/${form.public_token}`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                                                >
                                                    <ExternalLink className="h-3 w-3" />
                                                    Open
                                                </a>
                                            </>
                                        ) : (
                                            <Button
                                                variant="outline"
                                                size="xs"
                                                onClick={() =>
                                                    router.post(
                                                        `/app/forms/${form.id}/public-link`
                                                    )
                                                }
                                            >
                                                <Link2 className="h-3 w-3" />
                                                Generate Form URL
                                            </Button>
                                        )}
                                    </div>
                                </CardContent>

                                <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 dark:border-slate-800">
                                    <div className="flex items-center gap-1.5">
                                        <Link href={`/app/forms/${form.id}/edit`}>
                                            <Button variant="outline" size="xs">
                                                <Pencil className="h-3 w-3" />
                                                Edit Builder
                                            </Button>
                                        </Link>
                                        <Button
                                            variant="ghost"
                                            size="xs"
                                            onClick={() => router.post(`/app/forms/${form.id}/duplicate`)}
                                        >
                                            <Copy className="h-3 w-3" />
                                            Clone
                                        </Button>
                                    </div>
                                    <div className="flex items-center gap-1">
                                        <Link
                                            href={`/app/client-portal/requests?form=${form.id}`}
                                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-purple-600 hover:bg-purple-50 dark:text-purple-400 dark:hover:bg-purple-900/20"
                                            title="Use in Document Request"
                                        >
                                            <FileCheck2 className="h-3.5 w-3.5" />
                                            Use
                                        </Link>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (confirm(`Delete "${form.name}"?`)) {
                                                    router.delete(`/app/forms/${form.id}`);
                                                }
                                            }}
                                            className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-900/20"
                                            title="Delete Form"
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                    </div>
                                </div>
                            </Card>
                        ))}
                    </div>
                )}
            </div>
        </FormsLayout>
    );
}
