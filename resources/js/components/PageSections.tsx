import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from '@inertiajs/react';
import { MoreHorizontal, type LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

/**
 * Shared building blocks for module pages: header, summary strip, underline tabs,
 * breadcrumb and a "…" action menu, so every module page reads the same way.
 */

export function PageHeader({
    title,
    description,
    icon: Icon,
    badges,
    actions,
}: {
    title: React.ReactNode;
    description?: React.ReactNode;
    icon?: LucideIcon;
    badges?: React.ReactNode;
    actions?: React.ReactNode;
}) {
    return (
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex min-w-0 items-start gap-4">
                {Icon && (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-[#E3E1E8] bg-[#F7F6F9] text-[#26065D] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        <Icon className="h-6 w-6" />
                    </div>
                )}
                <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-[#191823] dark:text-white">
                            {title}
                        </h1>
                        {badges}
                    </div>
                    {description && (
                        <div className="text-[15px] text-[#5B5966] dark:text-slate-400">{description}</div>
                    )}
                </div>
            </div>
            {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </div>
    );
}

export function Breadcrumb({ items }: { items: { label: string; href?: string }[] }) {
    return (
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-sm">
            {items.map((item, index) => (
                <React.Fragment key={`${item.label}-${index}`}>
                    {index > 0 && <span className="text-slate-400">/</span>}
                    {item.href ? (
                        <Link href={item.href} className="font-medium text-[#26065D] hover:underline dark:text-blue-300">
                            {item.label}
                        </Link>
                    ) : (
                        <span className="text-[#5B5966] dark:text-slate-400">{item.label}</span>
                    )}
                </React.Fragment>
            ))}
        </nav>
    );
}

export interface SummaryStat {
    label: string;
    value: React.ReactNode;
    hint?: React.ReactNode;
    /** Tailwind text colour for the value, e.g. text-red-600. */
    tone?: string;
    onClick?: () => void;
}

export function SummaryStrip({ stats }: { stats: SummaryStat[] }) {
    const columns =
        stats.length >= 4 ? 'sm:grid-cols-2 lg:grid-cols-4' : stats.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2';

    return (
        <Card className={cn('grid grid-cols-1 overflow-hidden', columns)}>
            {stats.map((stat, index) => {
                const body = (
                    <>
                        <p className="text-sm text-[#5B5966] dark:text-slate-400">{stat.label}</p>
                        <p className={cn('truncate text-2xl font-bold', stat.tone ?? 'text-[#191823] dark:text-white')}>
                            {stat.value}
                        </p>
                        {stat.hint && (
                            <p className="truncate text-[15px] text-[#5B5966] dark:text-slate-400">{stat.hint}</p>
                        )}
                    </>
                );
                const cellClass = cn(
                    'space-y-1 px-6 py-5 text-left',
                    index > 0 && 'border-t border-[#E3E1E8] sm:border-t-0 sm:border-l dark:border-slate-700',
                    stats.length >= 4 && index === 2 && 'sm:border-l-0 lg:border-l',
                    stats.length >= 4 && index >= 2 && 'sm:border-t lg:border-t-0'
                );

                return stat.onClick ? (
                    <button
                        key={stat.label}
                        type="button"
                        onClick={stat.onClick}
                        className={cn(cellClass, 'hover:bg-[#F7F6F9] cursor-pointer dark:hover:bg-slate-800/50')}
                    >
                        {body}
                    </button>
                ) : (
                    <div key={stat.label} className={cellClass}>
                        {body}
                    </div>
                );
            })}
        </Card>
    );
}

export interface UnderlineTab<K extends string> {
    key: K;
    label: string;
    count?: number;
}

export function UnderlineTabs<K extends string>({
    tabs,
    active,
    onSelect,
}: {
    tabs: UnderlineTab<K>[];
    active: K;
    onSelect: (key: K) => void;
}) {
    return (
        <div
            role="tablist"
            className="flex items-center gap-2 overflow-x-auto overflow-y-hidden border-b border-[#E3E1E8] dark:border-slate-700"
        >
            {tabs.map((tab) => (
                <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active === tab.key}
                    onClick={() => onSelect(tab.key)}
                    className={cn(
                        '-mb-px inline-flex shrink-0 items-center gap-2 border-b-[3px] px-4 pb-3 pt-1 text-[15px] transition-colors cursor-pointer',
                        active === tab.key
                            ? 'border-[#26065D] font-semibold text-[#191823] dark:border-blue-400 dark:text-white'
                            : 'border-transparent text-[#5B5966] hover:text-[#191823] dark:text-slate-400 dark:hover:text-white'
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
    );
}

export const MENU_ITEM_CLASS =
    'flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-[#191823] hover:bg-[#F7F6F9] cursor-pointer dark:text-slate-200 dark:hover:bg-slate-800';

export const MENU_DANGER_CLASS = cn(MENU_ITEM_CLASS, 'text-red-600 dark:text-red-400');

/**
 * A "…" button with a dropdown. Children receive a `close` callback so items can close the menu.
 */
export function ActionMenu({
    label,
    size = 'md',
    children,
}: {
    label: string;
    size?: 'md' | 'lg';
    children: (close: () => void) => React.ReactNode;
}) {
    const [open, setOpen] = useState(false);
    const [position, setPosition] = useState<{ top: number; right: number } | null>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const close = () => setOpen(false);

    /**
     * The menu is drawn on the page body with fixed coordinates so table scroll areas
     * can't clip it. It opens upward when there isn't room below the button.
     */
    useLayoutEffect(() => {
        if (!open) {
            setPosition(null);
            return;
        }
        const place = () => {
            const button = buttonRef.current;
            const menu = menuRef.current;
            if (!button) {
                return;
            }
            const rect = button.getBoundingClientRect();
            const menuHeight = menu?.offsetHeight ?? 0;
            const gap = 6;
            const fitsBelow = rect.bottom + gap + menuHeight <= window.innerHeight - 8;
            const top = fitsBelow || rect.top - gap - menuHeight < 8 ? rect.bottom + gap : rect.top - gap - menuHeight;
            setPosition({ top, right: Math.max(8, window.innerWidth - rect.right) });
        };
        place();
        const onScroll = (event: Event) => {
            if (menuRef.current && event.target instanceof Node && menuRef.current.contains(event.target)) {
                return;
            }
            setOpen(false);
        };
        window.addEventListener('resize', place);
        window.addEventListener('scroll', onScroll, true);
        return () => {
            window.removeEventListener('resize', place);
            window.removeEventListener('scroll', onScroll, true);
        };
    }, [open]);

    useEffect(() => {
        if (!open) {
            return;
        }
        const onMouseDown = (event: MouseEvent) => {
            const target = event.target as Node;
            if (!buttonRef.current?.contains(target) && !menuRef.current?.contains(target)) {
                setOpen(false);
            }
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setOpen(false);
                buttonRef.current?.focus();
            }
        };
        document.addEventListener('mousedown', onMouseDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('mousedown', onMouseDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [open]);

    return (
        <>
            <button
                ref={buttonRef}
                type="button"
                aria-label={label}
                aria-haspopup="menu"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
                className={cn(
                    'flex items-center justify-center rounded-[4px] text-[#353342] cursor-pointer dark:text-slate-300',
                    size === 'lg'
                        ? 'h-10 w-10 border border-[#767483] bg-white hover:bg-[#F7F6F9] dark:border-slate-600 dark:bg-slate-900 dark:hover:bg-slate-800'
                        : 'h-8 w-8 hover:bg-[#ECEBF0] dark:hover:bg-slate-800'
                )}
            >
                <MoreHorizontal className="h-5 w-5" />
            </button>
            {open &&
                createPortal(
                    <div
                        ref={menuRef}
                        role="menu"
                        style={{
                            top: position?.top ?? 0,
                            right: position?.right ?? 0,
                            visibility: position ? 'visible' : 'hidden',
                        }}
                        className="fixed z-50 w-60 overflow-hidden rounded-md border border-[#E3E1E8] bg-white py-1 text-left shadow-lg dark:border-slate-700 dark:bg-slate-900"
                    >
                        {children(close)}
                    </div>,
                    document.body
                )}
        </>
    );
}

export function MenuDivider() {
    return <div className="my-1 border-t border-[#ECEBF0] dark:border-slate-800" />;
}

/** Whole-row click that ignores clicks on links and buttons inside the row. */
export function rowClickHandler(open: () => void) {
    return (event: React.MouseEvent) => {
        if ((event.target as HTMLElement).closest('a, button, input, select, label')) {
            return;
        }
        open();
    };
}

export function daysLeftLabel(dueDate: string | null, closed: boolean): { label: string; tone: string } | null {
    if (!dueDate || closed) {
        return null;
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(`${dueDate.slice(0, 10)}T00:00:00`);
    const days = Math.round((due.getTime() - today.getTime()) / 86_400_000);

    if (days < 0) {
        return { label: `${Math.abs(days)} ${Math.abs(days) === 1 ? 'day' : 'days'} overdue`, tone: 'text-red-600' };
    }
    if (days === 0) {
        return { label: 'Due today', tone: 'text-red-600' };
    }
    return { label: `${days} ${days === 1 ? 'day' : 'days'} left`, tone: days <= 7 ? 'text-amber-600' : 'text-emerald-600' };
}
