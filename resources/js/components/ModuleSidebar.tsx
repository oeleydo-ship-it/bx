import React, { useState } from 'react';
import { Link, usePage } from '@inertiajs/react';
import {
    Activity,
    BarChart3,
    Bell,
    Building2,
    CalendarClock,
    ChevronDown,
    ChevronUp,
    Clock,
    CreditCard,
    FileCheck2,
    Files,
    FileText,
    Folder,
    HardDrive,
    LayoutDashboard,
    LayoutTemplate,
    Link2,
    PenTool,
    Search,
    Send,
    Settings,
    Share2,
    Shield,
    Sparkles,
    Star,
    Trash2,
    UserCheck,
    Users,
    Workflow,
} from 'lucide-react';
import { findActiveHref, type NavModule } from '@/lib/navigation';
import { cn, formatBytes } from '@/lib/utils';
import type { PageProps } from '@/types';

function resolveNavIcon(label: string, href: string) {
    const key = label.toLowerCase();
    if (key.includes('overview') || key === 'home') return LayoutDashboard;
    if (key.includes('my files') || key === 'my forms' || key.includes('all files')) return Files;
    if (key.includes('recent')) return Clock;
    if (key.includes('starred') || key.includes('favorite')) return Star;
    if (key.includes('folder')) return Folder;
    if (key.includes('shared with me')) return Users;
    if (key.includes('shared by me') || key.includes('sent')) return Send;
    if (key.includes('storage')) return HardDrive;
    if (key.includes('trash')) return Trash2;
    if (key.includes('setting') || key.includes('profile')) return Settings;
    if (key.includes('search')) return Search;
    if (key.includes('client')) return Users;
    if (key.includes('template')) return LayoutTemplate;
    if (key.includes('submission') || key.includes('review')) return FileCheck2;
    if (key.includes('request')) return FileText;
    if (key.includes('reminder') || key.includes('expir') || key.includes('renewal')) return CalendarClock;
    if (key.includes('activity') || key.includes('audit')) return Activity;
    if (key.includes('analytic') || key.includes('report')) return BarChart3;
    if (key.includes('integration')) return Link2;
    if (key.includes('notification')) return Bell;
    if (key.includes('signature') || href.includes('signatures')) return PenTool;
    if (key.includes('ai ')) return Sparkles;
    if (key.includes('workflow')) return Workflow;
    if (key.includes('billing') || key.includes('plan')) return CreditCard;
    if (key.includes('member') || key.includes('user')) return UserCheck;
    if (key.includes('organization')) return Building2;
    if (key.includes('security') || key.includes('admin')) return Shield;
    return FileText;
}

function resolveSectionIcon(title?: string) {
    const key = (title || '').toLowerCase();
    if (key.includes('sharing')) return Share2;
    if (key.includes('manage') || key.includes('platform')) return Settings;
    if (key.includes('collection') || key.includes('response')) return LayoutTemplate;
    return LayoutTemplate;
}

export function ModuleSidebar({ module }: { module: NavModule }) {
    const { url, props } = usePage<PageProps>();
    const { currentOrganization, usage } = props;
    const activeHref = findActiveHref(module, url);
    const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});

    const toggleSection = (key: string) => {
        setCollapsedSections((prev) => ({ ...prev, [key]: !prev[key] }));
    };

    return (
        <div className="flex min-h-full flex-col bg-sidebar pt-8 pb-6 dark:bg-slate-900">
            <div className="px-6 pb-2">
                {currentOrganization && (
                    <div
                        className="truncate text-lg font-semibold text-slate-900 dark:text-white"
                        title={currentOrganization.name}
                    >
                        {currentOrganization.name}
                    </div>
                )}
                <div className="mt-0.5 text-2xs font-medium text-nav uppercase dark:text-slate-400">
                    {module.title}
                </div>
            </div>

            <nav aria-label={module.title} className="mt-2 flex-1">
                {module.sections.map((section, index) => {
                    const sectionKey = section.title ?? `section-${index}`;
                    const isCollapsed = !!collapsedSections[sectionKey];
                    const SectionIcon = resolveSectionIcon(section.title);

                    return (
                        <div key={sectionKey} className={cn(index > 0 && 'mt-3 pt-2')}>
                            {section.title && (
                                <button
                                    type="button"
                                    onClick={() => toggleSection(sectionKey)}
                                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-2xs font-medium text-slate-900 uppercase hover:text-slate-900 dark:text-slate-300 cursor-pointer"
                                >
                                    {isCollapsed ? (
                                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-900" />
                                    ) : (
                                        <ChevronUp className="h-3.5 w-3.5 shrink-0 text-slate-900" />
                                    )}
                                    <SectionIcon className="h-4 w-4 shrink-0 text-slate-900" strokeWidth={1.75} />
                                    <span className="truncate">{section.title}</span>
                                </button>
                            )}

                            {!isCollapsed && (
                                <ul className="mt-0.5">
                                    {section.items.map((item) => {
                                        const isActive = item.href === activeHref;
                                        const ItemIcon = resolveNavIcon(item.label, item.href);

                                        return (
                                            <li key={item.href}>
                                                <Link
                                                    href={item.href}
                                                    aria-current={isActive ? 'page' : undefined}
                                                    className={cn(
                                                        'flex h-11 items-center gap-3 border-l-4 pr-4 pl-5 text-xs transition-colors',
                                                        isActive
                                                            ? 'border-nav bg-selected font-semibold dark:border-blue-300 text-slate-900 dark:bg-slate-800 dark:text-white'
                                                            : 'border-transparent font-normal text-slate-900 hover:bg-selected/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60'
                                                    )}
                                                >
                                                    <ItemIcon
                                                        className={cn(
                                                            'h-5 w-5 shrink-0',
                                                            isActive
                                                                ? 'text-slate-900 dark:text-white'
                                                                : 'text-slate-900 dark:text-slate-400'
                                                        )}
                                                        strokeWidth={1.75}
                                                    />
                                                    <span className="truncate">{item.label}</span>
                                                </Link>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </div>
                    );
                })}
            </nav>

            {module.key === 'documents' && usage && (
                <Link
                    href="/app/documents/storage"
                    className="mt-auto block border-t border-[#E6E5EA] px-6 pt-4 text-[12px] dark:border-slate-800"
                >
                    <span className="block font-semibold text-slate-900 dark:text-white">Storage</span>
                    <span className="mt-0.5 block text-nav dark:text-slate-300">
                        {formatBytes(usage.storage_used_bytes)} of {formatBytes(usage.storage_limit_bytes)}
                    </span>
                    <span className="mt-2 block h-1 w-full overflow-hidden rounded-[2px] bg-[#D1CFD8] dark:bg-slate-700">
                        <span
                            className="block h-full bg-[#26065D] dark:bg-blue-300"
                            style={{
                                width: `${Math.max(usage.storage_used_bytes > 0 ? 4 : 0, Math.min(100, usage.storage_percent))}%`,
                            }}
                        />
                    </span>
                </Link>
            )}
        </div>
    );
}
