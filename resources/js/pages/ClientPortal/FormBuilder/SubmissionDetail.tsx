import { Head, Link } from '@inertiajs/react';
import {
    ArrowLeft,
    Calendar,
    Download,
    ExternalLink,
    FileSpreadsheet,
    FileText,
    FolderKanban,
    Mail,
    User,
} from 'lucide-react';
import { Badge, Button, Card, CardContent } from '@/components/ui/primitives';
import { FormsLayout } from '@/layouts/FormsLayout';
import { formatBytes, formatDateTime } from '@/lib/utils';

interface SubmissionDetailProps {
    submission: {
        id: string;
        submitted_by_name: string | null;
        submitted_by_email: string | null;
        submitted_at: string;
        responses: Record<string, unknown>;
        form?: {
            id: string;
            name: string;
            description: string | null;
            fields: {
                id: string;
                field_key: string;
                label: string;
                type: string;
            }[];
        } | null;
        document_request?: {
            id: string;
            title: string;
            status: string;
            due_date: string | null;
        } | null;
        client?: {
            id: string;
            name: string;
            email: string;
            company_name: string | null;
        } | null;
    };
}

export default function SubmissionDetail({ submission }: SubmissionDetailProps) {
    const formTitle = submission.form?.name ?? 'Submitted Form';
    const requestTitle = submission.document_request?.title ?? null;

    return (
        <FormsLayout>
            <Head title={`${requestTitle ? `${requestTitle} — ` : ''}${formTitle}`} />
            <div className="mx-auto max-w-4xl space-y-6 p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <Link
                        href="/app/forms/submissions"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        All Form Submissions
                    </Link>
                    <div className="flex flex-wrap items-center gap-2">
                        <a href={`/app/forms/submissions/${submission.id}/export?format=csv`}>
                            <Button variant="outline" size="sm">
                                <Download className="h-3.5 w-3.5" />
                                Export CSV
                            </Button>
                        </a>
                        <a href={`/app/forms/submissions/${submission.id}/export?format=xlsx`}>
                            <Button variant="primary" size="sm">
                                <FileSpreadsheet className="h-3.5 w-3.5" />
                                Export Excel
                            </Button>
                        </a>
                        {submission.document_request && (
                            <Link href={`/app/client-portal/requests/${submission.document_request.id}`}>
                                <Button variant="outline" size="sm">
                                    <FolderKanban className="h-3.5 w-3.5" />
                                    Open Document Request
                                </Button>
                            </Link>
                        )}
                        {submission.form && (
                            <Link href={`/app/forms/${submission.form.id}/edit`}>
                                <Button variant="outline" size="sm">
                                    Edit Form
                                </Button>
                            </Link>
                        )}
                    </div>
                </div>

                {/* Flat Solid Header Card (No Gradients) */}
                <Card className="border-t-4 border-t-purple-600">
                    <CardContent className="p-6">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    <Badge variant="purple">Submitted Form Details</Badge>
                                    {requestTitle ? (
                                        <Badge variant="blue">Request: {requestTitle}</Badge>
                                    ) : (
                                        <Badge variant="default">Standalone Public Form</Badge>
                                    )}
                                </div>
                                <h1 className="pt-1 text-2xl font-bold text-slate-900 dark:text-white">
                                    {requestTitle ? `${requestTitle} — ${formTitle}` : formTitle}
                                </h1>
                                {submission.form?.description && (
                                    <p className="text-sm text-slate-500 dark:text-slate-400">
                                        {submission.form.description}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="mt-5 grid gap-3 border-t border-slate-100 pt-4 text-xs sm:grid-cols-3 dark:border-slate-800">
                            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                                <User className="h-4 w-4 text-slate-400" />
                                <div>
                                    <div className="text-2xs text-slate-400">Submitted By</div>
                                    <div className="font-semibold text-slate-900 dark:text-white">
                                        {submission.submitted_by_name ?? submission.client?.name ?? 'Client'}
                                    </div>
                                </div>
                            </div>
                            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                                <Mail className="h-4 w-4 text-slate-400" />
                                <div>
                                    <div className="text-2xs text-slate-400">Email</div>
                                    <div className="font-semibold text-slate-900 dark:text-white">
                                        {submission.submitted_by_email ?? submission.client?.email ?? '—'}
                                    </div>
                                </div>
                            </div>
                            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                                <Calendar className="h-4 w-4 text-slate-400" />
                                <div>
                                    <div className="text-2xs text-slate-400">Submitted At</div>
                                    <div className="font-semibold text-slate-900 dark:text-white">
                                        {formatDateTime(submission.submitted_at)}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                {/* Responses Breakdown */}
                <Card>
                    <CardContent className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
                        <div className="px-6 py-4">
                            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                                Form Field Responses
                            </h2>
                        </div>
                        {Object.entries(submission.responses ?? {}).map(([key, val]) => {
                            const fieldMeta = submission.form?.fields.find((f) => f.field_key === key);
                            const label = fieldMeta?.label ?? key;

                            return (
                                <div key={key} className="grid gap-2 px-6 py-4 sm:grid-cols-3">
                                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                                        <div>{label}</div>
                                        {fieldMeta?.type && (
                                            <span className="text-2xs font-normal uppercase text-slate-400">
                                                {fieldMeta.type}
                                            </span>
                                        )}
                                    </div>
                                    <div className="text-sm text-slate-900 sm:col-span-2 dark:text-white">
                                        {Array.isArray(val) ? (
                                            val.length === 0 ? (
                                                <span className="text-slate-400">—</span>
                                            ) : (
                                                <div className="flex flex-wrap gap-2">
                                                    {val.map((entry, idx) =>
                                                        typeof entry === 'object' &&
                                                        entry !== null &&
                                                        'document_id' in entry ? (
                                                            <a
                                                                key={idx}
                                                                href={`/app/documents/items/${String((entry as { document_id: string }).document_id)}/view`}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-purple-700 hover:bg-purple-50 dark:border-slate-700 dark:bg-slate-800 dark:text-purple-300"
                                                            >
                                                                <FileText className="h-3.5 w-3.5" />
                                                                <span>
                                                                    {String((entry as { name: string }).name)}
                                                                </span>
                                                                {'size_bytes' in entry && (
                                                                    <span className="text-2xs text-slate-400">
                                                                        (
                                                                        {formatBytes(
                                                                            Number(
                                                                                (entry as { size_bytes: number })
                                                                                    .size_bytes
                                                                            )
                                                                        )}
                                                                        )
                                                                    </span>
                                                                )}
                                                                <ExternalLink className="h-3 w-3" />
                                                            </a>
                                                        ) : (
                                                            <Badge key={idx} variant="default">
                                                                {String(entry)}
                                                            </Badge>
                                                        )
                                                    )}
                                                </div>
                                            )
                                        ) : typeof val === 'boolean' ? (
                                            <Badge variant={val ? 'success' : 'default'}>
                                                {val ? 'Yes' : 'No'}
                                            </Badge>
                                        ) : (
                                            <span className="whitespace-pre-wrap">
                                                {val !== null && val !== undefined && val !== ''
                                                    ? String(val)
                                                    : '—'}
                                            </span>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </CardContent>
                </Card>
            </div>
        </FormsLayout>
    );
}
