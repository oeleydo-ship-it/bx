import React, { useEffect, useMemo, useRef, useState } from "react";
import { Head, Link, router, useForm } from "@inertiajs/react";
import {
    AlertTriangle,
    Ban,
    BellRing,
    CheckCircle2,
    Check,
    CheckSquare,
    Cloud,
    Download,
    ExternalLink,
    Eye,
    File,
    FileText,
    FolderOpen,
    Hash,
    Link2,
    Maximize2,
    Minimize2,
    MoreHorizontal,
    Pencil,
    Plus,
    RefreshCw,
    RotateCcw,
    Send,
    Sparkles,
    Star,
    Trash2,
    Upload,
    X,
} from "lucide-react";
import { AppShellLayout } from "@/layouts/AppShellLayout";
import {
    Badge,
    Button,
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
    Input,
    Label,
    Select,
    Textarea,
} from "@/components/ui/primitives";
import { useCan } from "@/lib/permissions";
import {
    cn,
    formatBytes,
    formatCurrency,
    formatDate,
    formatDateTime,
} from "@/lib/utils";
import {
    timeInUse,
    startedOnLabel,
    ALERT_DAY_OPTIONS,
    CATEGORY_LABELS,
    CURRENCIES,
    DOCUMENT_CATEGORIES,
    DOCUMENT_ROLE_LABELS,
    DOCUMENT_ROLE_OPTIONS,
    PRIORITY_OPTIONS,
    SAAS_CATEGORIES,
    STATUS_LABELS,
    WORKFLOW_STATUS_OPTIONS,
    priorityBadgeVariant,
    statusBadgeVariant,
    type ChecklistItem,
    type OrgMemberOption,
    type ReminderFileAttachment,
    type ReminderPriority,
    type ReminderRow,
    type WorkflowStatus,
} from "./constants";

type DetailTab = "overview" | "documents" | "activity" | "settings";

const DEFAULT_DOCUMENT_CHECKLIST = [
    "Review current document & renewal requirements",
    "Request updated quote or fee voucher from authority",
    "Obtain internal approval & complete payment",
    "Upload newly renewed license / certificate file",
];

const DEFAULT_SAAS_CHECKLIST = [
    "Audit active seat usage & license utilization",
    "Review renewal pricing & notice window terms",
    "Confirm budget approval with department owner",
    "Upload renewal invoice / receipt & verify next billing date",
];

