import { Head, Link } from '@inertiajs/react';
import { ClipboardList, Eye, FileText, Globe, Plus } from 'lucide-react';
import { Badge, Button, Card, CardContent } from '@/components/ui/primitives';
import { FormsLayout } from '@/layouts/FormsLayout';
import { formatDate, formatDateTime } from '@/lib/utils';

export default function FormsOverview({
    stats,
    recentForms,
    recentSubmissions,
}: {
    stats: {
        total_forms: number;
        published_forms: number;
        total_submissions: number;
        public_forms: number;
    };
    recentForms: {
        id: string;
        name: string;
        status: string;
        fields_count: number;
        submissions_count: number;
        updated_at: string;
    }[];
    recentSubmissions: {
        id: string;
        submitted_by_name: string | null;
        submitted_at: string;
        form?: { id: string; name: string } | null;
        document_request?: { id: string; title: string } | null;
    }[];
}) {
    return (
        <FormsLayout>
            <Head title="Forms Overview" />
            <div className="space-y-6 p-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                            Forms
                        </h1>
                        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                            Build drag-and-drop intake forms, collect files, and connect directly with Client Portal Document Requests.
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <Link href="/app/forms/list">
                            <Button variant="outline" size="sm">
                                My Forms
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

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Card>
                        <CardContent className="p-5">
                            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                                <span>Total Forms</span>
                                <FileText className="h-4 w-4 text-purple-600" />
                            </div>
                            <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                                {stats.total_forms}
                            </div>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardContent className="p-5">
                            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                                <span>Published Forms</span>
                                <ClipboardList className="h-4 w-4 text-emerald-600" />
                            </div>
                            <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                                {stats.published_forms}
                            </div>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardContent className="p-5">
                            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                                <span>Total Submissions</span>
                                <Eye className="h-4 w-4 text-blue-600" />
                            </div>
                            <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                                {stats.total_submissions}
                            </div>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardContent className="p-5">
                            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                                <span>Public URLs Active</span>
                                <Globe className="h-4 w-4 text-amber-600" />
                            </div>
                            <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                                {stats.public_forms}
                            </div>
                        </CardContent>
                    </Card>
                </div>

                <div className="grid gap-6 lg:grid-cols-2">
                    <Card>
                        <CardContent className="p-5">
                            <div className="mb-4 flex items-center justify-between">
                                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                                    Recent Forms
                                </h2>
                                <Link href="/app/forms/list" className="text-xs font-medium text-purple-600 hover:underline">
                                    View all
                                </Link>
                            </div>
                            {recentForms.length === 0 ? (
                                <p className="text-xs text-slate-500">No forms created yet.</p>
                            ) : (
                                <ul className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
                                    {recentForms.map((f) => (
                                        <li key={f.id} className="flex items-center justify-between py-2.5">
                                            <div>
                                                <Link
                                                    href={`/app/forms/${f.id}/edit`}
                                                    className="font-semibold text-slate-900 hover:text-purple-600 dark:text-white"
                                                >
                                                    {f.name}
                                                </Link>
                                                <div className="text-2xs text-slate-500">
                                                    {f.fields_count} fields · {f.submissions_count} submissions · Updated {formatDate(f.updated_at)}
                                                </div>
                                            </div>
                                            <Badge variant={f.status === 'published' ? 'success' : 'default'}>
                                                {f.status}
                                            </Badge>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardContent className="p-5">
                            <div className="mb-4 flex items-center justify-between">
                                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                                    Recent Submissions
                                </h2>
                                <Link href="/app/forms/submissions" className="text-xs font-medium text-purple-600 hover:underline">
                                    View all
                                </Link>
                            </div>
                            {recentSubmissions.length === 0 ? (
                                <p className="text-xs text-slate-500">No submissions received yet.</p>
                            ) : (
                                <ul className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
                                    {recentSubmissions.map((s) => (
                                        <li key={s.id} className="flex items-center justify-between py-2.5">
                                            <div>
                                                <Link
                                                    href={`/app/forms/submissions/${s.id}`}
                                                    className="font-semibold text-slate-900 hover:text-purple-600 dark:text-white"
                                                >
                                                    {s.form?.name ?? 'Form'}
                                                </Link>
                                                <div className="text-2xs text-slate-500">
                                                    {s.submitted_by_name ?? 'Client'}
                                                    {s.document_request ? ` · Request: ${s.document_request.title}` : ''}
                                                </div>
                                            </div>
                                            <span className="text-2xs text-slate-400">
                                                {formatDateTime(s.submitted_at)}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </CardContent>
                    </Card>
                </div>
            </div>
        </FormsLayout>
    );
}
