import React, { useEffect, useRef, useState } from "react";
import { Head, Link, router, usePage } from "@inertiajs/react";
import {
    AlertTriangle,
    Ban,
    BellRing,
    CalendarClock,
    ChevronDown,
    Cloud,
    ExternalLink,
    FileText,
    MessageSquare,
    MoreHorizontal,
    Paperclip,
    Pencil,
    Plus,
    RefreshCw,
    RotateCcw,
    Search,
    Trash2,
} from "lucide-react";
import { AppShellLayout } from "@/layouts/AppShellLayout";
import {
    Badge,
    Button,
    Card,
    EmptyState,
    Input,
    Select,
} from "@/components/ui/primitives";
import { useCan } from "@/lib/permissions";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { ActionMenu, MenuDivider } from "@/components/PageSections";
import {
    timeInUse,
    ALL_CATEGORIES,
    CATEGORY_LABELS,
    STATUS_LABELS,
    priorityBadgeVariant,
    statusBadgeVariant,
    type ReminderRow,
} from "./constants";

interface Stats {
    total: number;
    expired: number;
    expiring_soon: number;
    active: number;
    in_progress?: number;
    renewed: number;
    dismissed: number;
    document_count: number;
    saas_count: number;
    auto_renew_count: number;
}

interface CostSummary {
    monthly_recurring_cents: number;
    annualized_total_cents: number;
    saas_monthly_cents: number;
    saas_annual_cents: number;
    documents_monthly_cents: number;
    documents_annual_cents: number;
    overdue_cost_cents: number;
    due_30_days_cents: number;
    due_90_days_cents: number;
    by_category: {
        category: string;
        count: number;
        monthly_cents: number;
        annual_cents: number;
    }[];
}

type ListTab = "all" | "document" | "saas_subscription" | "analytics";

const CYCLE_WORDS: Record<string, string> = {
    monthly: "month",
    quarterly: "quarter",
    annual: "year",
    one_time: "one-time",
};

const MENU_ITEM_CLASS =
    "flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-[#191823] hover:bg-[#F7F6F9] cursor-pointer dark:text-slate-200 dark:hover:bg-slate-800";

/**
 * Closes a popover when the user clicks outside it or presses Escape.
 */
function useDismissable(
    open: boolean,
    close: () => void,
): React.RefObject<HTMLDivElement | null> {
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) {
            return;
        }
        const onMouseDown = (event: MouseEvent) => {
            if (ref.current && !ref.current.contains(event.target as Node)) {
                close();
            }
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                close();
            }
        };
        document.addEventListener("mousedown", onMouseDown);
        document.addEventListener("keydown", onKeyDown);
        return () => {
            document.removeEventListener("mousedown", onMouseDown);
            document.removeEventListener("keydown", onKeyDown);
        };
    }, [open, close]);

    return ref;
}

function NewRenewalMenu() {
    const [open, setOpen] = useState(false);
    const ref = useDismissable(open, () => setOpen(false));

    return (
        <div ref={ref} className="relative">
            <Button
                size="lg"
                aria-haspopup="menu"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
            >
                <Plus className="h-4 w-4" />
                New renewal
                <ChevronDown className="h-4 w-4" />
            </Button>
            {open && (
                <div
                    role="menu"
                    className="absolute right-0 z-30 mt-1.5 w-60 overflow-hidden rounded-md border border-[#E3E1E8] bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
                >
                    <Link
                        href="/app/renewals/create?type=document"
                        role="menuitem"
                        className={MENU_ITEM_CLASS}
                    >
                        <FileText className="h-4 w-4 text-[#5B5966]" />
                        <span>
                            <span className="block">Document expiry</span>
                            <span className="block text-xs text-[#5B5966]">
                                License, contract, visa, policy
                            </span>
                        </span>
                    </Link>
                    <Link
                        href="/app/renewals/create?type=saas_subscription"
                        role="menuitem"
                        className={MENU_ITEM_CLASS}
                    >
                        <Cloud className="h-4 w-4 text-[#5B5966]" />
                        <span>
                            <span className="block">SaaS subscription</span>
                            <span className="block text-xs text-[#5B5966]">
                                Recurring software or service
                            </span>
                        </span>
                    </Link>
                </div>
            )}
        </div>
    );
}