export default function RenewalReminderShow({
    reminder,
    documents,
    clients,
    members,
}: {
    reminder: ReminderRow;
    documents: {
        id: string;
        name: string;
        extension: string;
        size_bytes: number;
        mime_type: string;
    }[];
    clients: { id: string; name: string }[];
    members: OrgMemberOption[];
}) {
    const files = useMemo(() => reminder.files ?? [], [reminder.files]);
    const noteEntries = useMemo(
        () => reminder.note_entries ?? [],
        [reminder.note_entries],
    );
    const logs = useMemo(() => reminder.logs ?? [], [reminder.logs]);

    // Read initial query parameters (?tab=documents|activity|settings, ?panel=renew) for deep links
    const initialParams = useMemo((): { tab: DetailTab; renew: boolean } => {
        if (typeof window === "undefined") {
            return { tab: "overview", renew: false };
        }
        const params = new URLSearchParams(window.location.search);
        const requested = params.get("tab");
        const tab: DetailTab =
            requested === "edit" || requested === "settings"
                ? "settings"
                : requested === "documents" || requested === "activity"
                  ? requested
                  : "overview";
        return { tab, renew: params.get("panel") === "renew" };
    }, []);

    const can = useCan();
    const canManage = can("renewals.manage");
    const canDelete = can("renewals.delete");
    const [activeTab, setActiveTab] = useState<DetailTab>(
        initialParams.tab === "settings" && !canManage
            ? "overview"
            : initialParams.tab,
    );
    const [renewPanelOpen, setRenewPanelOpen] = useState<boolean>(
        initialParams.renew,
    );
    const [confirmDeleteOpen, setConfirmDeleteOpen] = useState<boolean>(false);
    const [moreMenuOpen, setMoreMenuOpen] = useState<boolean>(false);
    const moreMenuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!moreMenuOpen) {
            return;
        }
        const closeOnOutsideClick = (event: MouseEvent) => {
            if (
                moreMenuRef.current &&
                !moreMenuRef.current.contains(event.target as Node)
            ) {
                setMoreMenuOpen(false);
            }
        };
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                setMoreMenuOpen(false);
            }
        };
        document.addEventListener("mousedown", closeOnOutsideClick);
        document.addEventListener("keydown", closeOnEscape);
        return () => {
            document.removeEventListener("mousedown", closeOnOutsideClick);
            document.removeEventListener("keydown", closeOnEscape);
        };
    }, [moreMenuOpen]);

    // File viewer & inline attachment panel state
    const [selectedDocId, setSelectedDocId] = useState<string | null>(
        reminder.document?.id ?? files[0]?.document.id ?? null,
    );
    const [previewExpanded, setPreviewExpanded] = useState<boolean>(false);
    const [attachMode, setAttachMode] = useState<"none" | "upload" | "link">(
        files.length === 0 ? "upload" : "none",
    );

    useEffect(() => {
        if (files.length === 0) {
            setSelectedDocId(null);
            return;
        }
        const stillExists = files.some((f) => f.document.id === selectedDocId);
        if (!stillExists) {
            const primary = files.find((f) => f.is_primary) ?? files[0];
            setSelectedDocId(primary?.document.id ?? null);
        }
    }, [files, selectedDocId]);

    const activeAttachment: ReminderFileAttachment | null = useMemo(
        () =>
            files.find((f) => f.document.id === selectedDocId) ??
            files[0] ??
            null,
        [files, selectedDocId],
    );

    // 1. Inline Workflow Status / Priority / Owner Form
    const statusForm = useForm({
        status: reminder.status as WorkflowStatus,
        priority: (reminder.priority || "medium") as ReminderPriority,
        assigned_to: reminder.assigned_to ? String(reminder.assigned_to) : "",
        comment: "",
    });

    useEffect(() => {
        statusForm.setData({
            status: reminder.status,
            priority: reminder.priority || "medium",
            assigned_to: reminder.assigned_to
                ? String(reminder.assigned_to)
                : "",
            comment: "",
        });
    }, [reminder.status, reminder.priority, reminder.assigned_to]);

    const submitStatusUpdate = (e: React.FormEvent) => {
        e.preventDefault();
        statusForm.patch(`/app/renewals/${reminder.id}/status`, {
            preserveScroll: true,
            onSuccess: () => statusForm.setData("comment", ""),
        });
    };

    // 2. Inline Renew / Roll Over Form
    const renewForm = useForm({
        next_expires_on: reminder.suggested_next_expiry || "",
        amount_dollars:
            reminder.amount_cents !== null
                ? (reminder.amount_cents / 100).toString()
                : "",
        renewal_note: "",
        file: null as File | null,
    });

    const submitRenew = (e: React.FormEvent) => {
        e.preventDefault();
        renewForm.post(`/app/renewals/${reminder.id}/renew`, {
            preserveScroll: true,
            forceFormData: Boolean(renewForm.data.file),
            onSuccess: () => {
                setRenewPanelOpen(false);
                renewForm.setData((prev) => ({
                    ...prev,
                    renewal_note: "",
                    file: null,
                }));
            },
        });
    };

    // 3. Inline File Upload / Link Form
    const attachForm = useForm({
        file: null as File | null,
        document_id: "",
        role: (files.length === 0
            ? "primary_document"
            : "supporting_file") as ReminderFileAttachment["role"],
        label: "",
        set_as_primary: files.length === 0,
    });

    const submitAttachment = (e: React.FormEvent) => {
        e.preventDefault();
        attachForm.post(`/app/renewals/${reminder.id}/documents`, {
            preserveScroll: true,
            forceFormData: attachMode === "upload",
            onSuccess: () => {
                attachForm.reset();
                attachForm.setData("role", "supporting_file");
                attachForm.setData("set_as_primary", false);
                setAttachMode("none");
            },
        });
    };

    // 4. Inline Notes & Activity Log Form
    const [activityFilter, setActivityFilter] = useState<
        "all" | "note" | "status" | "document"
    >("all");
    const [editingSummaryNotes, setEditingSummaryNotes] =
        useState<boolean>(false);
    const noteForm = useForm({
        content: "",
    });

    const submitNote = (e: React.FormEvent) => {
        e.preventDefault();
        if (!noteForm.data.content.trim()) return;
        noteForm.post(`/app/renewals/${reminder.id}/notes`, {
            preserveScroll: true,
            onSuccess: () => noteForm.reset(),
        });
    };

    const filteredNotes = useMemo(() => {
        if (activityFilter === "all") return noteEntries;
        if (activityFilter === "note")
            return noteEntries.filter((n) => n.entry_type === "note");
        if (activityFilter === "document")
            return noteEntries.filter((n) => n.entry_type === "document");
        return noteEntries.filter(
            (n) =>
                n.entry_type === "status_change" || n.entry_type === "renewal",
        );
    }, [noteEntries, activityFilter]);

    // 5. Inline Checklist Management
    const [newChecklistTitle, setNewChecklistTitle] = useState("");
    const [checklistSaving, setChecklistSaving] = useState(false);
    const checklist = reminder.checklist ?? [];
    const completedSteps = checklist.filter((i) => i.completed).length;

    const persistChecklist = (nextItems: ChecklistItem[]) => {
        setChecklistSaving(true);
        router.put(
            `/app/renewals/${reminder.id}/checklist`,
            {
                checklist: nextItems as unknown as Record<
                    string,
                    string | boolean | null
                >[],
            },
            {
                preserveScroll: true,
                onFinish: () => setChecklistSaving(false),
            },
        );
    };

    const addChecklistItem = (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = newChecklistTitle.trim();
        if (!trimmed) return;
        const next: ChecklistItem[] = [
            ...checklist,
            {
                id: `step-${Date.now()}`,
                title: trimmed,
                completed: false,
                completed_at: null,
            },
        ];
        setNewChecklistTitle("");
        persistChecklist(next);
    };

    const toggleChecklistItem = (id: string) => {
        const next = checklist.map((item) =>
            item.id === id
                ? {
                      ...item,
                      completed: !item.completed,
                      completed_at: !item.completed
                          ? new Date().toISOString()
                          : null,
                  }
                : item,
        );
        persistChecklist(next);
    };

    const removeChecklistItem = (id: string) => {
        persistChecklist(checklist.filter((item) => item.id !== id));
    };

    const loadDefaultChecklist = () => {
        const template =
            reminder.reminder_type === "saas_subscription"
                ? DEFAULT_SAAS_CHECKLIST
                : DEFAULT_DOCUMENT_CHECKLIST;
        const next: ChecklistItem[] = template.map((title, idx) => ({
            id: `preset-${Date.now()}-${idx}`,
            title,
            completed: false,
            completed_at: null,
        }));
        persistChecklist(next);
    };

    // 6. Full Inline Edit Details Form (also used for quick summary-notes save)
    const editForm = useForm({
        title: reminder.title,
        reminder_type: reminder.reminder_type,
        category: reminder.category,
        status: reminder.status,
        priority: reminder.priority || "medium",
        assigned_to: reminder.assigned_to ? String(reminder.assigned_to) : "",
        vendor_name: reminder.vendor_name || "",
        vendor_url: reminder.vendor_url || "",
        expires_on: reminder.expires_on.slice(0, 10),
        started_on: reminder.started_on ? reminder.started_on.slice(0, 10) : "",
        recipient_email: reminder.recipient_email,
        document_id: reminder.document?.id || "",
        client_id: reminder.client?.id || "",
        notify_days_before: reminder.notify_days_before?.length
            ? reminder.notify_days_before
            : [30, 14, 7, 1, 0],
        amount_dollars:
            reminder.amount_cents !== null
                ? (reminder.amount_cents / 100).toString()
                : "",
        currency: reminder.currency || "USD",
        billing_cycle: (reminder.billing_cycle || "annual") as
            "monthly" | "quarterly" | "annual" | "one_time",
        auto_renew: Boolean(reminder.auto_renew),
        seats_count:
            reminder.seats_count !== null
                ? reminder.seats_count.toString()
                : "",
        cost_per_seat_dollars:
            reminder.cost_per_seat_cents !== null
                ? (reminder.cost_per_seat_cents / 100).toString()
                : "",
        department: reminder.department || "",
        reference_number: reminder.reference_number || "",
        notice_period_days:
            reminder.notice_period_days !== null &&
            reminder.notice_period_days !== undefined
                ? String(reminder.notice_period_days)
                : "",
        notes: reminder.notes || "",
    });

    const handleSeatsOrPerSeatChange = (
        seatsVal: string,
        perSeatVal: string,
    ) => {
        const seats = parseInt(seatsVal, 10);
        const perSeat = parseFloat(perSeatVal);
        if (
            !Number.isNaN(seats) &&
            seats > 0 &&
            !Number.isNaN(perSeat) &&
            perSeat >= 0
        ) {
            editForm.setData((prev) => ({
                ...prev,
                seats_count: seatsVal,
                cost_per_seat_dollars: perSeatVal,
                amount_dollars: (seats * perSeat).toFixed(2),
            }));
        } else {
            editForm.setData((prev) => ({
                ...prev,
                seats_count: seatsVal,
                cost_per_seat_dollars: perSeatVal,
            }));
        }
    };

    const toggleAlertDay = (day: number) => {
        const current = editForm.data.notify_days_before;
        const next = current.includes(day)
            ? current.filter((d) => d !== day)
            : [...current, day];
        editForm.setData("notify_days_before", next.length > 0 ? next : [day]);
    };

    const submitEditDetails = (e: React.FormEvent) => {
        e.preventDefault();
        editForm.put(`/app/renewals/${reminder.id}`, {
            preserveScroll: true,
            onSuccess: () => {
                setEditingSummaryNotes(false);
                setActiveTab("overview");
            },
        });
    };

    const submitSummaryNotesOnly = (e: React.FormEvent) => {
        e.preventDefault();
        editForm.put(`/app/renewals/${reminder.id}`, {
            preserveScroll: true,
            onSuccess: () => setEditingSummaryNotes(false),
        });
    };

    const availableCategories =
        editForm.data.reminder_type === "saas_subscription"
            ? SAAS_CATEGORIES
            : DOCUMENT_CATEGORIES;

    const previewUrl = activeAttachment
        ? `/app/renewals/${reminder.id}/documents/${activeAttachment.document.id}/preview`
        : null;
    const downloadUrl = activeAttachment
        ? `/app/renewals/${reminder.id}/documents/${activeAttachment.document.id}/download`
        : null;

    const isClosed =
        reminder.status === "renewed" || reminder.status === "dismissed";
    const daysLeftLabel =
        reminder.status === "renewed"
            ? `Renewed${reminder.renewed_at ? ` ${formatDate(reminder.renewed_at)}` : ""}`
            : reminder.status === "dismissed"
              ? "Dismissed"
              : reminder.days_remaining < 0
                ? `${Math.abs(reminder.days_remaining)} days overdue`
                : reminder.days_remaining === 0
                  ? "Expires today"
                  : `${reminder.days_remaining} ${reminder.days_remaining === 1 ? "day" : "days"} left`;
    const daysLeftTone = isClosed
        ? "text-slate-500"
        : reminder.days_remaining < 0
          ? "text-red-600"
          : reminder.days_remaining <= 30
            ? "text-amber-600"
            : "text-emerald-600";
    const cycleWord: Record<string, string> = {
        monthly: "month",
        quarterly: "quarter",
        annual: "year",
        one_time: "one-time",
    };
    const checklistPercent =
        checklist.length > 0
            ? Math.round((completedSteps / checklist.length) * 100)
            : 0;
    const subtitleParts = [
        CATEGORY_LABELS[reminder.category] ||
            reminder.category.replace(/_/g, " "),
        reminder.vendor_name,
        reminder.department ? `Dept: ${reminder.department}` : null,
        reminder.client ? `Client: ${reminder.client.name}` : null,
    ].filter(Boolean) as string[];
    const tabs: { key: DetailTab; label: string; count?: number }[] = [
        { key: "overview", label: "Overview" },
        { key: "documents", label: "Documents", count: files.length },
        { key: "activity", label: "Activity" },
        ...(canManage
            ? [{ key: "settings" as DetailTab, label: "Settings" }]
            : []),
    ];

    const openDocumentsTab = (docId?: string) => {
        if (docId) {
            setSelectedDocId(docId);
        }
        setActiveTab("documents");
    };

    const menuItemClass =
        "flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-[#191823] hover:bg-[#F7F6F9] cursor-pointer dark:text-slate-200 dark:hover:bg-slate-800";

    return (
        <AppShellLayout activeAppKey="renewal-reminders">
            <Head title={`${reminder.title} — Renewal details`} />

            <div className="page-body space-y-6">
                {/* Breadcrumb */}
                <nav
                    aria-label="Breadcrumb"
                    className="flex items-center gap-2 text-sm"
                >
                    <Link
                        href="/app/renewals"
                        className="font-medium text-[#26065D] hover:underline dark:text-blue-300"
                    >
                        Renewals
                    </Link>
                    <span className="text-slate-400">/</span>
                    <span className="text-[#5B5966] dark:text-slate-400">
                        Renewal details
                    </span>
                </nav>

                {/* Header */}
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="flex min-w-0 items-start gap-4">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-[#E3E1E8] bg-[#F7F6F9] text-[#26065D] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            {reminder.reminder_type === "saas_subscription" ? (
                                <Cloud className="h-6 w-6" />
                            ) : (
                                <FileText className="h-6 w-6" />
                            )}
                        </div>
                        <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2.5">
                                <h1 className="text-[28px] font-bold leading-tight tracking-tight text-[#191823] dark:text-white">
                                    {reminder.title}
                                </h1>
                                <Badge
                                    variant={statusBadgeVariant(
                                        reminder.computed_status,
                                    )}
                                    className="text-xs"
                                >
                                    {STATUS_LABELS[reminder.computed_status] ||
                                        reminder.computed_status.replace(
                                            /_/g,
                                            " ",
                                        )}
                                </Badge>
                                {(reminder.priority === "high" ||
                                    reminder.priority === "critical") && (
                                    <Badge
                                        variant={priorityBadgeVariant(
                                            reminder.priority,
                                        )}
                                        className="text-xs"
                                    >
                                        {reminder.priority === "critical"
                                            ? "Critical"
                                            : "High"}{" "}
                                        priority
                                    </Badge>
                                )}
                                {reminder.auto_renew && (
                                    <Badge
                                        variant="default"
                                        className="text-xs"
                                    >
                                        Auto-renews
                                    </Badge>
                                )}
                            </div>
                            <p className="flex flex-wrap items-center gap-x-2 text-[15px] text-[#5B5966] dark:text-slate-400">
                                {subtitleParts.map((part, index) => (
                                    <React.Fragment key={part}>
                                        {index > 0 && (
                                            <span aria-hidden>·</span>
                                        )}
                                        <span>{part}</span>
                                    </React.Fragment>
                                ))}
                                {reminder.reference_number && (
                                    <>
                                        <span aria-hidden>·</span>
                                        <span className="inline-flex items-center gap-0.5 font-mono text-[13px]">
                                            <Hash className="h-3 w-3" />
                                            {reminder.reference_number}
                                        </span>
                                    </>
                                )}
                                {reminder.vendor_url && (
                                    <>
                                        <span aria-hidden>·</span>
                                        <a
                                            href={reminder.vendor_url}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="inline-flex items-center gap-1 font-medium text-[#26065D] hover:underline dark:text-blue-300"
                                        >
                                            Portal{" "}
                                            <ExternalLink className="h-3 w-3" />
                                        </a>
                                    </>
                                )}
                            </p>
                        </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                        {canManage && (
                            <Button
                                size="lg"
                                variant={
                                    renewPanelOpen ? "secondary" : "primary"
                                }
                                onClick={() => {
                                    setRenewPanelOpen(!renewPanelOpen);
                                    setConfirmDeleteOpen(false);
                                }}
                            >
                                <RefreshCw className="h-4 w-4" />
                                {renewPanelOpen
                                    ? "Close renewal"
                                    : "Complete renewal"}
                            </Button>
                        )}
                        {(canManage || canDelete) && (
                            <div ref={moreMenuRef} className="relative">
                                <Button
                                    size="lg"
                                    variant="outline"
                                    className="w-10 px-0"
                                    aria-label="More actions"
                                    aria-haspopup="menu"
                                    aria-expanded={moreMenuOpen}
                                    onClick={() =>
                                        setMoreMenuOpen(!moreMenuOpen)
                                    }
                                >
                                    <MoreHorizontal className="h-5 w-5" />
                                </Button>

                                {moreMenuOpen && (
                                    <div
                                        role="menu"
                                        className="absolute right-0 z-30 mt-1.5 w-56 overflow-hidden rounded-md border border-[#E3E1E8] bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
                                    >
                                        {canManage && (
                                            <>
                                                <button
                                                    type="button"
                                                    role="menuitem"
                                                    className={menuItemClass}
                                                    onClick={() => {
                                                        setActiveTab(
                                                            "settings",
                                                        );
                                                        setMoreMenuOpen(false);
                                                    }}
                                                >
                                                    <Pencil className="h-4 w-4 text-[#5B5966]" />
                                                    Edit details
                                                </button>
                                                <button
                                                    type="button"
                                                    role="menuitem"
                                                    className={menuItemClass}
                                                    onClick={() => {
                                                        setMoreMenuOpen(false);
                                                        router.post(
                                                            `/app/renewals/${reminder.id}/notify`,
                                                            {},
                                                            {
                                                                preserveScroll: true,
                                                            },
                                                        );
                                                    }}
                                                >
                                                    <BellRing className="h-4 w-4 text-[#5B5966]" />
                                                    Send alert now
                                                </button>
                                                <button
                                                    type="button"
                                                    role="menuitem"
                                                    className={menuItemClass}
                                                    onClick={() => {
                                                        setMoreMenuOpen(false);
                                                        router.post(
                                                            `/app/renewals/${reminder.id}/dismiss`,
                                                            {},
                                                            {
                                                                preserveScroll: true,
                                                            },
                                                        );
                                                    }}
                                                >
                                                    {reminder.status ===
                                                    "dismissed" ? (
                                                        <>
                                                            <RotateCcw className="h-4 w-4 text-[#5B5966]" />
                                                            Reactivate
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Ban className="h-4 w-4 text-[#5B5966]" />
                                                            Dismiss
                                                        </>
                                                    )}
                                                </button>
                                            </>
                                        )}
                                        {canManage && canDelete && (
                                            <div className="my-1 border-t border-[#ECEBF0] dark:border-slate-800" />
                                        )}
                                        {canDelete && (
                                            <button
                                                type="button"
                                                role="menuitem"
                                                className={cn(
                                                    menuItemClass,
                                                    "text-red-600 dark:text-red-400",
                                                )}
                                                onClick={() => {
                                                    setMoreMenuOpen(false);
                                                    setConfirmDeleteOpen(true);
                                                    setRenewPanelOpen(false);
                                                }}
                                            >
                                                <Trash2 className="h-4 w-4" />
                                                Delete renewal
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}{" "}
                    </div>
                </div>

                {/* Delete confirmation */}
                {canDelete && confirmDeleteOpen && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-3 dark:border-red-900 dark:bg-red-950/50">
                        <div className="flex items-center gap-2 text-sm text-red-800 dark:text-red-200">
                            <AlertTriangle className="h-4 w-4 shrink-0" />
                            Delete this renewal permanently? Its notes,
                            checklist and alert history are removed too.
                        </div>
                        <div className="flex items-center gap-2">
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setConfirmDeleteOpen(false)}
                            >
                                Cancel
                            </Button>
                            <Button
                                size="sm"
                                variant="danger"
                                onClick={() =>
                                    router.delete(
                                        `/app/renewals/${reminder.id}`,
                                    )
                                }
                            >
                                <Trash2 className="h-3.5 w-3.5" />
                                Delete
                            </Button>
                        </div>
                    </div>
                )}

                {/* Summary strip */}
                <Card className="grid grid-cols-1 divide-y divide-[#E3E1E8] sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-slate-700">
                    <div className="space-y-1 px-6 py-5">
                        <p className="text-sm text-[#5B5966] dark:text-slate-400">
                            Renewal date
                        </p>
                        <p className="text-2xl font-bold text-[#191823] dark:text-white">
                            {formatDate(reminder.expires_on)}
                        </p>
                        <p
                            className={cn(
                                "text-[15px] font-medium",
                                daysLeftTone,
                            )}
                        >
                            {daysLeftLabel}
                        </p>
                        {reminder.notice_deadline && !isClosed && (
                            <p className="text-xs text-[#5B5966] dark:text-slate-400">
                                Give notice by{" "}
                                {formatDate(reminder.notice_deadline)}
                            </p>
                        )}
                        {reminder.started_on && (
                            <p className="text-xs text-[#5B5966] dark:text-slate-400">
                                {reminder.reminder_type === "saas_subscription"
                                    ? "In use since"
                                    : "Issued / registered"}{" "}
                                {formatDate(reminder.started_on)}
                                {timeInUse(reminder.started_on) &&
                                    ` · ${timeInUse(reminder.started_on)}`}
                            </p>
                        )}
                    </div>

                    <div className="space-y-1 px-6 py-5">
                        <p className="text-sm text-[#5B5966] dark:text-slate-400">
                            Renewal cost
                        </p>
                        {reminder.amount_cents !== null ? (
                            <>
                                <p className="text-2xl font-bold text-[#191823] dark:text-white">
                                    {formatCurrency(
                                        reminder.amount_cents,
                                        reminder.currency,
                                    )}
                                    {reminder.billing_cycle &&
                                        reminder.billing_cycle !==
                                            "one_time" && (
                                            <span>
                                                {" "}
                                                /{" "}
                                                {cycleWord[
                                                    reminder.billing_cycle
                                                ] || reminder.billing_cycle}
                                            </span>
                                        )}
                                </p>
                                <p className="text-[15px] text-[#5B5966] dark:text-slate-400">
                                    {reminder.annual_cost_cents > 0 &&
                                    reminder.billing_cycle !== "annual"
                                        ? `${formatCurrency(reminder.annual_cost_cents, reminder.currency)} / year`
                                        : reminder.billing_cycle === "one_time"
                                          ? "One-time payment"
                                          : "Billed yearly"}
                                    {reminder.seats_count
                                        ? ` · ${reminder.seats_count} seats`
                                        : ""}
                                </p>
                            </>
                        ) : (
                            <>
                                <p className="text-2xl font-bold text-slate-400">
                                    Not set
                                </p>
                                {canManage && (
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab("settings")}
                                        className="text-[15px] font-medium text-[#26065D] hover:underline cursor-pointer dark:text-blue-300"
                                    >
                                        Add cost
                                    </button>
                                )}{" "}
                            </>
                        )}
                    </div>

                    <div className="space-y-1 px-6 py-5">
                        <p className="text-sm text-[#5B5966] dark:text-slate-400">
                            Owner
                        </p>
                        <p className="truncate text-2xl font-bold text-[#191823] dark:text-white">
                            {reminder.assignee
                                ? reminder.assignee.name
                                : "Unassigned"}
                        </p>
                        <p className="truncate text-[15px] text-[#5B5966] dark:text-slate-400">
                            {reminder.assignee
                                ? reminder.assignee.email
                                : `Alerts go to ${reminder.recipient_email}`}
                        </p>
                    </div>
                </Card>

                {/* Complete renewal panel */}
                {canManage && renewPanelOpen && (
                    <Card className="p-6">
                        <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1">
                                <h2 className="text-xl font-bold text-[#191823] dark:text-white">
                                    Complete renewal
                                </h2>
                                <p className="text-sm text-[#5B5966] dark:text-slate-400">
                                    Roll over to the next renewal date to keep
                                    tracking it, or leave the date empty to mark
                                    it as renewed.
                                </p>
                            </div>
                            <button
                                type="button"
                                aria-label="Close"
                                onClick={() => setRenewPanelOpen(false)}
                                className="rounded-md p-1 text-slate-400 hover:bg-[#ECEBF0] hover:text-slate-700 cursor-pointer dark:hover:bg-slate-800"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>
                        <form
                            onSubmit={submitRenew}
                            className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3"
                        >
                            <div>
                                <Label>Next renewal date (optional)</Label>
                                <Input
                                    type="date"
                                    value={renewForm.data.next_expires_on}
                                    onChange={(e) =>
                                        renewForm.setData(
                                            "next_expires_on",
                                            e.target.value,
                                        )
                                    }
                                    className="mt-1"
                                />
                                <p className="mt-1 text-xs text-[#5B5966]">
                                    Suggested from the billing cycle.
                                </p>
                            </div>
                            <div>
                                <Label>New cost ({reminder.currency})</Label>
                                <Input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={renewForm.data.amount_dollars}
                                    onChange={(e) =>
                                        renewForm.setData(
                                            "amount_dollars",
                                            e.target.value,
                                        )
                                    }
                                    placeholder="Keep current cost"
                                    className="mt-1"
                                />
                            </div>
                            <div>
                                <Label>Renewed document (optional)</Label>
                                <label className="mt-1 flex h-9 cursor-pointer items-center gap-2 rounded-[4px] border border-dashed border-[#767483] bg-white px-3 text-sm text-[#353342] hover:bg-[#F7F6F9] dark:border-slate-600 dark:bg-slate-950 dark:text-slate-300">
                                    <Upload className="h-4 w-4 shrink-0 text-[#26065D] dark:text-blue-300" />
                                    <span className="truncate">
                                        {renewForm.data.file
                                            ? renewForm.data.file.name
                                            : "Choose a file"}
                                    </span>
                                    <input
                                        type="file"
                                        className="hidden"
                                        onChange={(e) =>
                                            renewForm.setData(
                                                "file",
                                                e.target.files?.[0] ?? null,
                                            )
                                        }
                                    />
                                </label>
                            </div>
                            <div className="sm:col-span-2">
                                <Label>
                                    Note or payment reference (optional)
                                </Label>
                                <Input
                                    value={renewForm.data.renewal_note}
                                    onChange={(e) =>
                                        renewForm.setData(
                                            "renewal_note",
                                            e.target.value,
                                        )
                                    }
                                    placeholder="e.g., Paid DED voucher #88412"
                                    className="mt-1"
                                />
                            </div>
                            <div className="flex items-end justify-end gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setRenewPanelOpen(false)}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={renewForm.processing}
                                >
                                    <CheckCircle2 className="h-4 w-4" />
                                    {renewForm.processing
                                        ? "Saving..."
                                        : "Confirm renewal"}
                                </Button>
                            </div>
                        </form>
                    </Card>
                )}

                {/* Tabs */}
                <div
                    role="tablist"
                    className="flex items-center gap-2 overflow-x-auto overflow-y-hidden border-b border-[#E3E1E8] dark:border-slate-700"
                >
                    {tabs.map((tab) => (
                        <button
                            key={tab.key}
                            type="button"
                            role="tab"
                            aria-selected={activeTab === tab.key}
                            onClick={() => setActiveTab(tab.key)}
                            className={cn(
                                "-mb-px inline-flex shrink-0 items-center gap-2 border-b-[3px] px-4 pb-3 pt-1 text-[15px] transition-colors cursor-pointer",
                                activeTab === tab.key
                                    ? "border-[#26065D] font-semibold text-[#191823] dark:border-blue-400 dark:text-white"
                                    : "border-transparent text-[#5B5966] hover:text-[#191823] dark:text-slate-400 dark:hover:text-white",
                            )}
                        >
                            {tab.label}
                            {tab.count !== undefined && (
                                <span className="rounded-[4px] bg-[#ECEBF0] px-1.5 py-0.5 text-xs font-semibold text-[#26065D] dark:bg-slate-800 dark:text-slate-200">
                                    {tab.count}
                                </span>
                            )}
                        </button>
                    ))}
                </div>

                {activeTab === "overview" && (
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                        {/* Checklist */}
                        <Card className="p-6 lg:col-span-7">
                            <div className="flex items-start justify-between gap-3">
                                <div className="space-y-1">
                                    <h2 className="flex items-center gap-3 text-2xl font-bold text-[#191823] dark:text-white">
                                        <CheckSquare className="h-6 w-6 text-[#26065D] dark:text-blue-300" />
                                        Renewal checklist
                                    </h2>
                                    <p className="text-[15px] text-[#5B5966] dark:text-slate-400">
                                        {checklist.length > 0
                                            ? `${completedSteps} of ${checklist.length} complete`
                                            : "No steps yet"}
                                    </p>
                                </div>
                                {checklistSaving && (
                                    <span className="text-xs text-[#5B5966]">
                                        Saving…
                                    </span>
                                )}
                            </div>
                            {checklist.length > 0 && (
                                <div
                                    className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-[#ECEBF0] dark:bg-slate-800"
                                    role="progressbar"
                                    aria-valuenow={checklistPercent}
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                >
                                    <div
                                        className="h-full rounded-full bg-emerald-600 transition-all"
                                        style={{
                                            width: `${checklistPercent}%`,
                                        }}
                                    />
                                </div>
                            )}
                            {checklist.length === 0 ? (
                                <div className="mt-5 rounded-md border border-dashed border-[#C9C7D1] px-4 py-6 text-center dark:border-slate-700">
                                    <p className="text-sm text-[#5B5966] dark:text-slate-400">
                                        Track the steps needed before this
                                        renewal is done.
                                    </p>
                                    {canManage && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            className="mt-3"
                                            disabled={checklistSaving}
                                            onClick={loadDefaultChecklist}
                                        >
                                            <Sparkles className="h-3.5 w-3.5" />
                                            Add standard steps
                                        </Button>
                                    )}{" "}
                                </div>
                            ) : (
                                <ul className="mt-5 divide-y divide-[#ECEBF0] border-y border-[#ECEBF0] dark:divide-slate-800 dark:border-slate-800">
                                    {checklist.map((item) => (
                                        <li
                                            key={item.id}
                                            className="group flex items-center gap-4 py-3"
                                        >
                                            <button
                                                type="button"
                                                role="checkbox"
                                                aria-checked={item.completed}
                                                disabled={
                                                    checklistSaving ||
                                                    !canManage
                                                }
                                                onClick={() =>
                                                    toggleChecklistItem(item.id)
                                                }
                                                className="flex min-w-0 flex-1 items-center gap-4 text-left cursor-pointer"
                                            >
                                                <span
                                                    className={cn(
                                                        "flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] border-2",
                                                        item.completed
                                                            ? "border-[#26065D] bg-[#26065D] text-white dark:border-blue-400 dark:bg-blue-500"
                                                            : "border-[#353342] bg-white dark:border-slate-500 dark:bg-slate-900",
                                                    )}
                                                >
                                                    {item.completed && (
                                                        <Check
                                                            className="h-3.5 w-3.5"
                                                            strokeWidth={3}
                                                        />
                                                    )}
                                                </span>
                                                <span
                                                    className={cn(
                                                        "truncate text-[15px]",
                                                        item.completed
                                                            ? "text-[#5B5966] line-through"
                                                            : "text-[#191823] dark:text-slate-100",
                                                    )}
                                                >
                                                    {item.title}
                                                </span>
                                            </button>
                                            {canManage && (
                                                <button
                                                    type="button"
                                                    disabled={checklistSaving}
                                                    onClick={() =>
                                                        removeChecklistItem(
                                                            item.id,
                                                        )
                                                    }
                                                    className="rounded p-1 text-slate-400 opacity-0 transition-opacity hover:text-red-600 focus:opacity-100 group-hover:opacity-100 cursor-pointer"
                                                    aria-label={`Remove ${item.title}`}
                                                >
                                                    <X className="h-4 w-4" />
                                                </button>
                                            )}{" "}
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {canManage && (
                                <form
                                    onSubmit={addChecklistItem}
                                    className="mt-4 flex items-center gap-2"
                                >
                                    <Input
                                        value={newChecklistTitle}
                                        onChange={(e) =>
                                            setNewChecklistTitle(e.target.value)
                                        }
                                        placeholder="Add a step"
                                        aria-label="New checklist step"
                                    />
                                    <Button
                                        type="submit"
                                        variant="outline"
                                        disabled={
                                            checklistSaving ||
                                            !newChecklistTitle.trim()
                                        }
                                    >
                                        <Plus className="h-4 w-4" />
                                        Add
                                    </Button>
                                </form>
                            )}{" "}
                        </Card>

                        {/* Documents summary */}
                        <Card className="p-6 lg:col-span-5 lg:self-start">
                            <div className="flex items-center justify-between gap-3 border-b border-[#ECEBF0] pb-4 dark:border-slate-800">
                                <h2 className="flex items-center gap-3 text-2xl font-bold text-[#191823] dark:text-white">
                                    <FileText className="h-6 w-6 text-[#26065D] dark:text-blue-300" />
                                    Documents
                                </h2>
                                {files.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => openDocumentsTab()}
                                        className="text-[15px] font-medium text-[#26065D] hover:underline cursor-pointer dark:text-blue-300"
                                    >
                                        View all
                                    </button>
                                )}
                            </div>

                            {files.length === 0 ? (
                                <p className="py-5 text-sm text-[#5B5966] dark:text-slate-400">
                                    No documents yet. Add the current license,
                                    contract or invoice.
                                </p>
                            ) : (
                                <ul className="divide-y divide-[#ECEBF0] border-b border-[#ECEBF0] dark:divide-slate-800 dark:border-slate-800">
                                    {files.slice(0, 5).map((item) => (
                                        <li key={item.document.id}>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    openDocumentsTab(
                                                        item.document.id,
                                                    )
                                                }
                                                className="flex w-full items-center gap-4 py-3.5 text-left hover:text-[#26065D] cursor-pointer"
                                            >
                                                <File className="h-5 w-5 shrink-0 text-[#353342] dark:text-slate-400" />
                                                <span className="min-w-0 flex-1 truncate text-[15px] text-[#191823] dark:text-slate-100">
                                                    {item.label ||
                                                        item.document.name}
                                                </span>
                                                {item.is_primary && (
                                                    <Star
                                                        className="h-4 w-4 shrink-0 fill-amber-400 text-amber-400"
                                                        aria-label="Primary document"
                                                    />
                                                )}
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}

                            <button
                                type="button"
                                onClick={() => {
                                    setAttachMode("upload");
                                    openDocumentsTab();
                                }}
                                className="mt-4 inline-flex items-center gap-3 text-[15px] font-medium text-[#26065D] hover:underline cursor-pointer dark:text-blue-300"
                            >
                                <Plus className="h-5 w-5" />
                                Add document
                            </button>
                        </Card>
                    </div>
                )}

                {activeTab === "documents" && (
                    <Card className="p-6">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1">
                                <h2 className="text-2xl font-bold text-[#191823] dark:text-white">
                                    Documents
                                </h2>
                                <p className="text-[15px] text-[#5B5966] dark:text-slate-400">
                                    Licenses, contracts, quotes, receipts and
                                    renewed certificates.
                                </p>
                            </div>
                            {canManage && (
                                <div className="flex items-center gap-2">
                                    <Button
                                        variant={
                                            attachMode === "upload"
                                                ? "primary"
                                                : "outline"
                                        }
                                        onClick={() =>
                                            setAttachMode(
                                                attachMode === "upload"
                                                    ? "none"
                                                    : "upload",
                                            )
                                        }
                                    >
                                        <Upload className="h-4 w-4" />
                                        Upload
                                    </Button>
                                    <Button
                                        variant={
                                            attachMode === "link"
                                                ? "primary"
                                                : "outline"
                                        }
                                        onClick={() =>
                                            setAttachMode(
                                                attachMode === "link"
                                                    ? "none"
                                                    : "link",
                                            )
                                        }
                                    >
                                        <Link2 className="h-4 w-4" />
                                        Link existing
                                    </Button>
                                </div>
                            )}{" "}
                        </div>

                        <div className="mt-5 space-y-4">
                            {canManage && attachMode !== "none" && (
                                <form
                                    onSubmit={submitAttachment}
                                    className="rounded-md border border-[#E3E1E8] bg-[#F7F6F9] p-4 space-y-3 dark:border-blue-900 dark:bg-blue-950/20"
                                >
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-semibold text-slate-900 dark:text-white">
                                            {attachMode === "upload"
                                                ? "Upload New File to Renewal"
                                                : "Attach Existing Workspace Document"}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setAttachMode("none")
                                            }
                                            className="text-slate-400 hover:text-slate-600 cursor-pointer"
                                        >
                                            <X className="h-3.5 w-3.5" />
                                        </button>
                                    </div>

                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        {attachMode === "upload" ? (
                                            <div className="sm:col-span-2">
                                                <Label>Select File</Label>
                                                <label className="mt-1 flex cursor-pointer items-center gap-2.5 rounded-lg border border-dashed border-[#767483] bg-white px-3 py-2 text-xs text-slate-700 hover:border-blue-600 dark:border-blue-800 dark:bg-slate-950 dark:text-slate-300">
                                                    <Upload className="h-4 w-4 shrink-0 text-[#26065D] dark:text-blue-300" />
                                                    <span className="truncate">
                                                        {attachForm.data.file
                                                            ? `${attachForm.data.file.name} (${formatBytes(attachForm.data.file.size)})`
                                                            : "Choose PDF, image, Word, Excel, CSV, or text file..."}
                                                    </span>
                                                    <input
                                                        type="file"
                                                        required
                                                        className="hidden"
                                                        onChange={(e) =>
                                                            attachForm.setData(
                                                                "file",
                                                                e.target
                                                                    .files?.[0] ??
                                                                    null,
                                                            )
                                                        }
                                                    />
                                                </label>
                                                {attachForm.errors.file && (
                                                    <p className="mt-1 text-xs text-red-600">
                                                        {attachForm.errors.file}
                                                    </p>
                                                )}
                                            </div>
                                        ) : (
                                            <div className="sm:col-span-2">
                                                <Label>
                                                    Workspace Document
                                                </Label>
                                                <Select
                                                    value={
                                                        attachForm.data
                                                            .document_id
                                                    }
                                                    onChange={(e) =>
                                                        attachForm.setData(
                                                            "document_id",
                                                            e.target.value,
                                                        )
                                                    }
                                                    required
                                                    className="mt-1 bg-white dark:bg-slate-950"
                                                >
                                                    <option value="">
                                                        — Select a document —
                                                    </option>
                                                    {documents.map((doc) => (
                                                        <option
                                                            key={doc.id}
                                                            value={doc.id}
                                                        >
                                                            {doc.name} (
                                                            {formatBytes(
                                                                doc.size_bytes,
                                                            )}
                                                            )
                                                        </option>
                                                    ))}
                                                </Select>
                                            </div>
                                        )}

                                        <div>
                                            <Label>Document Role</Label>
                                            <Select
                                                value={attachForm.data.role}
                                                onChange={(e) =>
                                                    attachForm.setData(
                                                        "role",
                                                        e.target
                                                            .value as ReminderFileAttachment["role"],
                                                    )
                                                }
                                                className="mt-1 bg-white dark:bg-slate-950"
                                            >
                                                {DOCUMENT_ROLE_OPTIONS.map(
                                                    (opt) => (
                                                        <option
                                                            key={opt.value}
                                                            value={opt.value}
                                                        >
                                                            {opt.label}
                                                        </option>
                                                    ),
                                                )}
                                            </Select>
                                        </div>

                                        <div>
                                            <Label>
                                                Custom Label (Optional)
                                            </Label>
                                            <Input
                                                value={attachForm.data.label}
                                                onChange={(e) =>
                                                    attachForm.setData(
                                                        "label",
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="e.g., Signed License PDF, 2027 Quote"
                                                className="mt-1 bg-white dark:bg-slate-950"
                                            />
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                        <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={
                                                    attachForm.data
                                                        .set_as_primary
                                                }
                                                onChange={(e) =>
                                                    attachForm.setData(
                                                        "set_as_primary",
                                                        e.target.checked,
                                                    )
                                                }
                                                className="rounded border-slate-300 text-[#26065D] dark:text-blue-300"
                                            />
                                            Set as primary renewal file
                                        </label>

                                        <div className="flex items-center gap-2">
                                            <Button
                                                type="button"
                                                size="xs"
                                                variant="outline"
                                                onClick={() =>
                                                    setAttachMode("none")
                                                }
                                            >
                                                Cancel
                                            </Button>
                                            <Button
                                                type="submit"
                                                size="xs"
                                                disabled={attachForm.processing}
                                            >
                                                <CheckCircle2 className="h-3.5 w-3.5" />
                                                {attachForm.processing
                                                    ? "Saving..."
                                                    : attachMode === "upload"
                                                      ? "Upload & Attach"
                                                      : "Attach Document"}
                                            </Button>
                                        </div>
                                    </div>
                                </form>
                            )}

                            {/* Attached Documents List */}
                            {files.length === 0 ? (
                                <div className="rounded-md border border-dashed border-slate-300 bg-slate-50/50 px-4 py-8 text-center dark:border-slate-800 dark:bg-slate-950/30">
                                    <FileText className="mx-auto h-8 w-8 text-slate-400" />
                                    <p className="mt-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                                        No renewal file or supporting documents
                                        attached yet
                                    </p>
                                    <p className="mt-1 text-xs text-slate-500">
                                        Upload the current license, contract, or
                                        renewal invoice above to preview and
                                        manage it directly here.
                                    </p>
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    {files.map((item) => {
                                        const isSelected =
                                            activeAttachment?.document.id ===
                                            item.document.id;
                                        const itemPreviewUrl = `/app/renewals/${reminder.id}/documents/${item.document.id}/preview`;
                                        const itemDownloadUrl = `/app/renewals/${reminder.id}/documents/${item.document.id}/download`;

                                        return (
                                            <div
                                                key={item.document.id}
                                                className={cn(
                                                    "flex flex-wrap items-center justify-between gap-3 rounded-md border p-3 transition-colors",
                                                    isSelected
                                                        ? "border-[#26065D] bg-[#F7F6F9] dark:border-blue-500/70 dark:bg-blue-950/30"
                                                        : "border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/60",
                                                )}
                                            >
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setSelectedDocId(
                                                            item.document.id,
                                                        )
                                                    }
                                                    className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                                                >
                                                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-2xs font-bold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                                        {item.document
                                                            .extension ||
                                                            "FILE"}
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <span className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                                                                {
                                                                    item
                                                                        .document
                                                                        .name
                                                                }
                                                            </span>
                                                            {item.is_primary && (
                                                                <Badge variant="blue">
                                                                    <Star className="h-2.5 w-2.5" />
                                                                    Primary
                                                                </Badge>
                                                            )}
                                                            <Badge variant="default">
                                                                {DOCUMENT_ROLE_LABELS[
                                                                    item.role
                                                                ] || item.role}
                                                            </Badge>
                                                        </div>
                                                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-2xs text-slate-500">
                                                            <span>
                                                                {formatBytes(
                                                                    item
                                                                        .document
                                                                        .size_bytes,
                                                                )}
                                                            </span>
                                                            {item.document
                                                                .current_version && (
                                                                <span>
                                                                    · v
                                                                    {
                                                                        item
                                                                            .document
                                                                            .current_version
                                                                    }
                                                                </span>
                                                            )}
                                                            {item.label && (
                                                                <span>
                                                                    ·{" "}
                                                                    {item.label}
                                                                </span>
                                                            )}
                                                            {item.uploader && (
                                                                <span>
                                                                    · By{" "}
                                                                    {
                                                                        item
                                                                            .uploader
                                                                            .name
                                                                    }
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </button>

                                                <div className="flex items-center gap-1">
                                                    <Button
                                                        size="xs"
                                                        variant={
                                                            isSelected
                                                                ? "primary"
                                                                : "outline"
                                                        }
                                                        onClick={() =>
                                                            setSelectedDocId(
                                                                item.document
                                                                    .id,
                                                            )
                                                        }
                                                        title="View in inline previewer"
                                                    >
                                                        <Eye className="h-3 w-3" />
                                                        View
                                                    </Button>
                                                    <a
                                                        href={itemDownloadUrl}
                                                        title="Download file"
                                                    >
                                                        <Button
                                                            size="xs"
                                                            variant="ghost"
                                                        >
                                                            <Download className="h-3.5 w-3.5" />
                                                        </Button>
                                                    </a>
                                                    <a
                                                        href={itemPreviewUrl}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        title="Open raw file in new browser tab"
                                                    >
                                                        <Button
                                                            size="xs"
                                                            variant="ghost"
                                                        >
                                                            <ExternalLink className="h-3.5 w-3.5" />
                                                        </Button>
                                                    </a>
                                                    {canManage &&
                                                        !item.is_primary && (
                                                            <Button
                                                                size="xs"
                                                                variant="ghost"
                                                                title="Set as primary renewal file"
                                                                onClick={() =>
                                                                    router.post(
                                                                        `/app/renewals/${reminder.id}/documents/${item.document.id}/primary`,
                                                                        {},
                                                                        {
                                                                            preserveScroll: true,
                                                                        },
                                                                    )
                                                                }
                                                            >
                                                                <Star className="h-3.5 w-3.5 text-amber-500" />
                                                            </Button>
                                                        )}
                                                    {canManage && (
                                                        <Button
                                                            size="xs"
                                                            variant="ghost"
                                                            title="Detach from renewal"
                                                            onClick={() =>
                                                                router.delete(
                                                                    `/app/renewals/${reminder.id}/documents/${item.document.id}`,
                                                                    {
                                                                        preserveScroll: true,
                                                                    },
                                                                )
                                                            }
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5 text-slate-400 hover:text-red-600" />
                                                        </Button>
                                                    )}{" "}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}

                            {/* Inline Embedded Document Preview Pane (No Modal) */}
                            {activeAttachment && previewUrl && downloadUrl && (
                                <div className="overflow-hidden rounded-md border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
                                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
                                        <div className="flex min-w-0 items-center gap-2">
                                            <Eye className="h-3.5 w-3.5 shrink-0 text-[#26065D] dark:text-blue-300" />
                                            <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
                                                Preview:{" "}
                                                {activeAttachment.document.name}
                                            </span>
                                        </div>

                                        <div className="flex items-center gap-1.5">
                                            <Link
                                                href={`/app/documents/files?search=${encodeURIComponent(activeAttachment.document.name)}`}
                                            >
                                                <Button
                                                    size="xs"
                                                    variant="ghost"
                                                >
                                                    <FolderOpen className="h-3.5 w-3.5 text-[#26065D] dark:text-blue-300" />
                                                    In Documents
                                                </Button>
                                            </Link>

                                            {activeAttachment.document
                                                .is_previewable && (
                                                <Button
                                                    size="xs"
                                                    variant="ghost"
                                                    onClick={() =>
                                                        setPreviewExpanded(
                                                            !previewExpanded,
                                                        )
                                                    }
                                                >
                                                    {previewExpanded ? (
                                                        <>
                                                            <Minimize2 className="h-3.5 w-3.5" />
                                                            Compact
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Maximize2 className="h-3.5 w-3.5" />
                                                            Expand
                                                        </>
                                                    )}
                                                </Button>
                                            )}

                                            <a href={downloadUrl}>
                                                <Button
                                                    size="xs"
                                                    variant="outline"
                                                >
                                                    <Download className="h-3.5 w-3.5" />
                                                    Download
                                                </Button>
                                            </a>
                                        </div>
                                    </div>

                                    {activeAttachment.document
                                        .is_previewable ? (
                                        activeAttachment.document.mime_type.startsWith(
                                            "image/",
                                        ) ? (
                                            <div className="flex items-center justify-center p-4">
                                                <img
                                                    src={previewUrl}
                                                    alt={
                                                        activeAttachment
                                                            .document.name
                                                    }
                                                    className={cn(
                                                        "max-w-full rounded-lg object-contain shadow-xs",
                                                        previewExpanded
                                                            ? "max-h-[760px]"
                                                            : "max-h-[440px]",
                                                    )}
                                                />
                                            </div>
                                        ) : (
                                            <iframe
                                                src={previewUrl}
                                                title={
                                                    activeAttachment.document
                                                        .name
                                                }
                                                className={cn(
                                                    "w-full bg-white dark:bg-slate-950",
                                                    previewExpanded
                                                        ? "h-[740px]"
                                                        : "h-[460px]",
                                                )}
                                            />
                                        )
                                    ) : (
                                        <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
                                            <FileText className="h-9 w-9 text-slate-400" />
                                            <p className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                                                Inline browser preview is not
                                                available for .
                                                {
                                                    activeAttachment.document
                                                        .extension
                                                }{" "}
                                                files.
                                            </p>
                                            <div className="mt-3 flex items-center gap-2">
                                                <a href={downloadUrl}>
                                                    <Button size="sm">
                                                        <Download className="h-3.5 w-3.5" />
                                                        Download{" "}
                                                        {
                                                            activeAttachment
                                                                .document.name
                                                        }
                                                    </Button>
                                                </a>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </Card>
                )}

                {activeTab === "activity" && (
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                        <Card className="p-6 lg:col-span-7">
                            <div className="space-y-1">
                                <h2 className="text-2xl font-bold text-[#191823] dark:text-white">
                                    Notes and activity
                                </h2>
                                <p className="text-[15px] text-[#5B5966] dark:text-slate-400">
                                    Instructions, vendor conversations, payment
                                    references and status changes.
                                </p>
                            </div>
                            <div className="mt-5 space-y-4">
                                {/* Pinned Summary / Instructions Box */}
                                <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                            Pinned Renewal Instructions &amp;
                                            Summary
                                        </span>
                                        {canManage && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setEditingSummaryNotes(
                                                        !editingSummaryNotes,
                                                    )
                                                }
                                                className="inline-flex items-center gap-1 text-xs font-medium text-[#26065D] hover:underline cursor-pointer"
                                            >
                                                <Pencil className="h-3 w-3" />
                                                {editingSummaryNotes
                                                    ? "Cancel"
                                                    : reminder.notes
                                                      ? "Edit Summary"
                                                      : "Add Summary"}
                                            </button>
                                        )}{" "}
                                    </div>

                                    {editingSummaryNotes ? (
                                        <form
                                            onSubmit={submitSummaryNotesOnly}
                                            className="mt-2 space-y-2"
                                        >
                                            <Textarea
                                                value={editForm.data.notes}
                                                onChange={(e) =>
                                                    editForm.setData(
                                                        "notes",
                                                        e.target.value,
                                                    )
                                                }
                                                rows={3}
                                                placeholder="Key renewal instructions, account/policy numbers, cancellation notice clauses..."
                                                className="bg-white text-xs dark:bg-slate-900"
                                            />
                                            <div className="flex justify-end gap-2">
                                                <Button
                                                    type="button"
                                                    size="xs"
                                                    variant="outline"
                                                    onClick={() =>
                                                        setEditingSummaryNotes(
                                                            false,
                                                        )
                                                    }
                                                >
                                                    Cancel
                                                </Button>
                                                <Button
                                                    type="submit"
                                                    size="xs"
                                                    disabled={
                                                        editForm.processing
                                                    }
                                                >
                                                    Save Summary
                                                </Button>
                                            </div>
                                        </form>
                                    ) : reminder.notes ? (
                                        <p className="mt-1.5 whitespace-pre-line text-xs text-slate-700 dark:text-slate-300">
                                            {reminder.notes}
                                        </p>
                                    ) : (
                                        <p className="mt-1 text-xs italic text-slate-400">
                                            No pinned instructions yet. Click
                                            &ldquo;Add Summary&rdquo; to pin
                                            important contract or renewal
                                            details.
                                        </p>
                                    )}
                                </div>

                                {/* Add New Timestamped Note Form */}
                                {canManage && (
                                    <form
                                        onSubmit={submitNote}
                                        className="space-y-2"
                                    >
                                        <Label>Add Note / Update</Label>
                                        <Textarea
                                            value={noteForm.data.content}
                                            onChange={(e) =>
                                                noteForm.setData(
                                                    "content",
                                                    e.target.value,
                                                )
                                            }
                                            rows={3}
                                            placeholder="Write a note (e.g., spoke with vendor rep, submitted DED renewal application, uploaded payment receipt)..."
                                            className="text-xs"
                                        />
                                        {noteForm.errors.content && (
                                            <p className="text-xs text-red-600">
                                                {noteForm.errors.content}
                                            </p>
                                        )}
                                        <div className="flex justify-end">
                                            <Button
                                                type="submit"
                                                size="sm"
                                                disabled={
                                                    noteForm.processing ||
                                                    !noteForm.data.content.trim()
                                                }
                                            >
                                                <Send className="h-3.5 w-3.5" />
                                                {noteForm.processing
                                                    ? "Posting..."
                                                    : "Post Note"}
                                            </Button>
                                        </div>
                                    </form>
                                )}
                                {/* Activity Filter Pills */}
                                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                                    {(
                                        [
                                            ["all", "All Activity"],
                                            ["note", "Notes Only"],
                                            ["status", "Status & Renewals"],
                                            ["document", "Documents"],
                                        ] as const
                                    ).map(([key, label]) => (
                                        <button
                                            key={key}
                                            type="button"
                                            onClick={() =>
                                                setActivityFilter(key)
                                            }
                                            className={cn(
                                                "rounded-lg px-2.5 py-1 text-2xs font-medium transition-colors cursor-pointer",
                                                activityFilter === key
                                                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                                                    : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800",
                                            )}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>

                                {/* Timeline Entries */}
                                {filteredNotes.length === 0 ? (
                                    <p className="py-4 text-center text-xs text-slate-400">
                                        No notes or activity recorded in this
                                        view yet.
                                    </p>
                                ) : (
                                    <div className="space-y-3">
                                        {filteredNotes.map((entry) => (
                                            <div
                                                key={entry.id}
                                                className="rounded-md border border-slate-200/80 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900/70"
                                            >
                                                <div className="flex items-start justify-between gap-2">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <Badge
                                                            variant={
                                                                entry.entry_type ===
                                                                "renewal"
                                                                    ? "green"
                                                                    : entry.entry_type ===
                                                                        "status_change"
                                                                      ? "purple"
                                                                      : entry.entry_type ===
                                                                          "document"
                                                                        ? "blue"
                                                                        : "default"
                                                            }
                                                        >
                                                            {entry.entry_type ===
                                                            "note"
                                                                ? "Note"
                                                                : entry.entry_type ===
                                                                    "status_change"
                                                                  ? "Status"
                                                                  : entry.entry_type ===
                                                                      "renewal"
                                                                    ? "Renewed"
                                                                    : "Document"}
                                                        </Badge>
                                                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                                                            {entry.author
                                                                ?.name ||
                                                                "System"}
                                                        </span>
                                                        <span className="text-2xs text-slate-400">
                                                            {formatDateTime(
                                                                entry.created_at,
                                                            )}
                                                        </span>
                                                    </div>

                                                    {canManage &&
                                                        entry.entry_type ===
                                                            "note" && (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    router.delete(
                                                                        `/app/renewals/${reminder.id}/notes/${entry.id}`,
                                                                        {
                                                                            preserveScroll: true,
                                                                        },
                                                                    )
                                                                }
                                                                className="text-slate-400 hover:text-red-600 cursor-pointer"
                                                                title="Delete note"
                                                            >
                                                                <Trash2 className="h-3.5 w-3.5" />
                                                            </button>
                                                        )}
                                                </div>

                                                <p className="mt-2 whitespace-pre-line text-slate-700 dark:text-slate-300">
                                                    {entry.content}
                                                </p>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </Card>

                        <div className="space-y-6 lg:col-span-5">
                            <Card className="p-6">
                                <div className="mb-4 space-y-1">
                                    <h2 className="text-xl font-bold text-[#191823] dark:text-white">
                                        Status and owner
                                    </h2>
                                    <p className="text-sm text-[#5B5966] dark:text-slate-400">
                                        Changes are recorded in the activity
                                        log.
                                    </p>
                                </div>
                                <form
                                    onSubmit={submitStatusUpdate}
                                    className="space-y-3.5"
                                >
                                    <fieldset
                                        disabled={!canManage}
                                        className="contents"
                                    >
                                        <div>
                                            <Label>Workflow Status</Label>
                                            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                                                {WORKFLOW_STATUS_OPTIONS.map(
                                                    (opt) => {
                                                        const active =
                                                            statusForm.data
                                                                .status ===
                                                            opt.value;
                                                        return (
                                                            <button
                                                                key={opt.value}
                                                                type="button"
                                                                onClick={() =>
                                                                    statusForm.setData(
                                                                        "status",
                                                                        opt.value,
                                                                    )
                                                                }
                                                                title={
                                                                    opt.description
                                                                }
                                                                className={cn(
                                                                    "flex items-center justify-between rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-all cursor-pointer",
                                                                    active
                                                                        ? "border-[#26065D] bg-[#F3F0FA] text-[#26065D] ring-1 ring-[#26065D]/20 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300"
                                                                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800",
                                                                )}
                                                            >
                                                                <span className="truncate">
                                                                    {opt.label}
                                                                </span>
                                                                {active && (
                                                                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#26065D] dark:text-blue-400" />
                                                                )}
                                                            </button>
                                                        );
                                                    },
                                                )}
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                            <div>
                                                <Label>Priority</Label>
                                                <Select
                                                    value={
                                                        statusForm.data.priority
                                                    }
                                                    onChange={(e) =>
                                                        statusForm.setData(
                                                            "priority",
                                                            e.target
                                                                .value as ReminderPriority,
                                                        )
                                                    }
                                                    className="mt-1 text-xs"
                                                >
                                                    {PRIORITY_OPTIONS.map(
                                                        (p) => (
                                                            <option
                                                                key={p.value}
                                                                value={p.value}
                                                            >
                                                                {p.label}
                                                            </option>
                                                        ),
                                                    )}
                                                </Select>
                                            </div>

                                            <div>
                                                <Label>Assigned Owner</Label>
                                                <Select
                                                    value={
                                                        statusForm.data
                                                            .assigned_to
                                                    }
                                                    onChange={(e) =>
                                                        statusForm.setData(
                                                            "assigned_to",
                                                            e.target.value,
                                                        )
                                                    }
                                                    className="mt-1 text-xs"
                                                >
                                                    <option value="">
                                                        — Unassigned —
                                                    </option>
                                                    {members.map((m) => (
                                                        <option
                                                            key={m.id}
                                                            value={m.id}
                                                        >
                                                            {m.name}
                                                        </option>
                                                    ))}
                                                </Select>
                                            </div>
                                        </div>

                                        <div>
                                            <Label>
                                                Status Update Comment (Optional)
                                            </Label>
                                            <Input
                                                value={statusForm.data.comment}
                                                onChange={(e) =>
                                                    statusForm.setData(
                                                        "comment",
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="Optional reason or note logged to timeline..."
                                                className="mt-1 text-xs"
                                            />
                                        </div>

                                        <Button
                                            type="submit"
                                            size="sm"
                                            className="w-full"
                                            disabled={statusForm.processing}
                                        >
                                            <CheckCircle2 className="h-3.5 w-3.5" />
                                            {statusForm.processing
                                                ? "Updating..."
                                                : "Save Status & Workflow"}
                                        </Button>
                                    </fieldset>
                                </form>
                            </Card>

                            <Card className="p-6">
                                <div className="flex items-center justify-between gap-3">
                                    <h2 className="text-xl font-bold text-[#191823] dark:text-white">
                                        Alerts
                                    </h2>
                                    {canManage && (
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() =>
                                                router.post(
                                                    `/app/renewals/${reminder.id}/notify`,
                                                    {},
                                                    { preserveScroll: true },
                                                )
                                            }
                                        >
                                            <BellRing className="h-3.5 w-3.5" />
                                            Send now
                                        </Button>
                                    )}{" "}
                                </div>
                                <dl className="mt-4 divide-y divide-[#ECEBF0] text-sm dark:divide-slate-800">
                                    <div className="flex justify-between gap-3 py-2.5">
                                        <dt className="text-[#5B5966] dark:text-slate-400">
                                            Recipient
                                        </dt>
                                        <dd className="truncate font-medium text-[#191823] dark:text-white">
                                            {reminder.recipient_email}
                                        </dd>
                                    </div>
                                    <div className="flex items-center justify-between gap-3 py-2.5">
                                        <dt className="text-[#5B5966] dark:text-slate-400">
                                            Schedule
                                        </dt>
                                        <dd className="flex flex-wrap justify-end gap-1">
                                            {(reminder.notify_days_before
                                                ?.length
                                                ? reminder.notify_days_before
                                                : [30, 14, 7, 1, 0]
                                            ).map((d) => (
                                                <span
                                                    key={d}
                                                    className="rounded-[4px] bg-[#ECEBF0] px-1.5 py-0.5 text-xs font-medium text-[#353342] dark:bg-slate-800 dark:text-slate-300"
                                                >
                                                    {d === 0
                                                        ? "Day of"
                                                        : `${d}d before`}
                                                </span>
                                            ))}
                                        </dd>
                                    </div>
                                    {reminder.creator && (
                                        <div className="flex justify-between gap-3 py-2.5">
                                            <dt className="text-[#5B5966] dark:text-slate-400">
                                                Created by
                                            </dt>
                                            <dd className="font-medium text-[#191823] dark:text-white">
                                                {reminder.creator.name}
                                            </dd>
                                        </div>
                                    )}
                                </dl>
                                <h3 className="mt-4 text-sm font-semibold text-[#191823] dark:text-white">
                                    Sent alerts
                                </h3>
                                {logs.length === 0 ? (
                                    <p className="mt-1 text-sm text-[#5B5966] dark:text-slate-400">
                                        No alerts sent yet.
                                    </p>
                                ) : (
                                    <ul className="mt-2 divide-y divide-[#ECEBF0] text-sm dark:divide-slate-800">
                                        {logs.map((log) => (
                                            <li
                                                key={log.id}
                                                className="flex items-center justify-between gap-3 py-2"
                                            >
                                                <span className="truncate text-[#353342] dark:text-slate-300">
                                                    {log.recipient_email}
                                                </span>
                                                <span className="shrink-0 text-xs text-[#5B5966]">
                                                    {formatDateTime(
                                                        log.sent_at,
                                                    )}
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </Card>
                        </div>
                    </div>
                )}

                {canManage && activeTab === "settings" && (
                    <form onSubmit={submitEditDetails} className="space-y-6">
                        <Card>
                            <CardHeader>
                                <CardTitle>Details</CardTitle>
                                <CardDescription>
                                    Name, dates, owner, vendor and linked
                                    records.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                <div className="sm:col-span-2">
                                    <Label>Title</Label>
                                    <Input
                                        value={editForm.data.title}
                                        onChange={(e) =>
                                            editForm.setData(
                                                "title",
                                                e.target.value,
                                            )
                                        }
                                        required
                                        className="mt-1"
                                    />
                                    {editForm.errors.title && (
                                        <p className="mt-1 text-xs text-red-600">
                                            {editForm.errors.title}
                                        </p>
                                    )}
                                </div>

                                <div>
                                    <Label>Reminder Type</Label>
                                    <Select
                                        value={editForm.data.reminder_type}
                                        onChange={(e) => {
                                            const nextType = e.target.value as
                                                | "document"
                                                | "saas_subscription";
                                            editForm.setData((prev) => ({
                                                ...prev,
                                                reminder_type: nextType,
                                                category:
                                                    nextType ===
                                                    "saas_subscription"
                                                        ? "subscription_renewal"
                                                        : "license_renewal",
                                            }));
                                        }}
                                        className="mt-1"
                                    >
                                        <option value="document">
                                            Document / License Expiry
                                        </option>
                                        <option value="saas_subscription">
                                            SaaS Subscription
                                        </option>
                                    </Select>
                                </div>

                                <div>
                                    <Label>Category</Label>
                                    <Select
                                        value={editForm.data.category}
                                        onChange={(e) =>
                                            editForm.setData(
                                                "category",
                                                e.target.value,
                                            )
                                        }
                                        className="mt-1"
                                    >
                                        {availableCategories.map(
                                            ([key, label]) => (
                                                <option key={key} value={key}>
                                                    {label}
                                                </option>
                                            ),
                                        )}
                                    </Select>
                                </div>

                                <div>
                                    <Label>Expiry / Renewal Date</Label>
                                    <Input
                                        type="date"
                                        value={editForm.data.expires_on}
                                        onChange={(e) =>
                                            editForm.setData(
                                                "expires_on",
                                                e.target.value,
                                            )
                                        }
                                        required
                                        className="mt-1"
                                    />
                                </div>

                                <div>
                                    <Label htmlFor="edit-started-on">
                                        {startedOnLabel(
                                            editForm.data.reminder_type,
                                        )}{" "}
                                        <span className="font-normal text-slate-500">
                                            (optional)
                                        </span>
                                    </Label>
                                    <Input
                                        id="edit-started-on"
                                        type="date"
                                        value={editForm.data.started_on}
                                        max={
                                            editForm.data.expires_on ||
                                            undefined
                                        }
                                        onChange={(e) =>
                                            editForm.setData(
                                                "started_on",
                                                e.target.value,
                                            )
                                        }
                                        className="mt-1"
                                    />
                                    {editForm.errors.started_on && (
                                        <p className="mt-1 text-xs text-red-600">
                                            {editForm.errors.started_on}
                                        </p>
                                    )}
                                </div>

                                <div>
                                    <Label>
                                        Notice Window (Days Before Expiry)
                                    </Label>
                                    <Input
                                        type="number"
                                        min="0"
                                        max="365"
                                        value={editForm.data.notice_period_days}
                                        onChange={(e) =>
                                            editForm.setData(
                                                "notice_period_days",
                                                e.target.value,
                                            )
                                        }
                                        placeholder="e.g., 30"
                                        className="mt-1"
                                    />
                                </div>

                                <div>
                                    <Label>Workflow Status</Label>
                                    <Select
                                        value={editForm.data.status}
                                        onChange={(e) =>
                                            editForm.setData(
                                                "status",
                                                e.target
                                                    .value as WorkflowStatus,
                                            )
                                        }
                                        className="mt-1"
                                    >
                                        {WORKFLOW_STATUS_OPTIONS.map((opt) => (
                                            <option
                                                key={opt.value}
                                                value={opt.value}
                                            >
                                                {opt.label}
                                            </option>
                                        ))}
                                    </Select>
                                </div>

                                <div>
                                    <Label>Priority</Label>
                                    <Select
                                        value={editForm.data.priority}
                                        onChange={(e) =>
                                            editForm.setData(
                                                "priority",
                                                e.target
                                                    .value as ReminderPriority,
                                            )
                                        }
                                        className="mt-1"
                                    >
                                        {PRIORITY_OPTIONS.map((opt) => (
                                            <option
                                                key={opt.value}
                                                value={opt.value}
                                            >
                                                {opt.label}
                                            </option>
                                        ))}
                                    </Select>
                                </div>

                                <div>
                                    <Label>Assigned Owner</Label>
                                    <Select
                                        value={editForm.data.assigned_to}
                                        onChange={(e) =>
                                            editForm.setData(
                                                "assigned_to",
                                                e.target.value,
                                            )
                                        }
                                        className="mt-1"
                                    >
                                        <option value="">— Unassigned —</option>
                                        {members.map((m) => (
                                            <option key={m.id} value={m.id}>
                                                {m.name} ({m.email})
                                            </option>
                                        ))}
                                    </Select>
                                </div>

                                <div>
                                    <Label>Issuing Authority / Vendor</Label>
                                    <Input
                                        value={editForm.data.vendor_name}
                                        onChange={(e) =>
                                            editForm.setData(
                                                "vendor_name",
                                                e.target.value,
                                            )
                                        }
                                        placeholder="e.g., Dubai DED, AWS"
                                        className="mt-1"
                                    />
                                </div>

                                <div>
                                    <Label>Vendor / Portal URL</Label>
                                    <Input
                                        type="url"
                                        value={editForm.data.vendor_url}
                                        onChange={(e) =>
                                            editForm.setData(
                                                "vendor_url",
                                                e.target.value,
                                            )
                                        }
                                        placeholder="https://portal.example.com"
                                        className="mt-1"
                                    />
                                </div>

                                <div>
                                    <Label>
                                        License / Contract / Reference #
                                    </Label>
                                    <Input
                                        value={editForm.data.reference_number}
                                        onChange={(e) =>
                                            editForm.setData(
                                                "reference_number",
                                                e.target.value,
                                            )
                                        }
                                        placeholder="e.g., CN-1094821"
                                        className="mt-1"
                                    />
                                </div>

                                <div>
                                    <Label>Department / Team</Label>
                                    <Input
                                        value={editForm.data.department}
                                        onChange={(e) =>
                                            editForm.setData(
                                                "department",
                                                e.target.value,
                                            )
                                        }
                                        placeholder="e.g., Legal, IT, Finance"
                                        className="mt-1"
                                    />
                                </div>

                                <div>
                                    <Label>Primary Linked Document</Label>
                                    <Select
                                        value={editForm.data.document_id}
                                        onChange={(e) =>
                                            editForm.setData(
                                                "document_id",
                                                e.target.value,
                                            )
                                        }
                                        className="mt-1"
                                    >
                                        <option value="">— None —</option>
                                        {documents.map((d) => (
                                            <option key={d.id} value={d.id}>
                                                {d.name}
                                            </option>
                                        ))}
                                    </Select>
                                </div>

                                <div>
                                    <Label>Linked Client</Label>
                                    <Select
                                        value={editForm.data.client_id}
                                        onChange={(e) =>
                                            editForm.setData(
                                                "client_id",
                                                e.target.value,
                                            )
                                        }
                                        className="mt-1"
                                    >
                                        <option value="">— None —</option>
                                        {clients.map((c) => (
                                            <option key={c.id} value={c.id}>
                                                {c.name}
                                            </option>
                                        ))}
                                    </Select>
                                </div>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <CardTitle>Cost and alerts</CardTitle>
                                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={editForm.data.auto_renew}
                                            onChange={(e) =>
                                                editForm.setData(
                                                    "auto_renew",
                                                    e.target.checked,
                                                )
                                            }
                                            className="rounded border-slate-300 text-[#26065D] dark:text-blue-300"
                                        />
                                        Auto-renews automatically
                                    </label>
                                </div>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                    <div>
                                        <Label>Total Renewal Cost</Label>
                                        <Input
                                            type="number"
                                            step="0.01"
                                            min="0"
                                            value={editForm.data.amount_dollars}
                                            onChange={(e) =>
                                                editForm.setData(
                                                    "amount_dollars",
                                                    e.target.value,
                                                )
                                            }
                                            className="mt-1"
                                        />
                                    </div>
                                    <div>
                                        <Label>Currency</Label>
                                        <Select
                                            value={editForm.data.currency}
                                            onChange={(e) =>
                                                editForm.setData(
                                                    "currency",
                                                    e.target.value,
                                                )
                                            }
                                            className="mt-1"
                                        >
                                            {CURRENCIES.map((c) => (
                                                <option key={c} value={c}>
                                                    {c}
                                                </option>
                                            ))}
                                        </Select>
                                    </div>
                                    <div>
                                        <Label>Billing Cycle</Label>
                                        <Select
                                            value={editForm.data.billing_cycle}
                                            onChange={(e) =>
                                                editForm.setData(
                                                    "billing_cycle",
                                                    e.target.value as
                                                        | "monthly"
                                                        | "quarterly"
                                                        | "annual"
                                                        | "one_time",
                                                )
                                            }
                                            className="mt-1"
                                        >
                                            <option value="monthly">
                                                Monthly
                                            </option>
                                            <option value="quarterly">
                                                Quarterly
                                            </option>
                                            <option value="annual">
                                                Annual
                                            </option>
                                            <option value="one_time">
                                                One-Time
                                            </option>
                                        </Select>
                                    </div>

                                    {editForm.data.reminder_type ===
                                        "saas_subscription" && (
                                        <>
                                            <div>
                                                <Label>Seats / Licenses</Label>
                                                <Input
                                                    type="number"
                                                    min="1"
                                                    value={
                                                        editForm.data
                                                            .seats_count
                                                    }
                                                    onChange={(e) =>
                                                        handleSeatsOrPerSeatChange(
                                                            e.target.value,
                                                            editForm.data
                                                                .cost_per_seat_dollars,
                                                        )
                                                    }
                                                    className="mt-1"
                                                />
                                            </div>
                                            <div>
                                                <Label>Cost per Seat</Label>
                                                <Input
                                                    type="number"
                                                    step="0.01"
                                                    min="0"
                                                    value={
                                                        editForm.data
                                                            .cost_per_seat_dollars
                                                    }
                                                    onChange={(e) =>
                                                        handleSeatsOrPerSeatChange(
                                                            editForm.data
                                                                .seats_count,
                                                            e.target.value,
                                                        )
                                                    }
                                                    className="mt-1"
                                                />
                                            </div>
                                        </>
                                    )}
                                </div>

                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <div className="space-y-3">
                                        <div>
                                            <Label>Notification Email</Label>
                                            <Input
                                                type="email"
                                                value={
                                                    editForm.data
                                                        .recipient_email
                                                }
                                                onChange={(e) =>
                                                    editForm.setData(
                                                        "recipient_email",
                                                        e.target.value,
                                                    )
                                                }
                                                required
                                                className="mt-1"
                                            />
                                        </div>

                                        <div>
                                            <Label>
                                                Advance Alert Schedule
                                            </Label>
                                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                                                {ALERT_DAY_OPTIONS.map(
                                                    (opt) => {
                                                        const selected =
                                                            editForm.data.notify_days_before.includes(
                                                                opt.value,
                                                            );
                                                        return (
                                                            <button
                                                                key={opt.value}
                                                                type="button"
                                                                onClick={() =>
                                                                    toggleAlertDay(
                                                                        opt.value,
                                                                    )
                                                                }
                                                                className={cn(
                                                                    "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                                                                    selected
                                                                        ? "border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                                                                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400",
                                                                )}
                                                            >
                                                                {opt.label}
                                                            </button>
                                                        );
                                                    },
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    <div>
                                        <Label>
                                            Pinned Summary Notes &amp;
                                            Instructions
                                        </Label>
                                        <Textarea
                                            value={editForm.data.notes}
                                            onChange={(e) =>
                                                editForm.setData(
                                                    "notes",
                                                    e.target.value,
                                                )
                                            }
                                            rows={4}
                                            placeholder="Contract terms, renewal portal instructions, key contacts..."
                                            className="mt-1"
                                        />
                                    </div>
                                </div>
                            </CardContent>
                        </Card>

                        <div className="flex justify-end gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setActiveTab("overview")}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                disabled={editForm.processing}
                            >
                                <CheckCircle2 className="h-4 w-4" />
                                {editForm.processing
                                    ? "Saving..."
                                    : "Save changes"}
                            </Button>
                        </div>
                    </form>
                )}
            </div>
        </AppShellLayout>
    );
}
