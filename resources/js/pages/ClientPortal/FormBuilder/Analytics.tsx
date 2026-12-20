import { Head, Link } from '@inertiajs/react';
import { BarChart3 } from 'lucide-react';
import { Badge, Card, CardContent } from '@/components/ui/primitives';
import { FormsLayout } from '@/layouts/FormsLayout';

export default function FormAnalytics({
    forms,
    totalSubmissions,
}: {
    forms: {
        id: string;
        name: string;
        status: string;
        fields_count: number;
        submissions_count: number;
        document_requests_count: number;
    }[];
    totalSubmissions: number;
}) {
    return (
        <FormsLayout>
            <Head title="Form Analytics" />
            <div className="space-y-6 p-6">
                <div>
                    <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                        Form Response Analytics
                    </h1>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                        Total submissions across all forms: <strong>{totalSubmissions}</strong>
                    </p>
                </div>

                <Card>
                    <CardContent className="p-0">
                        <table className="w-full text-left text-sm">
                            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                                <tr>
                                    <th className="px-4 py-3">Form</th>
                                    <th className="px-4 py-3">Status</th>
                                    <th className="px-4 py-3">Fields</th>
                                    <th className="px-4 py-3">Linked Requests</th>
                                    <th className="px-4 py-3">Submissions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                {forms.map((f) => (
                                    <tr key={f.id}>
                                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                                            <Link href={`/app/forms/${f.id}/edit`} className="inline-flex items-center gap-2 hover:text-purple-600">
                                                <BarChart3 className="h-4 w-4 text-slate-400" />
                                                {f.name}
                                            </Link>
                                        </td>
                                        <td className="px-4 py-3">
                                            <Badge variant={f.status === 'published' ? 'success' : 'default'}>
                                                {f.status}
                                            </Badge>
                                        </td>
                                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{f.fields_count}</td>
                                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{f.document_requests_count}</td>
                                        <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">{f.submissions_count}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </CardContent>
                </Card>
            </div>
        </FormsLayout>
    );
}
