import React, { useState } from 'react';
import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    CalendarClock,
    FileSearch,
    FileText,
    Receipt,
    Scale,
    Sparkles,
    Tag,
    Upload,
} from 'lucide-react';
import { AppShellLayout } from '@/layouts/AppShellLayout';
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Label, Select } from '@/components/ui/primitives';
import { cn, formatBytes, formatDateTime } from '@/lib/utils';

interface AiJob {
    id: string;
    job_type: string;
    classification: string | null;
    summary: string | null;
    extracted_text: string | null;
    structured_data: Record<string, any> | null;
    pages_processed: number;
    created_at: string;
    document?: { id: string; name: string; extension: string } | null;
    user?: { name: string } | null;
}

const JOB_TYPES = [
    { key: 'summarize', label: 'Summarize', desc: 'Executive summary & key points', icon: Sparkles },
    { key: 'extract_invoice', label: 'Invoice Extraction', desc: 'Invoice #, total, VAT/TRN & dates', icon: Receipt },
    { key: 'analyze_contract', label: 'Contract Analysis', desc: 'Clauses, renewal & risk flags', icon: Scale },
    { key: 'classify', label: 'Classify & Tag', desc: 'Auto-category & suggested tags', icon: Tag },
    { key: 'ocr_extract', label: 'Extract Text', desc: 'Full text, emails & dates', icon: FileSearch },
];

