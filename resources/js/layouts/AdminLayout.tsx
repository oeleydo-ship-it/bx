import { Link, router, usePage } from '@inertiajs/react';
import {
    Activity,
    ArrowLeft,
    Blocks,
    Building2,
    Check,
    CreditCard,
    DownloadCloud,
    HardDrive,
    FileCode2,
    LayoutDashboard,
    LogOut,
    Mail,
    Menu,
    ScrollText,
    Settings,
    Shield,
    Sparkles,
    Users,
    Wallet,
    X,
} from 'lucide-react';
import React, { useState } from 'react';
import { BrandLogo } from '@/components/AppHeader';
import { cn } from '@/lib/utils';
import type { PageProps } from '@/types';

interface AdminNavItem {
    label: string;
    href: string;
    exact?: boolean;
    icon: React.ReactNode;
}

interface AdminNavSection {
    title: string;
    items: AdminNavItem[];
}

const ADMIN_SECTIONS: AdminNavSection[] = [
    {
        title: 'Control Panel',
        items: [
            { label: 'Overview', href: '/admin', exact: true, icon: <LayoutDashboard className="h-4 w-4" /> },
        ],
    },
    {
        title: 'Accounts',
        items: [
            { label: 'Organizations', href: '/admin/organizations', icon: <Building2 className="h-4 w-4" /> },
            { label: 'Users', href: '/admin/users', icon: <Users className="h-4 w-4" /> },
        ],
    },
    {
        title: 'Platform',
        items: [
            { label: 'Applications', href: '/admin/applications', icon: <Blocks className="h-4 w-4" /> },
            { label: 'Subscription Plans', href: '/admin/plans', icon: <CreditCard className="h-4 w-4" /> },
            { label: 'AI Configuration', href: '/admin/ai-settings', icon: <Sparkles className="h-4 w-4" /> },
        ],
    },
    {
        title: 'Configuration',
        items: [
            { label: 'General & Logo', href: '/admin/settings/general', icon: <Settings className="h-4 w-4" /> },
            { label: 'Document Storage', href: '/admin/settings/storage', icon: <HardDrive className="h-4 w-4" /> },
            { label: 'SMTP / Email', href: '/admin/settings/smtp', icon: <Mail className="h-4 w-4" /> },
            { label: 'Payment Gateway', href: '/admin/settings/payment-gateway', icon: <Wallet className="h-4 w-4" /> },
        ],
    },
    {
        title: 'Operations',
        items: [
            { label: 'System Status', href: '/admin/system-status', icon: <Activity className="h-4 w-4" /> },
            { label: 'Platform Logs', href: '/admin/logs', icon: <FileCode2 className="h-4 w-4" /> },
            { label: 'Audit Logs', href: '/admin/audit-logs', icon: <ScrollText className="h-4 w-4" /> },
            { label: 'Version & Updates', href: '/admin/updates', icon: <DownloadCloud className="h-4 w-4" /> },
        ],
    },
];

export function AdminLayout({ children }: { children: React.ReactNode }) {
    const { url, props } = usePage<PageProps>();
    const { auth, flash, platform } = props;
    const [mobileOpen, setMobileOpen] = useState(false);

    const path = url.split('?')[0];

    const isActive = (item: AdminNavItem) =>
        item.exact ? path === item.href : path === item.href || path.startsWith(`${item.href}/`);

    const renderSidebar = () => (
        <nav aria-label="SuperAdmin Control Panel" className="space-y-5 p-4">
            {ADMIN_SECTIONS.map((section) => (
                <div key={section.title}>
                    <div className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        {section.title}
                    </div>
                    <ul className="space-y-0.5">
                        {section.items.map((item) => {
                            const active = isActive(item);
                            return (
                                <li key={item.href}>
                                    <Link
                                        href={item.href}
                                        onClick={() => setMobileOpen(false)}
                                        className={cn(
                                            'flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition',
                                            active
                                                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                                                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                                        )}
                                    >
                                        {item.icon}
                                        <span>{item.label}</span>
                                    </Link>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            ))}
        </nav>
    );

    return (
        <div className="flex h-dvh flex-col bg-slate-50 dark:bg-slate-950">
            {/* Dedicated SuperAdmin Control Panel Header (Separated from Tenant Top Header) */}
            <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 lg:px-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        onClick={() => setMobileOpen(true)}
                        className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
                        aria-label="Open Control Panel Menu"
                    >
                        <Menu className="h-5 w-5" />
                    </button>
                    <Link href="/admin" className="flex items-center gap-2.5">
                        <BrandLogo />
                    </Link>
                    <span className="hidden items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 sm:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        <Shield className="h-3 w-3 text-purple-600" />
                        SuperAdmin Control Panel
                    </span>
                    {platform?.version && (
                        <Link
                            href="/admin/updates"
                            className="hidden rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 md:inline-block dark:bg-emerald-900/30 dark:text-emerald-300"
                        >
                            v{platform.version}
                        </Link>
                    )}
                </div>

                <div className="flex items-center gap-3">
                    <Link
                        href="/dashboard"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Back to Workspace
                    </Link>
                    {auth.user && (
                        <div className="hidden items-center gap-2 border-l border-slate-200 pl-3 text-xs sm:flex dark:border-slate-800">
                            <span className="font-medium text-slate-700 dark:text-slate-200">
                                {auth.user.name}
                            </span>
                            <button
                                type="button"
                                onClick={() => router.post('/logout')}
                                className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                                title="Sign Out"
                            >
                                <LogOut className="h-4 w-4" />
                            </button>
                        </div>
                    )}
                </div>
            </header>

            {mobileOpen && (
                <div className="fixed inset-0 z-50 flex lg:hidden">
                    <div className="fixed inset-0 bg-slate-950/50" onClick={() => setMobileOpen(false)} />
                    <div className="relative z-10 flex w-72 flex-col overflow-y-auto bg-white dark:bg-slate-900">
                        <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
                            <span className="text-sm font-bold text-slate-900 dark:text-white">
                                Control Panel
                            </span>
                            <button
                                type="button"
                                onClick={() => setMobileOpen(false)}
                                className="rounded p-1 text-slate-500 hover:bg-slate-100"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>
                        {renderSidebar()}
                    </div>
                </div>
            )}

            <div className="flex min-h-0 flex-1">
                <aside className="hidden w-64 shrink-0 overflow-y-auto border-r border-slate-200 bg-white lg:block dark:border-slate-800 dark:bg-slate-900">
                    {renderSidebar()}
                </aside>

                <main className="min-w-0 flex-1 overflow-y-auto">
                    {(flash?.success || flash?.error) && (
                        <div className="px-6 pt-4">
                            {flash.success && (
                                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:border-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">
                                    <Check className="h-4 w-4 shrink-0" />
                                    {flash.success}
                                </div>
                            )}
                            {flash.error && (
                                <div className="mt-2 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-900/30 dark:text-rose-300">
                                    <X className="h-4 w-4 shrink-0" />
                                    {flash.error}
                                </div>
                            )}
                        </div>
                    )}
                    <div className="p-6">{children}</div>
                </main>
            </div>
        </div>
    );
}