function RowActionsMenu({
    reminder,
    onDelete,
    canManage,
    canDelete,
}: {
    reminder: ReminderRow;
    onDelete: () => void;
    canManage: boolean;
    canDelete: boolean;
}) {
    if (!canManage && !canDelete) {
        return null;
    }

    return (
        <ActionMenu label={`More actions for ${reminder.title}`}>
            {(close) => (
                <>
                    {canManage && (
                        <>
                            <Link
                                href={`/app/renewals/${reminder.id}?tab=settings`}
                                role="menuitem"
                                className={MENU_ITEM_CLASS}
                            >
                                <Pencil className="h-4 w-4 text-[#5B5966]" />
                                Edit details
                            </Link>
                            <button
                                type="button"
                                role="menuitem"
                                className={MENU_ITEM_CLASS}
                                onClick={() => {
                                    close();
                                    router.post(
                                        `/app/renewals/${reminder.id}/notify`,
                                        {},
                                        { preserveScroll: true },
                                    );
                                }}
                            >
                                <BellRing className="h-4 w-4 text-[#5B5966]" />
                                Send alert now
                            </button>
                            <button
                                type="button"
                                role="menuitem"
                                className={MENU_ITEM_CLASS}
                                onClick={() => {
                                    close();
                                    router.post(
                                        `/app/renewals/${reminder.id}/dismiss`,
                                        {},
                                        { preserveScroll: true },
                                    );
                                }}
                            >
                                {reminder.status === "dismissed" ? (
                                    <RotateCcw className="h-4 w-4 text-[#5B5966]" />
                                ) : (
                                    <Ban className="h-4 w-4 text-[#5B5966]" />
                                )}
                                {reminder.status === "dismissed"
                                    ? "Reactivate"
                                    : "Dismiss"}
                            </button>
                        </>
                    )}
                    {canManage && canDelete && <MenuDivider />}
                    {canDelete && (
                        <button
                            type="button"
                            role="menuitem"
                            className={cn(
                                MENU_ITEM_CLASS,
                                "text-red-600 dark:text-red-400",
                            )}
                            onClick={() => {
                                close();
                                onDelete();
                            }}
                        >
                            <Trash2 className="h-4 w-4" />
                            Delete renewal
                        </button>
                    )}
                </>
            )}
        </ActionMenu>
    );
}

function daysLeftText(reminder: ReminderRow): { label: string; tone: string } {
    if (reminder.status === "renewed") {
        return { label: "Renewed", tone: "text-slate-500" };
    }
    if (reminder.status === "dismissed") {
        return { label: "Dismissed", tone: "text-slate-500" };
    }
    if (reminder.days_remaining < 0) {
        return {
            label: `${Math.abs(reminder.days_remaining)} days overdue`,
            tone: "text-red-600",
        };
    }
    if (reminder.days_remaining === 0) {
        return { label: "Expires today", tone: "text-red-600" };
    }
    return {
        label: `${reminder.days_remaining} ${reminder.days_remaining === 1 ? "day" : "days"} left`,
        tone:
            reminder.days_remaining <= 30
                ? "text-amber-600"
                : "text-emerald-600",
    };
}

