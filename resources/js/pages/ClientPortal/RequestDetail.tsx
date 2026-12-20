import React, { useState } from 'react';
import { Head, Link, router } from '@inertiajs/react';
import {
    AlertTriangle,
    Bell,
    BellOff,
    Check,
    CheckCircle2,
    CheckSquare,
    ClipboardList,
    Clock,
    Download,
    ExternalLink,
    Eye,
    File,
    FileSpreadsheet,
    FileText,
    FolderOpen,
    Link2,
    RefreshCw,
    RotateCcw,
    Send,
    XCircle,
} from 'lucide-react';
import { ClientPortalLayout } from '@/layouts/ClientPortalLayout';
import {
    ActionMenu,
    Breadcrumb,
    MENU_DANGER_CLASS,
    MENU_ITEM_CLASS,
    MenuDivider,
    PageHeader,
    SummaryStrip,
    UnderlineTabs,
    daysLeftLabel,
    type UnderlineTab,
} from '@/components/PageSections';
import { Badge, Button, Card, Modal, Textarea } from '@/components/ui/primitives';
import { cn, formatBytes, formatDate, formatDateTime } from '@/lib/utils';
import {
    requestStatusLabel,
    requestStatusVariant,
    submissionStatusLabel,
    submissionStatusVariant,
} from './collectionStatus';

type DetailTab = 'documents' | 'form' | 'access';

interface ReviewRow {
    id: string;
    decision: string;
    notes: string | null;
    created_at: string;
    reviewer?: { name: string } | null;
}

interface SubmissionRow {
    id: string;
    version_number: number;
    status: string;
    submitted_at: string;
    document: {
        id: string;
        name: string;
        extension: string;
        size_bytes: number;
        folder_id: string | null;
    };
    reviews: ReviewRow[];
}

interface RequestItemRow {
    id: string;
    name: string;
    description: string | null;
    is_required: boolean;
    status: string;
    submissions: SubmissionRow[];
}

