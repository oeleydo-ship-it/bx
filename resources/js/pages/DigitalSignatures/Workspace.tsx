import React, { useMemo, useState } from "react";
import { Head, Link, router, usePage } from "@inertiajs/react";
import {
    Ban,
    CheckCircle2,
    ChevronDown,
    ChevronRight,
    Clock,
    Download,
    ExternalLink,
    Eye,
    FileText,
    Link2,
    PenTool,
    Search,
    Send,
    XCircle,
} from "lucide-react";
import { AppShellLayout } from "@/layouts/AppShellLayout";
import { Button, Card, EmptyState, Input } from "@/components/ui/primitives";
import { useCan } from "@/lib/permissions";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import type { PageProps } from "@/types";

interface SignerRow {
    id: string;
    name: string;
    email: string;
    role: string;
    status: string;
    signature_type?: string | null;
    display_name?: string | null;
    signed_at: string | null;
}

interface SigRequestRow {
    id: string;
    title: string;
    status: string;
    created_at: string;
    updated_at: string;
    completed_at: string | null;
    document?: { id: string; name: string } | null;
    signed_document?: {
        id: string;
        name: string;
        folder_id: string | null;
    } | null;
    signers: SignerRow[];
    audit_events: {
        id: string;
        event: string;
        actor_name: string | null;
        created_at: string;
    }[];
}

interface Stats {
    total: number;
    pending: number;
    completed: number;
    declined: number;
    voided: number;
}

const STATUS_META: Record<
    string,
    { label: string; icon: typeof Clock; className: string }
> = {
    sent: {
        label: "Awaiting signature",
        icon: Clock,
        className: "text-amber-700 dark:text-amber-300",
    },
    partially_signed: {
        label: "Awaiting signature",
        icon: Clock,
        className: "text-amber-700 dark:text-amber-300",
    },
    completed: {
        label: "Completed",
        icon: CheckCircle2,
        className: "text-emerald-700 dark:text-emerald-300",
    },
    declined: {
        label: "Declined",
        icon: XCircle,
        className: "text-red-700 dark:text-red-300",
    },
    voided: { label: "Voided", icon: Ban, className: "text-slate-500" },
};

const SIGNER_STATUS_LABEL: Record<string, string> = {
    pending: "Not opened",
    viewed: "Viewed",
    signed: "Signed",
    declined: "Declined",
};

const SIGNATURE_TYPE_LABEL: Record<string, string> = {
    drawn: "Drawn signature",
    typed: "Typed signature",
    uploaded: "Uploaded signature",
};

const EVENT_LABEL: Record<string, string> = {
    "request.created": "Request sent",
    "request.completed": "All recipients signed",
    "request.voided": "Request voided",
    "signer.viewed": "Opened the document",
    "signer.signed": "Signed",
    "signer.declined": "Declined to sign",
    "signer.link_generated": "New signing link created",
};

function initials(name: string): string {
    return (
        name
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part[0]?.toUpperCase())
            .join("") || "?"
    );
}

function isAwaiting(status: string): boolean {
    return status === "sent" || status === "partially_signed";
}