export default function RenewalRemindersWorkspace({
    reminders,
    stats,
    costSummary,
    filters,
}: {
    reminders: ReminderRow[];
    stats: Stats;
    costSummary: CostSummary;
    filters: { type: string; category: string; status: string; search: string };
}) {
    const can = useCan();
    const canManage = can("renewals.manage");
    const canDelete = can("renewals.delete");
    const isAnalytics =
        new URLSearchParams(usePage().url.split("?")[1]).get("view") ===
        "analytics";
    const activeTab: ListTab = isAnalytics
        ? "analytics"
        : filters.type === "document" || filters.type === "saas_subscription"
          ? filters.type
          : "all";
    const [searchInput, setSearchInput] = useState(filters.search || "");
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
    const hasFilters = Boolean(
        filters.search || filters.status || filters.category,
    );

    const applyFilters = (patch: Partial<typeof filters>) => {
        const next = {
            type: patch.type !== undefined ? patch.type : filters.type,
            category:
                patch.category !== undefined
                    ? patch.category
                    : filters.category,
            status: patch.status !== undefined ? patch.status : filters.status,
            search: patch.search !== undefined ? patch.search : searchInput,
        };
        router.get("/app/renewals", next, {
            preserveState: true,
            preserveScroll: true,
        });
    };

    const clearFilters = () => {
        setSearchInput("");
        applyFilters({ search: "", status: "", category: "" });
    };

    const totalAnnualForBar = Math.max(costSummary.annualized_total_cents, 1);
    const saasSharePct = Math.round(
        (costSummary.saas_annual_cents / totalAnnualForBar) * 100,
    );
    const docsSharePct = Math.round(
        (costSummary.documents_annual_cents / totalAnnualForBar) * 100,
    );
    const reminderPendingDelete =
        reminders.find((r) => r.id === confirmDeleteId) ?? null;

    const tabs: {
        key: ListTab;
        label: string;
        count?: number;
        onSelect: () => void;
    }[] = [
        {
            key: "all",
            label: "All renewals",
            count: stats.total,
            onSelect: () => applyFilters({ type: "" }),
        },
        {
            key: "document",
            label: "Document expiries",
            count: stats.document_count,
            onSelect: () => applyFilters({ type: "document" }),
        },
        {
            key: "saas_subscription",
            label: "SaaS subscriptions",
            count: stats.saas_count,
            onSelect: () => applyFilters({ type: "saas_subscription" }),
        },
        {
            key: "analytics",
            label: "Cost analytics",
            onSelect: () => router.get("/app/renewals", { view: "analytics" }),
        },
    ];

    return (
        <AppShellLayout activeAppKey="renewal-reminders">
            <Head title="Renewals" />

            <div className="page-body space-y-6">
                {/* Header */}
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-[#191823] dark:text-white">
                            Renewals
                        </h1>
                        <p className="text-[15px] text-[#5B5966] dark:text-slate-400">
                            Expiring documents, licenses, contracts and SaaS
                            subscriptions in one place.
                        </p>
                    </div>
                    {canManage && <NewRenewalMenu />}
                </div>

                {/* Summary strip */}
                <Card className="grid grid-cols-1 divide-y divide-[#E3E1E8] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x dark:divide-slate-700">
                    <button
                        type="button"
                        onClick={() => applyFilters({ status: "expired" })}
                        className="space-y-1 px-6 py-5 text-left hover:bg-[#F7F6F9] cursor-pointer dark:hover:bg-slate-800/50"
                    >
                        <p className="text-sm text-[#5B5966] dark:text-slate-400">
                            Overdue
                        </p>
                        <p
                            className={cn(
                                "text-2xl font-bold",
                                stats.expired > 0
                                    ? "text-red-600"
                                    : "text-[#191823] dark:text-white",
                            )}
                        >
                            {stats.expired}
                        </p>
                        <p className="text-[15px] text-[#5B5966] dark:text-slate-400">
                            {costSummary.overdue_cost_cents > 0
                                ? `${formatCurrency(costSummary.overdue_cost_cents)} to renew`
                                : "Nothing overdue"}
                        </p>
                    </button>
                    <button
                        type="button"
                        onClick={() =>
                            applyFilters({ status: "expiring_soon" })
                        }
                        className="space-y-1 px-6 py-5 text-left hover:bg-[#F7F6F9] cursor-pointer sm:border-l sm:border-[#E3E1E8] lg:border-l-0 dark:sm:border-slate-700 dark:hover:bg-slate-800/50"
                    >
                        <p className="text-sm text-[#5B5966] dark:text-slate-400">
                            Due in 30 days
                        </p>
                        <p
                            className={cn(
                                "text-2xl font-bold",
                                stats.expiring_soon > 0
                                    ? "text-amber-600"
                                    : "text-[#191823] dark:text-white",
                            )}
                        >
                            {stats.expiring_soon}
                        </p>
                        <p className="text-[15px] text-[#5B5966] dark:text-slate-400">
                            {formatCurrency(costSummary.due_30_days_cents)} due
                        </p>
                    </button>
                    <div className="space-y-1 px-6 py-5">
                        <p className="text-sm text-[#5B5966] dark:text-slate-400">
                            Monthly cost
                        </p>
                        <p className="text-2xl font-bold text-[#191823] dark:text-white">
                            {formatCurrency(
                                costSummary.monthly_recurring_cents,
                            )}{" "}
                            / month
                        </p>
                        <p className="text-[15px] text-[#5B5966] dark:text-slate-400">
                            {stats.auto_renew_count} renew automatically
                        </p>
                    </div>
                    <div className="space-y-1 px-6 py-5 sm:border-l sm:border-[#E3E1E8] lg:border-l-0 dark:sm:border-slate-700">
                        <p className="text-sm text-[#5B5966] dark:text-slate-400">
                            Yearly cost
                        </p>
                        <p className="text-2xl font-bold text-[#191823] dark:text-white">
                            {formatCurrency(costSummary.annualized_total_cents)}{" "}
                            / year
                        </p>
                        <p className="text-[15px] text-[#5B5966] dark:text-slate-400">
                            {stats.active} open · {stats.renewed} renewed
                        </p>
                    </div>
                </Card>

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
                            onClick={tab.onSelect}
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

                {activeTab === "analytics" ? (
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                        <Card className="p-6 lg:col-span-7">
                            <h2 className="text-2xl font-bold text-[#191823] dark:text-white">
                                Yearly spend by category
                            </h2>
                            <p className="mt-1 text-[15px] text-[#5B5966] dark:text-slate-400">
                                Open renewals with a cost, normalized to a year.
                            </p>
                            {costSummary.by_category.length === 0 ? (
                                <p className="mt-6 text-sm text-[#5B5966] dark:text-slate-400">
                                    Add a cost to your renewals to see spend
                                    here.
                                </p>
                            ) : (
                                <ul className="mt-5 divide-y divide-[#ECEBF0] border-t border-[#ECEBF0] dark:divide-slate-800 dark:border-slate-800">
                                    {costSummary.by_category.map((row) => {
                                        const pct = Math.round(
                                            (row.annual_cents /
                                                totalAnnualForBar) *
                                                100,
                                        );
                                        return (
                                            <li
                                                key={row.category}
                                                className="space-y-2 py-4"
                                            >
                                                <div className="flex items-center justify-between gap-3 text-[15px]">
                                                    <span className="text-[#191823] dark:text-slate-100">
                                                        {CATEGORY_LABELS[
                                                            row.category
                                                        ] ||
                                                            row.category.replace(
                                                                /_/g,
                                                                " ",
                                                            )}
                                                        <span className="ml-2 text-sm text-[#5B5966]">
                                                            {row.count}{" "}
                                                            {row.count === 1
                                                                ? "item"
                                                                : "items"}
                                                        </span>
                                                    </span>
                                                    <span className="text-right">
                                                        <span className="font-semibold text-[#191823] dark:text-white">
                                                            {formatCurrency(
                                                                row.annual_cents,
                                                            )}{" "}
                                                            / year
                                                        </span>
                                                        {row.monthly_cents >
                                                            0 && (
                                                            <span className="block text-xs text-[#5B5966]">
                                                                {formatCurrency(
                                                                    row.monthly_cents,
                                                                )}{" "}
                                                                / month
                                                            </span>
                                                        )}
                                                    </span>
                                                </div>
                                                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#ECEBF0] dark:bg-slate-800">
                                                    <div
                                                        className="h-full rounded-full bg-[#26065D] dark:bg-blue-500"
                                                        style={{
                                                            width: `${Math.max(pct, row.annual_cents > 0 ? 3 : 0)}%`,
                                                        }}
                                                    />
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </Card>

                        <div className="space-y-6 lg:col-span-5">
                            <Card className="p-6">
                                <h2 className="text-xl font-bold text-[#191823] dark:text-white">
                                    Documents and SaaS
                                </h2>
                                <div className="mt-5 space-y-5">
                                    {[
                                        {
                                            label: "SaaS subscriptions",
                                            pct: saasSharePct,
                                            annual: costSummary.saas_annual_cents,
                                            monthly:
                                                costSummary.saas_monthly_cents,
                                        },
                                        {
                                            label: "Documents and licenses",
                                            pct: docsSharePct,
                                            annual: costSummary.documents_annual_cents,
                                            monthly:
                                                costSummary.documents_monthly_cents,
                                        },
                                    ].map((share) => (
                                        <div
                                            key={share.label}
                                            className="space-y-2"
                                        >
                                            <div className="flex items-center justify-between gap-3 text-[15px]">
                                                <span className="text-[#191823] dark:text-slate-100">
                                                    {share.label}
                                                    <span className="ml-2 text-sm text-[#5B5966]">
                                                        {share.pct}%
                                                    </span>
                                                </span>
                                                <span className="font-semibold text-[#191823] dark:text-white">
                                                    {formatCurrency(
                                                        share.annual,
                                                    )}{" "}
                                                    / year
                                                </span>
                                            </div>
                                            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#ECEBF0] dark:bg-slate-800">
                                                <div
                                                    className="h-full rounded-full bg-[#26065D] dark:bg-blue-500"
                                                    style={{
                                                        width: `${share.pct}%`,
                                                    }}
                                                />
                                            </div>
                                            <p className="text-xs text-[#5B5966]">
                                                {formatCurrency(share.monthly)}{" "}
                                                / month
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            </Card>

                            <Card className="p-6">
                                <h2 className="text-xl font-bold text-[#191823] dark:text-white">
                                    Upcoming payments
                                </h2>
                                <dl className="mt-4 divide-y divide-[#ECEBF0] text-[15px] dark:divide-slate-800">
                                    <div className="flex items-center justify-between py-3">
                                        <dt className="text-[#353342] dark:text-slate-300">
                                            Overdue
                                        </dt>
                                        <dd className="font-semibold text-red-600">
                                            {formatCurrency(
                                                costSummary.overdue_cost_cents,
                                            )}
                                        </dd>
                                    </div>
                                    <div className="flex items-center justify-between py-3">
                                        <dt className="text-[#353342] dark:text-slate-300">
                                            Next 30 days
                                        </dt>
                                        <dd className="font-semibold text-amber-600">
                                            {formatCurrency(
                                                costSummary.due_30_days_cents,
                                            )}
                                        </dd>
                                    </div>
                                    <div className="flex items-center justify-between py-3">
                                        <dt className="text-[#353342] dark:text-slate-300">
                                            Next 90 days
                                        </dt>
                                        <dd className="font-semibold text-[#191823] dark:text-white">
                                            {formatCurrency(
                                                costSummary.due_90_days_cents,
                                            )}
                                        </dd>
                                    </div>
                                </dl>
                            </Card>
                        </div>
                    </div>
                ) : (
                    <>
                        {/* Filters */}
                        <div className="flex flex-col gap-3 md:flex-row md:items-center">
                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    applyFilters({ search: searchInput });
                                }}
                                className="relative flex-1 md:max-w-md"
                            >
                                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B5966]" />
                                <Input
                                    value={searchInput}
                                    onChange={(e) =>
                                        setSearchInput(e.target.value)
                                    }
                                    placeholder="Search by name, reference or vendor"
                                    aria-label="Search renewals"
                                    className="pl-9"
                                />
                            </form>
                            <Select
                                value={filters.status}
                                onChange={(e) =>
                                    applyFilters({ status: e.target.value })
                                }
                                aria-label="Filter by status"
                                className="md:w-48"
                            >
                                <option value="">All statuses</option>
                                <option value="expired">Overdue</option>
                                <option value="expiring_soon">
                                    Due in 30 days
                                </option>
                                <option value="active">Active</option>
                                <option value="in_progress">In progress</option>
                                <option value="pending_approval">
                                    Pending approval
                                </option>
                                <option value="on_hold">On hold</option>
                                <option value="renewed">Renewed</option>
                                <option value="dismissed">Dismissed</option>
                            </Select>
                            <Select
                                value={filters.category}
                                onChange={(e) =>
                                    applyFilters({ category: e.target.value })
                                }
                                aria-label="Filter by category"
                                className="md:w-52"
                            >
                                <option value="">All categories</option>
                                {ALL_CATEGORIES.map(([key, label]) => (
                                    <option key={key} value={key}>
                                        {label}
                                    </option>
                                ))}
                            </Select>
                            {hasFilters && (
                                <button
                                    type="button"
                                    onClick={clearFilters}
                                    className="text-[15px] font-medium text-[#26065D] hover:underline cursor-pointer dark:text-blue-300"
                                >
                                    Clear filters
                                </button>
                            )}
                        </div>

                        {reminderPendingDelete && (
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-3 dark:border-red-900 dark:bg-red-950/50">
                                <div className="flex items-center gap-2 text-sm text-red-800 dark:text-red-200">
                                    <AlertTriangle className="h-4 w-4 shrink-0" />
                                    Delete “{reminderPendingDelete.title}”
                                    permanently? Its notes, checklist and alert
                                    history are removed too.
                                </div>
                                <div className="flex items-center gap-2">
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => setConfirmDeleteId(null)}
                                    >
                                        Cancel
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="danger"
                                        onClick={() => {
                                            router.delete(
                                                `/app/renewals/${reminderPendingDelete.id}`,
                                                {
                                                    preserveScroll: true,
                                                },
                                            );
                                            setConfirmDeleteId(null);
                                        }}
                                    >
                                        <Trash2 className="h-3.5 w-3.5" />
                                        Delete
                                    </Button>
                                </div>
                            </div>
                        )}

                        {reminders.length === 0 ? (
                            hasFilters ? (
                                <Card className="px-6 py-12 text-center">
                                    <p className="text-[15px] font-semibold text-[#191823] dark:text-white">
                                        No renewals match these filters
                                    </p>
                                    <button
                                        type="button"
                                        onClick={clearFilters}
                                        className="mt-2 text-[15px] font-medium text-[#26065D] hover:underline cursor-pointer dark:text-blue-300"
                                    >
                                        Clear filters
                                    </button>
                                </Card>
                            ) : (
                                <EmptyState
                                    icon={CalendarClock}
                                    title="No renewals yet"
                                    description="Track trade licenses, contracts, visas, insurance policies and SaaS subscriptions, and get alerted before they expire."
                                    action={
                                        canManage ? (
                                            <div className="flex flex-wrap justify-center gap-2">
                                                <Link href="/app/renewals/create?type=document">
                                                    <Button>
                                                        <FileText className="h-4 w-4" />
                                                        Add document expiry
                                                    </Button>
                                                </Link>
                                                <Link href="/app/renewals/create?type=saas_subscription">
                                                    <Button variant="outline">
                                                        <Cloud className="h-4 w-4" />
                                                        Add SaaS subscription
                                                    </Button>
                                                </Link>
                                            </div>
                                        ) : undefined
                                    }
                                />
                            )
                        ) : (
                            <Card className="overflow-visible">
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[860px] text-left">
                                        <thead>
                                            <tr className="border-b border-[#E3E1E8] text-sm text-[#5B5966] dark:border-slate-700 dark:text-slate-400">
                                                <th className="px-6 py-3.5 font-medium">
                                                    Name
                                                </th>
                                                <th className="px-4 py-3.5 font-medium">
                                                    Renewal date
                                                </th>
                                                <th className="px-4 py-3.5 font-medium">
                                                    Cost
                                                </th>
                                                <th className="px-4 py-3.5 font-medium">
                                                    Owner
                                                </th>
                                                <th className="px-4 py-3.5 font-medium">
                                                    Status
                                                </th>
                                                <th className="px-6 py-3.5 text-right font-medium">
                                                    <span className="sr-only">
                                                        Actions
                                                    </span>
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[#ECEBF0] dark:divide-slate-800">
                                            {reminders.map((r) => {
                                                const daysLeft =
                                                    daysLeftText(r);
                                                const isClosed =
                                                    r.status === "renewed" ||
                                                    r.status === "dismissed";
                                                const subtitle = [
                                                    CATEGORY_LABELS[
                                                        r.category
                                                    ] ||
                                                        r.category.replace(
                                                            /_/g,
                                                            " ",
                                                        ),
                                                    r.vendor_name,
                                                ]
                                                    .filter(Boolean)
                                                    .join(" · ");

                                                return (
                                                    <tr
                                                        key={r.id}
                                                        onClick={(event) => {
                                                            if (
                                                                (
                                                                    event.target as HTMLElement
                                                                ).closest(
                                                                    "a, button",
                                                                )
                                                            ) {
                                                                return;
                                                            }
                                                            router.visit(
                                                                `/app/renewals/${r.id}`,
                                                            );
                                                        }}
                                                        className="cursor-pointer hover:bg-[#F7F6F9] dark:hover:bg-slate-800/40"
                                                    >
                                                        <td className="px-6 py-4">
                                                            <div className="flex items-center gap-4">
                                                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#E3E1E8] bg-[#F7F6F9] text-[#26065D] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                                                    {r.reminder_type ===
                                                                    "saas_subscription" ? (
                                                                        <Cloud className="h-5 w-5" />
                                                                    ) : (
                                                                        <FileText className="h-5 w-5" />
                                                                    )}
                                                                </div>
                                                                <div className="min-w-0">
                                                                    <div className="flex flex-wrap items-center gap-2">
                                                                        <Link
                                                                            href={`/app/renewals/${r.id}`}
                                                                            className="text-[15px] font-semibold text-[#191823] hover:text-[#26065D] hover:underline dark:text-white"
                                                                        >
                                                                            {
                                                                                r.title
                                                                            }
                                                                        </Link>
                                                                        {(r.priority ===
                                                                            "high" ||
                                                                            r.priority ===
                                                                                "critical") && (
                                                                            <Badge
                                                                                variant={priorityBadgeVariant(
                                                                                    r.priority,
                                                                                )}
                                                                            >
                                                                                {r.priority ===
                                                                                "critical"
                                                                                    ? "Critical"
                                                                                    : "High"}
                                                                            </Badge>
                                                                        )}
                                                                        {r.vendor_url && (
                                                                            <a
                                                                                href={
                                                                                    r.vendor_url
                                                                                }
                                                                                target="_blank"
                                                                                rel="noreferrer"
                                                                                className="text-[#5B5966] hover:text-[#26065D]"
                                                                                aria-label="Open vendor portal"
                                                                            >
                                                                                <ExternalLink className="h-3.5 w-3.5" />
                                                                            </a>
                                                                        )}
                                                                    </div>
                                                                    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm text-[#5B5966] dark:text-slate-400">
                                                                        <span>
                                                                            {
                                                                                subtitle
                                                                            }
                                                                        </span>
                                                                        {r.attachments_count >
                                                                            0 && (
                                                                            <span className="inline-flex items-center gap-1">
                                                                                <Paperclip className="h-3.5 w-3.5" />
                                                                                {
                                                                                    r.attachments_count
                                                                                }
                                                                            </span>
                                                                        )}
                                                                        {r.note_entries_count >
                                                                            0 && (
                                                                            <span className="inline-flex items-center gap-1">
                                                                                <MessageSquare className="h-3.5 w-3.5" />
                                                                                {
                                                                                    r.note_entries_count
                                                                                }
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        </td>
                                                        <td className="px-4 py-4">
                                                            <div className="text-[15px] text-[#191823] dark:text-white">
                                                                {formatDate(
                                                                    r.expires_on,
                                                                )}
                                                            </div>
                                                            <div
                                                                className={cn(
                                                                    "text-sm font-medium",
                                                                    daysLeft.tone,
                                                                )}
                                                            >
                                                                {daysLeft.label}
                                                            </div>
                                                            {r.started_on &&
                                                                timeInUse(
                                                                    r.started_on,
                                                                ) && (
                                                                    <div className="text-xs text-[#5B5966] dark:text-slate-400">
                                                                        {r.reminder_type ===
                                                                        "saas_subscription"
                                                                            ? "In use"
                                                                            : "Held"}{" "}
                                                                        {timeInUse(
                                                                            r.started_on,
                                                                        )}
                                                                    </div>
                                                                )}
                                                        </td>
                                                        <td className="px-4 py-4">
                                                            {r.amount_cents !==
                                                            null ? (
                                                                <>
                                                                    <div className="text-[15px] text-[#191823] dark:text-white">
                                                                        {formatCurrency(
                                                                            r.amount_cents,
                                                                            r.currency,
                                                                        )}
                                                                        {r.billing_cycle &&
                                                                            r.billing_cycle !==
                                                                                "one_time" && (
                                                                                <span className="text-[#5B5966]">
                                                                                    {" "}
                                                                                    /{" "}
                                                                                    {CYCLE_WORDS[
                                                                                        r
                                                                                            .billing_cycle
                                                                                    ] ||
                                                                                        r.billing_cycle}
                                                                                </span>
                                                                            )}
                                                                    </div>
                                                                    {r.auto_renew && (
                                                                        <div className="text-sm text-[#5B5966]">
                                                                            Auto-renews
                                                                        </div>
                                                                    )}
                                                                </>
                                                            ) : (
                                                                <span className="text-[15px] text-slate-400">
                                                                    —
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-4 text-[15px] text-[#191823] dark:text-slate-200">
                                                            {r.assignee ? (
                                                                r.assignee.name
                                                            ) : (
                                                                <span className="text-[#5B5966]">
                                                                    Unassigned
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-4">
                                                            <Badge
                                                                variant={statusBadgeVariant(
                                                                    r.computed_status,
                                                                )}
                                                                className="text-xs"
                                                            >
                                                                {STATUS_LABELS[
                                                                    r
                                                                        .computed_status
                                                                ] ||
                                                                    r.computed_status.replace(
                                                                        /_/g,
                                                                        " ",
                                                                    )}
                                                            </Badge>
                                                        </td>
                                                        <td className="px-6 py-4">
                                                            <div className="flex items-center justify-end gap-1">
                                                                {canManage &&
                                                                    !isClosed && (
                                                                        <Link
                                                                            href={`/app/renewals/${r.id}?panel=renew`}
                                                                        >
                                                                            <Button
                                                                                size="sm"
                                                                                variant="outline"
                                                                            >
                                                                                <RefreshCw className="h-3.5 w-3.5" />
                                                                                Renew
                                                                            </Button>
                                                                        </Link>
                                                                    )}
                                                                <RowActionsMenu
                                                                    reminder={r}
                                                                    onDelete={() =>
                                                                        setConfirmDeleteId(
                                                                            r.id,
                                                                        )
                                                                    }
                                                                    canManage={
                                                                        canManage
                                                                    }
                                                                    canDelete={
                                                                        canDelete
                                                                    }
                                                                />
                                                            </div>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </Card>
                        )}
                    </>
                )}
            </div>
        </AppShellLayout>
    );
}
