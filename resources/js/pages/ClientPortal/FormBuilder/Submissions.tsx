import { Head, Link, router } from '@inertiajs/react';
import { ClipboardList, Download, Eye, FileSpreadsheet, FileText, Search, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, CardContent, EmptyState, Input, Select } from '@/components/ui/primitives';
import { FormsLayout } from '@/layouts/FormsLayout';
import { formatDateTime } from '@/lib/utils';

interface SubmissionRow {
    id: string;
    submitted_by_name: string | null;
    submitted_by_email: string | null;
    submitted_at: string;
    responses: Record<string, unknown>;
    form?: { id: string; name: string; status: string } | null;
    document_request?: { id: string; title: string; status: string } | null;
    client?: { id: string; name: string; email: string } | null;
}

export default function FormSubmissionsIndex({
    submissions,
    forms,
    filters = { form: '', search: '' },
}: {
    submissions: SubmissionRow[];
    forms: { id: string; name: string }[];
    filters?: { form: string; search: string };
}) {
    const [search, setSearch] = useState(filters.search || '');
    const [selectedForm, setSelectedForm] = useState(filters.form || '');

    const applyFilters = (nextForm: string, nextSearch: string) => {
        router.get(
            '/app/forms/submissions',
            { form: nextForm || undefined, search: nextSearch || undefined },
            { preserveState: true, replace: true }
        );
    };

    const buildExportUrl = (format: 'csv' | 'xlsx') => {
        const params = new URLSearchParams({ format });
        if (selectedForm) {
            params.set('form', selectedForm);
        }
        if (search.trim()) {
            params.set('search', search.trim());
        }
        return `/app/forms/submissions/export?${params.toString()}`;
    };

    return (
        <FormsLayout>
            <Head title="Form Submissions — Client Portal" />
            <div className="space-y-6 p-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                            Submitted Form Responses
                        </h1>
                        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                            Inspect submitted form details, request titles, and uploaded documents.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        {submissions.length > 0 && (
                            <>
                                <a href={buildExportUrl('csv')}>
                                    <Button variant="outline" size="sm">
                                        <Download className="h-4 w-4" />
                                        Export CSV
                                    </Button>
                                </a>
                                <a href={buildExportUrl('xlsx')}>
                                    <Button variant="primary" size="sm">
                                        <FileSpreadsheet className="h-4 w-4" />
                                        Export Excel
                                    </Button>
                                </a>
                            </>
                        )}
                        <Link href="/app/forms/list">
                            <Button variant="outline" size="sm">
                                <FileText className="h-4 w-4" />
                                Back to Form Builder
                            </Button>
                        </Link>
                    </div>
                </div>

                <Card>
                    <CardContent className="flex flex-wrap items-center gap-3 p-4">
                        <div className="relative min-w-[220px] flex-1">
                            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <Input
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') applyFilters(selectedForm, search);
                                }}
                                placeholder="Search by client, form title, or request title..."
                                className="pl-9"
                            />
                        </div>
                        <Select
                            value={selectedForm}
                            onChange={(e) => {
                                setSelectedForm(e.target.value);
                                applyFilters(e.target.value, search);
                            }}
                            className="w-64"
                        >
                            <option value="">All Forms</option>
                            {forms.map((f) => (
                                <option key={f.id} value={f.id}>
                                    {f.name}
                                </option>
                            ))}
                        </Select>
                        <Button variant="outline" size="sm" onClick={() => applyFilters(selectedForm, search)}>
                            Filter
                        </Button>
                    </CardContent>
                </Card>

                {submissions.length === 0 ? (
                    <Card>
                        <CardContent className="py-12">
                            <EmptyState
                                icon={ClipboardList}
                                title="No form submissions yet"
                                description="When clients submit a connected Document Request form or a standalone public form URL, their responses will appear here."
                            />
                        </CardContent>
                    </Card>
                ) : (
                    <Card>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-sm">
                                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                                    <tr>
                                        <th className="px-4 py-3">Form Title</th>
                                        <th className="px-4 py-3">Request Title / Source</th>
                                        <th className="px-4 py-3">Submitted By</th>
                                        <th className="px-4 py-3">Fields Answered</th>
                                        <th className="px-4 py-3">Submitted At</th>
                                        <th className="px-4 py-3 text-right">Details</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                    {submissions.map((sub) => (
                                        <tr key={sub.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                                            <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                                                <Link
                                                    href={`/app/forms/submissions/${sub.id}`}
                                                    className="hover:text-purple-600"
                                                >
                                                    {sub.form?.name ?? 'Deleted Form'}
                                                </Link>
                                            </td>
                                            <td className="px-4 py-3">
                                                {sub.document_request ? (
                                                    <Link
                                                        href={`/app/client-portal/requests/${sub.document_request.id}`}
                                                        className="font-medium text-purple-600 hover:underline dark:text-purple-400"
                                                    >
                                                        {sub.document_request.title}
                                                    </Link>
                                                ) : (
                                                    <Badge variant="default">Public Form URL</Badge>
                                                )}
                                            </td>
                                            <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                                                <div>{sub.submitted_by_name ?? sub.client?.name ?? 'Client'}</div>
                                                {(sub.submitted_by_email || sub.client?.email) && (
                                                    <div className="text-xs text-slate-400">
                                                        {sub.submitted_by_email ?? sub.client?.email}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                                                {Object.keys(sub.responses ?? {}).length} fields
                                            </td>
                                            <td className="px-4 py-3 text-xs text-slate-500">
                                                {formatDateTime(sub.submitted_at)}
                                            </td>
                                            <td className="px-4 py-3 text-right">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    <Link href={`/app/forms/submissions/${sub.id}`}>
                                                        <Button variant="outline" size="xs">
                                                            <Eye className="h-3.5 w-3.5" />
                                                            View Details
                                                        </Button>
                                                    </Link>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            if (confirm('Delete this form submission?')) {
                                                                router.delete(`/app/forms/submissions/${sub.id}`);
                                                            }
                                                        }}
                                                        className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-900/20"
                                                        title="Delete Submission"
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
                )}
            </div>
        </FormsLayout>
    );
}