export default function RequestDetail({
    documentRequest,
}: {
    documentRequest: {
        id: string;
        title: string;
        description: string | null;
        status: string;
        due_date: string | null;
        reminder_enabled: boolean;
        client: { id: string; name: string; email: string; company_name?: string | null; documents_folder_id: string | null };
        items: RequestItemRow[];
        portal_form?: {
            id: string;
            name: string;
            description: string | null;
            fields: { id: string; field_key: string; label: string; type: string }[];
        } | null;
        form_submissions?: {
            id: string;
            submitted_by_name: string | null;
            submitted_by_email: string | null;
            submitted_at: string;
            responses: Record<string, unknown>;
        }[];
        access_tokens: { id: string; otp_required: boolean; expires_at: string | null; last_used_at: string | null }[];
    };
}) {
    const [activeTab, setActiveTab] = useState<DetailTab>('documents');
    const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
    const [reviewModal, setReviewModal] = useState<{
        submission: SubmissionRow;
        decision: 'rejected' | 'resubmission_required';
    } | null>(null);
    const [reviewNotes, setReviewNotes] = useState('');

    const approvedCount = documentRequest.items.filter((item) => item.status === 'approved').length;
    const totalCount = documentRequest.items.length;
    const progressPercent = totalCount > 0 ? Math.round((approvedCount / totalCount) * 100) : 0;
    const isClosed = ['completed', 'cancelled'].includes(documentRequest.status);
    const due = daysLeftLabel(documentRequest.due_date, isClosed);
    const activeToken = documentRequest.access_tokens[0] ?? null;
    const formResponses = documentRequest.form_submissions ?? [];
    const zipUrl = `/app/client-portal/requests/${documentRequest.id}/download-zip`;
    const tabs: UnderlineTab<DetailTab>[] = [
        { key: 'documents', label: 'Documents', count: totalCount },
        ...(documentRequest.portal_form
            ? [{ key: 'form' as const, label: 'Form responses', count: formResponses.length }]
            : []),
        { key: 'access', label: 'Client access' },
    ];

    const approveSubmission = (subId: string) => {
        router.post(`/app/client-portal/submissions/${subId}/review`, { decision: 'approved' }, { preserveScroll: true });
    };

    const submitRejection = (e: React.FormEvent) => {
        e.preventDefault();
        if (!reviewModal) {
            return;
        }
        router.post(
            `/app/client-portal/submissions/${reviewModal.submission.id}/review`,
            { decision: reviewModal.decision, notes: reviewNotes },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setReviewNotes('');
                    setReviewModal(null);
                },
            }
        );
    };

    const postRequestAction = (action: string) =>
        router.post(`/app/client-portal/requests/${documentRequest.id}/${action}`, {}, { preserveScroll: true });

    return (
        <ClientPortalLayout>
            <Head title={documentRequest.title} />

            <div className="page-body space-y-6">
                <Breadcrumb
                    items={[
                        { label: 'Document requests', href: '/app/client-portal/requests' },
                        { label: 'Request details' },
                    ]}
                />

                <PageHeader
                    icon={Send}
                    title={documentRequest.title}
                    badges={
                        <>
                            <Badge variant={requestStatusVariant(documentRequest.status)} className="text-xs">
                                {requestStatusLabel(documentRequest.status)}
                            </Badge>
                            {!isClosed && !documentRequest.reminder_enabled && (
                                <Badge variant="default" className="text-xs">
                                    Reminders paused
                                </Badge>
                            )}
                        </>
                    }
                    description={
                        <>
                            <Link
                                href={`/app/client-portal/clients/${documentRequest.client.id}`}
                                className="font-medium text-[#191823] hover:text-[#26065D] hover:underline dark:text-white"
                            >
                                {documentRequest.client.name}
                            </Link>
                            <span> · {documentRequest.client.email}</span>
                            {documentRequest.description && (
                                <span className="mt-1 block text-sm">{documentRequest.description}</span>
                            )}
                        </>
                    }
                    actions={
                        <>
                            {!isClosed ? (
                                <Button size="lg" onClick={() => postRequestAction('remind')}>
                                    <Bell className="h-4 w-4" />
                                    Send reminder
                                </Button>
                            ) : (
                                <a href={zipUrl}>
                                    <Button size="lg">
                                        <Download className="h-4 w-4" />
                                        Download all
                                    </Button>
                                </a>
                            )}
                            <ActionMenu label="More request actions" size="lg">
                                {(close) => (
                                    <>
                                        {!isClosed && (
                                            <a href={zipUrl} role="menuitem" className={MENU_ITEM_CLASS} onClick={close}>
                                                <Download className="h-4 w-4 text-[#5B5966]" />
                                                Download all as ZIP
                                            </a>
                                        )}
                                        {documentRequest.client.documents_folder_id && (
                                            <Link
                                                href={`/app/documents/files?folder=${documentRequest.client.documents_folder_id}`}
                                                role="menuitem"
                                                className={MENU_ITEM_CLASS}
                                            >
                                                <FolderOpen className="h-4 w-4 text-[#5B5966]" />
                                                View in Documents
                                            </Link>
                                        )}
                                        <button
                                            type="button"
                                            role="menuitem"
                                            className={MENU_ITEM_CLASS}
                                            onClick={() => {
                                                close();
                                                postRequestAction('portal-link');
                                            }}
                                        >
                                            <RefreshCw className="h-4 w-4 text-[#5B5966]" />
                                            Create new upload link
                                        </button>
                                        {!isClosed && (
                                            <>
                                                <button
                                                    type="button"
                                                    role="menuitem"
                                                    className={MENU_ITEM_CLASS}
                                                    onClick={() => {
                                                        close();
                                                        postRequestAction('toggle-reminders');
                                                    }}
                                                >
                                                    {documentRequest.reminder_enabled ? (
                                                        <BellOff className="h-4 w-4 text-[#5B5966]" />
                                                    ) : (
                                                        <Bell className="h-4 w-4 text-[#5B5966]" />
                                                    )}
                                                    {documentRequest.reminder_enabled
                                                        ? 'Pause automatic reminders'
                                                        : 'Turn on automatic reminders'}
                                                </button>
                                                <MenuDivider />
                                                <button
                                                    type="button"
                                                    role="menuitem"
                                                    className={MENU_DANGER_CLASS}
                                                    onClick={() => {
                                                        close();
                                                        setConfirmCancelOpen(true);
                                                    }}
                                                >
                                                    <XCircle className="h-4 w-4" />
                                                    Cancel request
                                                </button>
                                            </>
                                        )}
                                    </>
                                )}
                            </ActionMenu>
                        </>
                    }
                />

                {confirmCancelOpen && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-3 dark:border-red-900 dark:bg-red-950/50">
                        <div className="flex items-center gap-2 text-sm text-red-800 dark:text-red-200">
                            <AlertTriangle className="h-4 w-4 shrink-0" />
                            Cancel this request? The client can no longer upload and reminders stop.
                        </div>
                        <div className="flex items-center gap-2">
                            <Button size="sm" variant="outline" onClick={() => setConfirmCancelOpen(false)}>
                                Keep request
                            </Button>
                            <Button
                                size="sm"
                                variant="danger"
                                onClick={() => {
                                    setConfirmCancelOpen(false);
                                    router.post(`/app/client-portal/requests/${documentRequest.id}/cancel`);
                                }}
                            >
                                <XCircle className="h-3.5 w-3.5" />
                                Cancel request
                            </Button>
                        </div>
                    </div>
                )}

                <SummaryStrip
                    stats={[
                        {
                            label: 'Due date',
                            value: documentRequest.due_date ? formatDate(documentRequest.due_date) : 'Not set',
                            hint: due ? <span className={cn('font-medium', due.tone)}>{due.label}</span> : undefined,
                        },
                        {
                            label: 'Progress',
                            value: `${approvedCount} of ${totalCount}`,
                            hint: 'documents approved',
                        },
                        {
                            label: 'Client',
                            value: documentRequest.client.name,
                            hint: documentRequest.client.company_name || documentRequest.client.email,
                        },
                        {
                            label: 'Upload link',
                            value: activeToken ? 'Active' : 'None',
                            tone: activeToken ? 'text-emerald-600' : 'text-slate-400',
                            hint: activeToken
                                ? activeToken.last_used_at
                                    ? `Opened ${formatDateTime(activeToken.last_used_at)}`
                                    : 'Not opened yet'
                                : 'Create one to share',
                            onClick: () => setActiveTab('access'),
                        },
                    ]}
                />

                <UnderlineTabs tabs={tabs} active={activeTab} onSelect={setActiveTab} />

                {activeTab === 'documents' && (
                    <Card className="p-6">
                        <div className="space-y-1">
                            <h2 className="flex items-center gap-3 text-2xl font-bold text-[#191823] dark:text-white">
                                <CheckSquare className="h-6 w-6 text-[#26065D] dark:text-blue-300" />
                                Requested documents
                            </h2>
                            <p className="text-[15px] text-[#5B5966] dark:text-slate-400">
                                {totalCount > 0 ? `${approvedCount} of ${totalCount} approved` : 'No documents requested'}
                            </p>
                        </div>
                        {totalCount > 0 && (
                            <div
                                className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-[#ECEBF0] dark:bg-slate-800"
                                role="progressbar"
                                aria-label="Documents approved"
                                aria-valuenow={progressPercent}
                                aria-valuemin={0}
                                aria-valuemax={100}
                            >
                                <div className="h-full rounded-full bg-emerald-600" style={{ width: `${progressPercent}%` }} />
                            </div>
                        )}

                        <ul className="mt-5 divide-y divide-[#ECEBF0] border-y border-[#ECEBF0] dark:divide-slate-800 dark:border-slate-800">
                            {documentRequest.items.map((item) => (
                                <li key={item.id} className="space-y-3 py-4">
                                    <div className="flex items-start gap-4">
                                        <span
                                            className={cn(
                                                'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] border-2',
                                                item.status === 'approved'
                                                    ? 'border-[#26065D] bg-[#26065D] text-white dark:border-blue-400 dark:bg-blue-500'
                                                    : 'border-[#353342] bg-white dark:border-slate-500 dark:bg-slate-900'
                                            )}
                                            aria-hidden
                                        >
                                            {item.status === 'approved' && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <h3 className="text-[15px] font-semibold text-[#191823] wrap-anywhere dark:text-white">
                                                    {item.name}
                                                </h3>
                                                {!item.is_required && <span className="text-sm text-[#5B5966]">Optional</span>}
                                                <Badge variant={submissionStatusVariant(item.status)} className="ml-auto">
                                                    {submissionStatusLabel(item.status)}
                                                </Badge>
                                            </div>
                                            {item.description && (
                                                <p className="mt-0.5 text-sm text-[#5B5966] wrap-anywhere dark:text-slate-400">
                                                    {item.description}
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    {item.submissions.length === 0 ? (
                                        <p className="flex items-center gap-2 pl-9 text-sm text-[#5B5966] dark:text-slate-400">
                                            <Clock className="h-4 w-4" /> Waiting for the client to upload
                                        </p>
                                    ) : (
                                        <ul className="space-y-2 pl-9">
                                            {item.submissions.map((sub) => (
                                                <li
                                                    key={sub.id}
                                                    className="rounded-md border border-[#E3E1E8] bg-[#FBFAFC] p-3 dark:border-slate-700 dark:bg-slate-800/40"
                                                >
                                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                                        <div className="flex min-w-0 flex-[1_1_14rem] items-center gap-3">
                                                            <File className="h-5 w-5 shrink-0 text-[#353342] dark:text-slate-400" />
                                                            <div className="min-w-0">
                                                                <div className="flex flex-wrap items-center gap-2">
                                                                    <a
                                                                        href={`/app/documents/items/${sub.document.id}/view`}
                                                                        target="_blank"
                                                                        rel="noopener noreferrer"
                                                                        title={sub.document.name}
                                                                        className="truncate text-[15px] font-medium text-[#191823] hover:text-[#26065D] hover:underline dark:text-white"
                                                                    >
                                                                        {sub.document.name}
                                                                    </a>
                                                                    <span className="text-xs text-[#5B5966]">Version {sub.version_number}</span>
                                                                    {(item.submissions.length > 1 || sub.status !== item.status) && (
                                                                        <Badge variant={submissionStatusVariant(sub.status)}>
                                                                            {submissionStatusLabel(sub.status)}
                                                                        </Badge>
                                                                    )}
                                                                </div>
                                                                <div className="text-sm text-[#5B5966] dark:text-slate-400">
                                                                    {formatBytes(sub.document.size_bytes)} · Uploaded{' '}
                                                                    {formatDateTime(sub.submitted_at)}
                                                                </div>
                                                            </div>
                                                        </div>

                                                        <div className="ml-auto flex items-center gap-2">
                                                            {sub.status !== 'approved' && (
                                                                <Button size="sm" onClick={() => approveSubmission(sub.id)}>
                                                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                                                    Approve
                                                                </Button>
                                                            )}
                                                            <ActionMenu label={`Actions for ${sub.document.name}`}>
                                                                {(close) => (
                                                                    <>
                                                                        <a
                                                                            href={`/app/documents/items/${sub.document.id}/view`}
                                                                            target="_blank"
                                                                            rel="noopener noreferrer"
                                                                            role="menuitem"
                                                                            className={MENU_ITEM_CLASS}
                                                                            onClick={close}
                                                                        >
                                                                            <Eye className="h-4 w-4 text-[#5B5966]" />
                                                                            Open file
                                                                        </a>
                                                                        <a
                                                                            href={`/app/documents/items/${sub.document.id}/download`}
                                                                            role="menuitem"
                                                                            className={MENU_ITEM_CLASS}
                                                                            onClick={close}
                                                                        >
                                                                            <Download className="h-4 w-4 text-[#5B5966]" />
                                                                            Download
                                                                        </a>
                                                                        <Link
                                                                            href={
                                                                                sub.document.folder_id
                                                                                    ? `/app/documents/files?folder=${sub.document.folder_id}`
                                                                                    : '/app/documents/files'
                                                                            }
                                                                            role="menuitem"
                                                                            className={MENU_ITEM_CLASS}
                                                                        >
                                                                            <ExternalLink className="h-4 w-4 text-[#5B5966]" />
                                                                            View in Documents
                                                                        </Link>
                                                                        {sub.status !== 'approved' && (
                                                                            <>
                                                                                <MenuDivider />
                                                                                <button
                                                                                    type="button"
                                                                                    role="menuitem"
                                                                                    className={MENU_ITEM_CLASS}
                                                                                    onClick={() => {
                                                                                        close();
                                                                                        setReviewModal({
                                                                                            submission: sub,
                                                                                            decision: 'resubmission_required',
                                                                                        });
                                                                                    }}
                                                                                >
                                                                                    <RotateCcw className="h-4 w-4 text-[#5B5966]" />
                                                                                    Ask to upload again
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    role="menuitem"
                                                                                    className={MENU_DANGER_CLASS}
                                                                                    onClick={() => {
                                                                                        close();
                                                                                        setReviewModal({ submission: sub, decision: 'rejected' });
                                                                                    }}
                                                                                >
                                                                                    <XCircle className="h-4 w-4" />
                                                                                    Reject
                                                                                </button>
                                                                            </>
                                                                        )}
                                                                    </>
                                                                )}
                                                            </ActionMenu>
                                                        </div>
                                                    </div>

                                                    {sub.reviews.length > 0 && (
                                                        <ul className="mt-3 space-y-1.5 border-t border-[#E3E1E8] pt-3 text-sm text-[#5B5966] wrap-anywhere dark:border-slate-700 dark:text-slate-400">
                                                            {sub.reviews.map((rev) => (
                                                                <li key={rev.id}>
                                                                    <span className="font-semibold text-[#191823] dark:text-slate-200">
                                                                        {submissionStatusLabel(rev.decision)}
                                                                    </span>{' '}
                                                                    by {rev.reviewer?.name || 'Reviewer'} on {formatDateTime(rev.created_at)}
                                                                    {rev.notes ? `: "${rev.notes}"` : ''}
                                                                </li>
                                                            ))}
                                                        </ul>
                                                    )}
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </Card>
                )}

                {activeTab === 'form' && documentRequest.portal_form && (
                    <Card className="p-6">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1">
                                <h2 className="flex items-center gap-3 text-2xl font-bold text-[#191823] dark:text-white">
                                    <ClipboardList className="h-6 w-6 text-[#26065D] dark:text-blue-300" />
                                    {documentRequest.portal_form.name}
                                </h2>
                                {documentRequest.portal_form.description && (
                                    <p className="text-[15px] text-[#5B5966] dark:text-slate-400">
                                        {documentRequest.portal_form.description}
                                    </p>
                                )}
                            </div>
                            <Link
                                href={`/app/forms/${documentRequest.portal_form.id}/edit`}
                                className="inline-flex items-center gap-1.5 text-[15px] font-medium text-[#26065D] hover:underline dark:text-blue-300"
                            >
                                Open in form builder <ExternalLink className="h-3.5 w-3.5" />
                            </Link>
                        </div>

                        {formResponses.length === 0 ? (
                            <p className="mt-5 text-sm text-[#5B5966] dark:text-slate-400">
                                Waiting for the client to fill in the form.
                            </p>
                        ) : (
                            <div className="mt-5 divide-y divide-[#ECEBF0] border-t border-[#ECEBF0] dark:divide-slate-800 dark:border-slate-800">
                                {formResponses.map((sub) => (
                                    <div key={sub.id} className="py-5">
                                        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                                            <div>
                                                <p className="text-[15px] font-semibold text-[#191823] wrap-anywhere dark:text-white">
                                                    Submitted by {sub.submitted_by_name ?? 'Client'}
                                                </p>
                                                <p className="text-sm text-[#5B5966]">{formatDateTime(sub.submitted_at)}</p>
                                            </div>
                                            <div className="flex items-center gap-4 text-[15px]">
                                                <a
                                                    href={`/app/forms/submissions/${sub.id}/export?format=xlsx`}
                                                    className="inline-flex items-center gap-1.5 font-medium text-[#26065D] hover:underline dark:text-blue-300"
                                                >
                                                    <FileSpreadsheet className="h-4 w-4" />
                                                    Export to Excel
                                                </a>
                                                <Link
                                                    href={`/app/forms/submissions/${sub.id}`}
                                                    className="font-medium text-[#26065D] hover:underline dark:text-blue-300"
                                                >
                                                    View details
                                                </Link>
                                            </div>
                                        </div>

                                        <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                                            {Object.entries(sub.responses ?? {}).map(([key, val]) => {
                                                const fieldMeta = documentRequest.portal_form?.fields.find((f) => f.field_key === key);
                                                return (
                                                    <div key={key} className="min-w-0 text-sm wrap-anywhere">
                                                        <dt className="text-[#5B5966] dark:text-slate-400">{fieldMeta?.label ?? key}</dt>
                                                        <dd className="mt-0.5 text-[15px] font-medium text-[#191823] dark:text-slate-100">
                                                            {renderResponseValue(val)}
                                                        </dd>
                                                    </div>
                                                );
                                            })}
                                        </dl>
                                    </div>
                                ))}
                            </div>
                        )}
                    </Card>
                )}

                {activeTab === 'access' && (
                    <Card className="p-6">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1">
                                <h2 className="flex items-center gap-3 text-2xl font-bold text-[#191823] dark:text-white">
                                    <Link2 className="h-6 w-6 text-[#26065D] dark:text-blue-300" />
                                    Client upload link
                                </h2>
                                <p className="text-[15px] text-[#5B5966] dark:text-slate-400">
                                    The secure link your client uses to upload. Creating a new link turns off the old one.
                                </p>
                            </div>
                            <Button variant="outline" onClick={() => postRequestAction('portal-link')}>
                                <RefreshCw className="h-4 w-4" />
                                Create new link
                            </Button>
                        </div>

                        {documentRequest.access_tokens.length === 0 ? (
                            <p className="mt-5 text-sm text-[#5B5966] dark:text-slate-400">
                                No active link. Create one to give your client access.
                            </p>
                        ) : (
                            <ul className="mt-5 divide-y divide-[#ECEBF0] border-y border-[#ECEBF0] dark:divide-slate-800 dark:border-slate-800">
                                {documentRequest.access_tokens.map((token) => (
                                    <li key={token.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                                        <div>
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="text-[15px] font-semibold text-[#191823] dark:text-white">
                                                    Active link
                                                </span>
                                                {token.otp_required && <Badge variant="default">Email code required</Badge>}
                                            </div>
                                            <p className="text-sm text-[#5B5966] dark:text-slate-400">
                                                {token.expires_at ? `Expires ${formatDate(token.expires_at)}` : 'Does not expire'}
                                                {token.last_used_at
                                                    ? ` · Last opened ${formatDateTime(token.last_used_at)}`
                                                    : ' · Not opened yet'}
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                router.delete(`/app/client-portal/tokens/${token.id}`, { preserveScroll: true })
                                            }
                                            className="text-[15px] font-medium text-red-600 hover:underline cursor-pointer"
                                        >
                                            Turn off link
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Card>
                )}
            </div>

            <Modal
                open={!!reviewModal}
                onClose={() => setReviewModal(null)}
                title={reviewModal?.decision === 'rejected' ? 'Reject this file' : 'Ask the client to upload again'}
                description="Tell the client what was wrong so they know what to upload."
            >
                <form onSubmit={submitRejection} className="space-y-4">
                    <Textarea
                        value={reviewNotes}
                        onChange={(e) => setReviewNotes(e.target.value)}
                        placeholder="e.g., Please upload a clearer copy of your Emirates ID showing both sides."
                        required
                        rows={4}
                        aria-label="Message to the client"
                    />
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setReviewModal(null)}>
                            Cancel
                        </Button>
                        <Button type="submit" variant="danger">
                            {reviewModal?.decision === 'rejected' ? 'Reject and notify client' : 'Send back to client'}
                        </Button>
                    </div>
                </form>
            </Modal>
        </ClientPortalLayout>
    );
}

function renderResponseValue(val: unknown): React.ReactNode {
    if (Array.isArray(val)) {
        if (val.length === 0) {
            return <span className="text-[#767483]">—</span>;
        }
        return (
            <span className="flex flex-wrap gap-1.5">
                {val.map((entry, idx) =>
                    typeof entry === 'object' && entry !== null && 'document_id' in entry ? (
                        <a
                            key={idx}
                            href={`/app/documents/items/${String((entry as { document_id: string }).document_id)}/view`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex max-w-full items-center gap-1.5 text-[#26065D] hover:underline dark:text-blue-300"
                        >
                            <FileText className="h-3.5 w-3.5" />
                            {String((entry as { name: string }).name)}
                        </a>
                    ) : (
                        <span key={idx}>{String(entry)}</span>
                    )
                )}
            </span>
        );
    }
    if (typeof val === 'boolean') {
        return val ? 'Yes' : 'No';
    }
    return String(val === '' || val == null ? '—' : val);
}