export default function AiProcessingWorkspace({
    documents,
    jobs,
}: {
    documents: { id: string; name: string; extension: string; size_bytes: number }[];
    jobs: AiJob[];
}) {
    const requestedType = new URLSearchParams(usePage().url.split('?')[1]).get('type');
    const [jobType, setJobType] = useState(
        JOB_TYPES.find((type) => type.key === requestedType)?.key ?? 'summarize'
    );
    const [documentId, setDocumentId] = useState(documents[0]?.id || '');
    const [uploadFile, setUploadFile] = useState<File | null>(null);
    const [processing, setProcessing] = useState(false);
    const [selectedJob, setSelectedJob] = useState<AiJob | null>(jobs[0] || null);

    const runAnalysis = (e: React.FormEvent) => {
        e.preventDefault();
        const fd = new FormData();
        fd.append('job_type', jobType);
        if (uploadFile) {
            fd.append('file', uploadFile);
        } else if (documentId) {
            fd.append('document_id', documentId);
        }
        setProcessing(true);
        router.post('/app/ai-processing/analyze', fd, {
            onFinish: () => {
                setProcessing(false);
                setUploadFile(null);
            },
        });
    };

    const currentJob = selectedJob && jobs.some((j) => j.id === selectedJob.id) ? selectedJob : jobs[0] || null;

    return (
        <AppShellLayout activeAppKey="ai-processing">
            <Head title="AI Processing" />

            <div className="page-body space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                            <h1 className="text-xl font-bold text-slate-900 dark:text-white">AI Document Processing</h1>
                            <p className="text-xs text-slate-500">
                                Extract text, summarize documents, parse invoices, classify files, and flag contract risks.
                            </p>
                        </div>
                    <Link href="/app/renewals">
                        <Button variant="outline" size="sm">
                            <CalendarClock className="h-4 w-4 text-blue-600" />
                            Renewal &amp; Expiry Reminders
                        </Button>
                    </Link>
                </div>

                {/* Run Analysis Card */}
                <Card>
                    <CardHeader>
                        <CardTitle>Analyze a Document</CardTitle>
                        <CardDescription>Select a document from your workspace or upload a PDF, DOCX, TXT, or CSV file.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form onSubmit={runAnalysis} className="space-y-4">
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                                {JOB_TYPES.map((t) => {
                                    const Icon = t.icon;
                                    return (
                                        <button
                                            key={t.key}
                                            type="button"
                                            onClick={() => setJobType(t.key)}
                                            className={cn(
                                                'flex flex-col items-start rounded-xl border p-3 text-left transition-colors cursor-pointer',
                                                jobType === t.key
                                                    ? 'border-blue-600 bg-blue-50 text-slate-900 dark:border-blue-300 dark:bg-blue-950/50 dark:text-white'
                                                    : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-900'
                                            )}
                                        >
                                            <Icon className="h-4 w-4" />
                                            <span className="mt-2 text-xs font-semibold">{t.label}</span>
                                            <span className="mt-0.5 text-2xs text-slate-500">{t.desc}</span>
                                        </button>
                                    );
                                })}
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <Label>From Documents Library</Label>
                                    <Select
                                        value={documentId}
                                        onChange={(e) => {
                                            setUploadFile(null);
                                            setDocumentId(e.target.value);
                                        }}
                                        className="mt-1"
                                    >
                                        <option value="">— Select a document —</option>
                                        {documents.map((d) => (
                                            <option key={d.id} value={d.id}>
                                                {d.name} ({formatBytes(d.size_bytes)})
                                            </option>
                                        ))}
                                    </Select>
                                </div>
                                <div>
                                    <Label>Or Upload a File</Label>
                                    <div className="mt-1 flex items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950">
                                        <Upload className="h-4 w-4 text-amber-600" />
                                        <input
                                            type="file"
                                            accept=".pdf,.docx,.txt,.csv"
                                            onChange={(e) => {
                                                setUploadFile(e.target.files?.[0] || null);
                                                setDocumentId('');
                                            }}
                                            className="text-xs text-slate-600 file:mr-2 file:rounded file:border-0 file:bg-blue-600 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-white"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="flex justify-end">
                                <Button
                                    type="submit"
                                    disabled={processing || (!documentId && !uploadFile)}
                                    className="bg-blue-600 text-white hover:bg-blue-700"
                                >
                                    <Sparkles className="h-4 w-4" />
                                    {processing ? 'Analyzing...' : 'Run AI Analysis'}
                                </Button>
                            </div>
                        </form>
                    </CardContent>
                </Card>

                {/* Results & History Split */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <Card className="lg:col-span-4">
                        <CardHeader>
                            <CardTitle>Recent Analyses ({jobs.length})</CardTitle>
                        </CardHeader>
                        <CardContent className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
                            {jobs.length === 0 ? (
                                <p className="p-5 text-xs text-slate-500">No AI jobs run yet.</p>
                            ) : (
                                jobs.map((job) => (
                                    <button
                                        key={job.id}
                                        type="button"
                                        onClick={() => setSelectedJob(job)}
                                        className={cn(
                                            'flex w-full flex-col items-start px-4 py-3 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer',
                                            currentJob?.id === job.id && 'bg-amber-50/60 dark:bg-amber-950/30'
                                        )}
                                    >
                                        <div className="flex w-full items-center justify-between gap-2">
                                            <span className="truncate font-semibold text-slate-900 dark:text-white">
                                                {job.document?.name || 'Document'}
                                            </span>
                                            <Badge variant="amber">{job.job_type.replace('_', ' ')}</Badge>
                                        </div>
                                        <span className="mt-1 text-2xs text-slate-500">
                                            {job.classification} · {formatDateTime(job.created_at)}
                                        </span>
                                    </button>
                                ))
                            )}
                        </CardContent>
                    </Card>

                    <Card className="lg:col-span-8">
                        <CardHeader>
                            <CardTitle className="flex items-center justify-between">
                                <span>{currentJob ? currentJob.document?.name : 'Analysis Output'}</span>
                                {currentJob?.classification && <Badge variant="amber">{currentJob.classification}</Badge>}
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            {!currentJob ? (
                                <div className="flex flex-col items-center justify-center py-12 text-center text-xs text-slate-500">
                                    <FileText className="h-8 w-8 text-slate-300" />
                                    <p className="mt-2">Run an AI analysis above to inspect extracted insights.</p>
                                </div>
                            ) : (
                                <>
                                    {currentJob.summary && (
                                        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-900 dark:bg-amber-950/30">
                                            <div className="text-2xs font-semibold tracking-wider text-amber-700 uppercase dark:text-amber-300">
                                                Executive Summary
                                            </div>
                                            <p className="mt-1.5 text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                                                {currentJob.summary}
                                            </p>
                                        </div>
                                    )}

                                    {currentJob.structured_data && (
                                        <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                                            <div className="mb-2 text-2xs font-semibold tracking-wider text-slate-500 uppercase">
                                                Extracted Structured Data
                                            </div>
                                            <pre className="overflow-x-auto rounded-lg bg-slate-50 p-3 text-xs text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                                                {JSON.stringify(currentJob.structured_data, null, 2)}
                                            </pre>
                                        </div>
                                    )}

                                    {currentJob.extracted_text && (
                                        <div>
                                            <div className="mb-1.5 text-2xs font-semibold tracking-wider text-slate-500 uppercase">
                                                Extracted Raw Text ({currentJob.pages_processed} page(s))
                                            </div>
                                            <div className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-2xs text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                                                {currentJob.extracted_text}
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}
                        </CardContent>
                    </Card>
                </div>
            </div>
        </AppShellLayout>
    );
}