export default function DigitalSignaturesWorkspace({
    requests,
    stats,
}: {
    requests: SigRequestRow[];
    stats: Stats;
}) {
    const { url } = usePage<PageProps>();
    const can = useCan();
    const canSend = can("signatures.send");
    const canVoid = can("signatures.void");
    const statusFilter =
        new URLSearchParams(url.split("?")[1]).get("status") ?? "";

    const [search, setSearch] = useState("");
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [voidConfirmId, setVoidConfirmId] = useState<string | null>(null);

    const visibleRequests = useMemo(() => {
        const needle = search.trim().toLowerCase();

        return requests.filter((request) => {
            const statusMatches =
                !statusFilter ||
                (statusFilter === "pending"
                    ? isAwaiting(request.status)
                    : request.status === statusFilter);
            if (!statusMatches) return false;
            if (!needle) return true;

            return [
                request.title,
                request.document?.name ?? "",
                ...request.signers.flatMap((s) => [s.name, s.email]),
            ].some((value) => value.toLowerCase().includes(needle));
        });
    }, [requests, statusFilter, search]);

    const tabs = [
        { key: "", label: "All", count: stats.total },
        { key: "pending", label: "Awaiting signature", count: stats.pending },
        { key: "completed", label: "Completed", count: stats.completed },
        { key: "declined", label: "Declined", count: stats.declined },
        { key: "voided", label: "Voided", count: stats.voided },
    ];

    const generateLink = (request: SigRequestRow, signer: SignerRow) => {
        router.post(
            `/app/digital-signatures/${request.id}/signers/${signer.id}/link`,
            {},
            { preserveScroll: true, preserveState: true },
        );
    };

    return (
        <AppShellLayout activeAppKey="digital-signatures">
            <Head title="Digital Signatures" />

            <div className="page-body space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                            Digital Signatures
                        </h1>
                        <p className="mt-1 text-sm text-slate-500">
                            Track every envelope you have sent for signature and
                            download completed documents.
                        </p>
                    </div>
                    {canSend && (
                        <Link href="/app/digital-signatures/create">
                            <Button>
                                <Send className="h-4 w-4" /> New Signature
                                Request
                            </Button>
                        </Link>
                    )}
                </div>

                <Card>
                    {/* Status tabs + search */}
                    <div className="flex flex-wrap items-end justify-between gap-3 border-b border-card-rule px-4 dark:border-slate-700">
                        <nav
                            className="-mb-px flex gap-6 overflow-x-auto"
                            aria-label="Filter by status"
                        >
                            {tabs.map((tab) => {
                                const isActive = statusFilter === tab.key;
                                return (
                                    <Link
                                        key={tab.key || "all"}
                                        href={
                                            tab.key
                                                ? `/app/digital-signatures?status=${tab.key}`
                                                : "/app/digital-signatures"
                                        }
                                        preserveScroll
                                        className={cn(
                                            "inline-flex items-center gap-2 border-b-[3px] py-4 text-sm whitespace-nowrap no-underline",
                                            isActive
                                                ? "border-slate-900 font-semibold text-slate-900 dark:border-white dark:text-white"
                                                : "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white",
                                        )}
                                    >
                                        {tab.label}
                                        <span
                                            className={cn(
                                                "rounded-full px-2 py-0.5 text-2xs font-semibold",
                                                isActive
                                                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                                                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
                                            )}
                                        >
                                            {tab.count}
                                        </span>
                                    </Link>
                                );
                            })}
                        </nav>
                        <div className="relative w-full py-3 sm:w-72">
                            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <Input
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Search title, document or recipient"
                                aria-label="Search signature requests"
                                className="pl-9"
                            />
                        </div>
                    </div>

                    {requests.length === 0 ? (
                        <div className="p-6">
                            <EmptyState
                                icon={PenTool}
                                title="No signature requests yet"
                                description="Send your first PDF contract or agreement for electronic signature."
                                action={
                                    canSend ? (
                                        <Link href="/app/digital-signatures/create">
                                            <Button>
                                                <Send className="h-4 w-4" /> New
                                                Signature Request
                                            </Button>
                                        </Link>
                                    ) : undefined
                                }
                            />
                        </div>
                    ) : visibleRequests.length === 0 ? (
                        <div className="p-6">
                            <EmptyState
                                icon={Search}
                                title="No matching requests"
                                description={
                                    search
                                        ? "Try a different search, or choose another status tab."
                                        : "There are no requests with this status yet."
                                }
                            />
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[860px] text-left text-sm">
                                <thead className="border-b border-card-rule text-xs text-slate-500 dark:border-slate-700">
                                    <tr>
                                        <th className="w-10 px-4 py-3" />
                                        <th className="px-4 py-3 font-semibold">
                                            Subject
                                        </th>
                                        <th className="px-4 py-3 font-semibold">
                                            Status
                                        </th>
                                        <th className="px-4 py-3 font-semibold">
                                            Recipients
                                        </th>
                                        <th className="px-4 py-3 font-semibold">
                                            Last change
                                        </th>
                                        <th className="px-4 py-3 text-right font-semibold">
                                            <span className="sr-only">
                                                Actions
                                            </span>
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visibleRequests.map((req) => {
                                        const meta =
                                            STATUS_META[req.status] ??
                                            STATUS_META.sent;
                                        const signedCount = req.signers.filter(
                                            (s) => s.status === "signed",
                                        ).length;
                                        const isExpanded =
                                            expandedId === req.id;
                                        const firstRecipient = req.signers[0];

                                        return (
                                            <React.Fragment key={req.id}>
                                                <tr
                                                    onClick={() =>
                                                        setExpandedId(
                                                            isExpanded
                                                                ? null
                                                                : req.id,
                                                        )
                                                    }
                                                    className={cn(
                                                        "cursor-pointer border-b border-slate-200 align-middle transition-colors dark:border-slate-800",
                                                        isExpanded
                                                            ? "bg-slate-50 dark:bg-slate-800/40"
                                                            : "hover:bg-slate-50 dark:hover:bg-slate-800/30",
                                                    )}
                                                >
                                                    <td className="px-4 py-4 text-slate-500">
                                                        <button
                                                            type="button"
                                                            aria-expanded={
                                                                isExpanded
                                                            }
                                                            aria-label={
                                                                isExpanded
                                                                    ? "Hide details"
                                                                    : "Show details"
                                                            }
                                                            className="rounded p-0.5 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                                                        >
                                                            {isExpanded ? (
                                                                <ChevronDown className="h-4 w-4" />
                                                            ) : (
                                                                <ChevronRight className="h-4 w-4" />
                                                            )}
                                                        </button>
                                                    </td>
                                                    <td className="max-w-[360px] px-4 py-4">
                                                        <div className="truncate font-semibold text-slate-900 dark:text-white">
                                                            {req.title}
                                                        </div>
                                                        <div className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                                                            <FileText className="h-3.5 w-3.5 shrink-0" />
                                                            <span className="truncate">
                                                                {req.document
                                                                    ?.name ??
                                                                    "Document removed"}
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-4">
                                                        <div
                                                            className={cn(
                                                                "flex items-center gap-1.5 font-medium",
                                                                meta.className,
                                                            )}
                                                        >
                                                            <meta.icon className="h-4 w-4 shrink-0" />
                                                            {meta.label}
                                                        </div>
                                                        <div className="mt-0.5 text-xs text-slate-500">
                                                            {signedCount} of{" "}
                                                            {req.signers.length}{" "}
                                                            signed
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-4">
                                                        <div className="flex items-center gap-2.5">
                                                            <div className="flex -space-x-2">
                                                                {req.signers
                                                                    .slice(0, 3)
                                                                    .map(
                                                                        (s) => (
                                                                            <span
                                                                                key={
                                                                                    s.id
                                                                                }
                                                                                title={`${s.name} · ${SIGNER_STATUS_LABEL[s.status] ?? s.status}`}
                                                                                className={cn(
                                                                                    "flex h-8 w-8 items-center justify-center rounded-full text-2xs font-bold ring-2 ring-white dark:ring-slate-900",
                                                                                    s.status ===
                                                                                        "signed"
                                                                                        ? "bg-emerald-100 text-emerald-800"
                                                                                        : s.status ===
                                                                                            "declined"
                                                                                          ? "bg-red-100 text-red-800"
                                                                                          : "bg-slate-200 text-slate-700",
                                                                                )}
                                                                            >
                                                                                {initials(
                                                                                    s.name,
                                                                                )}
                                                                            </span>
                                                                        ),
                                                                    )}
                                                                {req.signers
                                                                    .length >
                                                                    3 && (
                                                                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-2xs font-bold text-slate-600 ring-2 ring-white dark:ring-slate-900">
                                                                        +
                                                                        {req
                                                                            .signers
                                                                            .length -
                                                                            3}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            {firstRecipient && (
                                                                <div className="min-w-0 text-xs">
                                                                    <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                                                                        {firstRecipient.display_name ||
                                                                            firstRecipient.name}
                                                                        {req
                                                                            .signers
                                                                            .length >
                                                                            1 && (
                                                                            <span className="font-normal text-slate-500">
                                                                                {" "}
                                                                                +
                                                                                {req
                                                                                    .signers
                                                                                    .length -
                                                                                    1}{" "}
                                                                                more
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                    <div className="truncate text-slate-500">
                                                                        {
                                                                            firstRecipient.email
                                                                        }
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-4 text-xs">
                                                        <div className="text-slate-800 dark:text-slate-200">
                                                            {formatDateTime(
                                                                req.completed_at ??
                                                                    req.updated_at,
                                                            )}
                                                        </div>
                                                        <div className="mt-0.5 text-slate-500">
                                                            Sent{" "}
                                                            {formatDate(
                                                                req.created_at,
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td
                                                        className="px-4 py-4 text-right"
                                                        onClick={(e) =>
                                                            e.stopPropagation()
                                                        }
                                                    >
                                                        {req.signed_document ? (
                                                            <a
                                                                href={`/app/documents/items/${req.signed_document.id}/download`}
                                                            >
                                                                <Button size="xs">
                                                                    <Download className="h-3.5 w-3.5" />{" "}
                                                                    Download
                                                                </Button>
                                                            </a>
                                                        ) : (
                                                            <Button
                                                                size="xs"
                                                                variant="outline"
                                                                onClick={() =>
                                                                    setExpandedId(
                                                                        isExpanded
                                                                            ? null
                                                                            : req.id,
                                                                    )
                                                                }
                                                            >
                                                                {isAwaiting(
                                                                    req.status,
                                                                )
                                                                    ? "Manage"
                                                                    : "Details"}
                                                            </Button>
                                                        )}
                                                    </td>
                                                </tr>

                                                {isExpanded && (
                                                    <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40">
                                                        <td />
                                                        <td
                                                            colSpan={5}
                                                            className="px-4 pt-1 pb-6"
                                                        >
                                                            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
                                                                {/* Recipients */}
                                                                <div>
                                                                    <h4 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                                                                        Recipients
                                                                    </h4>
                                                                    <div className="divide-y divide-slate-200 rounded-xs border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                                                                        {req.signers.map(
                                                                            (
                                                                                s,
                                                                                idx,
                                                                            ) => (
                                                                                <div
                                                                                    key={
                                                                                        s.id
                                                                                    }
                                                                                    className="flex flex-wrap items-center gap-3 px-4 py-3"
                                                                                >
                                                                                    <span className="w-5 text-xs font-semibold text-slate-400">
                                                                                        {idx +
                                                                                            1}
                                                                                    </span>
                                                                                    <div className="min-w-0 flex-1">
                                                                                        <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                                                                                            {s.display_name ||
                                                                                                s.name}
                                                                                        </div>
                                                                                        <div className="truncate text-xs text-slate-500">
                                                                                            {
                                                                                                s.email
                                                                                            }{" "}
                                                                                            ·{" "}
                                                                                            {
                                                                                                s.role
                                                                                            }
                                                                                        </div>
                                                                                    </div>
                                                                                    <div className="text-right text-xs">
                                                                                        <div
                                                                                            className={cn(
                                                                                                "font-medium",
                                                                                                s.status ===
                                                                                                    "signed"
                                                                                                    ? "text-emerald-700"
                                                                                                    : s.status ===
                                                                                                        "declined"
                                                                                                      ? "text-red-700"
                                                                                                      : "text-slate-600 dark:text-slate-300",
                                                                                            )}
                                                                                        >
                                                                                            {SIGNER_STATUS_LABEL[
                                                                                                s
                                                                                                    .status
                                                                                            ] ??
                                                                                                s.status}
                                                                                        </div>
                                                                                        {s.signed_at && (
                                                                                            <div className="text-slate-500">
                                                                                                {formatDateTime(
                                                                                                    s.signed_at,
                                                                                                )}
                                                                                                {s.signature_type &&
                                                                                                    ` · ${SIGNATURE_TYPE_LABEL[s.signature_type] ?? s.signature_type}`}
                                                                                            </div>
                                                                                        )}
                                                                                    </div>
                                                                                    {canSend &&
                                                                                        isAwaiting(
                                                                                            req.status,
                                                                                        ) &&
                                                                                        s.status !==
                                                                                            "signed" && (
                                                                                            <Button
                                                                                                type="button"
                                                                                                size="xs"
                                                                                                variant="outline"
                                                                                                title="Create a new signing link for this recipient"
                                                                                                onClick={() =>
                                                                                                    generateLink(
                                                                                                        req,
                                                                                                        s,
                                                                                                    )
                                                                                                }
                                                                                            >
                                                                                                <Link2 className="h-3.5 w-3.5" />{" "}
                                                                                                Get
                                                                                                link
                                                                                            </Button>
                                                                                        )}
                                                                                </div>
                                                                            ),
                                                                        )}
                                                                    </div>

                                                                    <div className="mt-4 flex flex-wrap items-center gap-2">
                                                                        {req.signed_document && (
                                                                            <>
                                                                                <a
                                                                                    href={`/app/documents/items/${req.signed_document.id}/preview`}
                                                                                    target="_blank"
                                                                                    rel="noreferrer"
                                                                                >
                                                                                    <Button
                                                                                        size="xs"
                                                                                        variant="outline"
                                                                                    >
                                                                                        <Eye className="h-3.5 w-3.5" />{" "}
                                                                                        Preview
                                                                                        signed
                                                                                        PDF
                                                                                    </Button>
                                                                                </a>
                                                                                <Link
                                                                                    href={
                                                                                        req
                                                                                            .signed_document
                                                                                            .folder_id
                                                                                            ? `/app/documents/files?folder=${req.signed_document.folder_id}`
                                                                                            : "/app/documents/files"
                                                                                    }
                                                                                >
                                                                                    <Button
                                                                                        size="xs"
                                                                                        variant="outline"
                                                                                    >
                                                                                        <ExternalLink className="h-3.5 w-3.5" />{" "}
                                                                                        View
                                                                                        in
                                                                                        Documents
                                                                                    </Button>
                                                                                </Link>
                                                                            </>
                                                                        )}
                                                                        {canVoid &&
                                                                            isAwaiting(
                                                                                req.status,
                                                                            ) &&
                                                                            (voidConfirmId ===
                                                                            req.id ? (
                                                                                <span className="inline-flex flex-wrap items-center gap-2 text-xs">
                                                                                    <span className="font-medium text-red-700">
                                                                                        Void
                                                                                        this
                                                                                        envelope?
                                                                                        Recipients
                                                                                        will
                                                                                        no
                                                                                        longer
                                                                                        be
                                                                                        able
                                                                                        to
                                                                                        sign.
                                                                                    </span>
                                                                                    <Button
                                                                                        size="xs"
                                                                                        variant="danger"
                                                                                        onClick={() => {
                                                                                            router.post(
                                                                                                `/app/digital-signatures/${req.id}/void`,
                                                                                                {},
                                                                                                {
                                                                                                    preserveScroll: true,
                                                                                                },
                                                                                            );
                                                                                            setVoidConfirmId(
                                                                                                null,
                                                                                            );
                                                                                        }}
                                                                                    >
                                                                                        Void
                                                                                    </Button>
                                                                                    <Button
                                                                                        size="xs"
                                                                                        variant="outline"
                                                                                        onClick={() =>
                                                                                            setVoidConfirmId(
                                                                                                null,
                                                                                            )
                                                                                        }
                                                                                    >
                                                                                        Keep
                                                                                    </Button>
                                                                                </span>
                                                                            ) : (
                                                                                <Button
                                                                                    size="xs"
                                                                                    variant="outline"
                                                                                    className="text-red-700"
                                                                                    onClick={() =>
                                                                                        setVoidConfirmId(
                                                                                            req.id,
                                                                                        )
                                                                                    }
                                                                                >
                                                                                    <Ban className="h-3.5 w-3.5" />{" "}
                                                                                    Void
                                                                                    envelope
                                                                                </Button>
                                                                            ))}
                                                                    </div>
                                                                </div>

                                                                {/* Activity */}
                                                                <div>
                                                                    <h4 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                                                                        Recent
                                                                        activity
                                                                    </h4>
                                                                    {req
                                                                        .audit_events
                                                                        .length ===
                                                                    0 ? (
                                                                        <p className="text-xs text-slate-500">
                                                                            No
                                                                            activity
                                                                            recorded
                                                                            yet.
                                                                        </p>
                                                                    ) : (
                                                                        <ol className="relative space-y-3 border-l border-slate-300 pl-4 dark:border-slate-700">
                                                                            {req.audit_events.map(
                                                                                (
                                                                                    ev,
                                                                                ) => (
                                                                                    <li
                                                                                        key={
                                                                                            ev.id
                                                                                        }
                                                                                        className="relative text-xs"
                                                                                    >
                                                                                        <span className="absolute top-1 -left-[21px] h-2.5 w-2.5 rounded-full border-2 border-white bg-slate-400 dark:border-slate-900" />
                                                                                        <div className="font-medium text-slate-800 dark:text-slate-200">
                                                                                            {EVENT_LABEL[
                                                                                                ev
                                                                                                    .event
                                                                                            ] ??
                                                                                                ev.event}
                                                                                            {ev.actor_name && (
                                                                                                <span className="font-normal text-slate-500">
                                                                                                    {" "}
                                                                                                    ·{" "}
                                                                                                    {
                                                                                                        ev.actor_name
                                                                                                    }
                                                                                                </span>
                                                                                            )}
                                                                                        </div>
                                                                                        <div className="text-slate-500">
                                                                                            {formatDateTime(
                                                                                                ev.created_at,
                                                                                            )}
                                                                                        </div>
                                                                                    </li>
                                                                                ),
                                                                            )}
                                                                        </ol>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                )}
                                            </React.Fragment>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </Card>
            </div>
        </AppShellLayout>
    );
}
