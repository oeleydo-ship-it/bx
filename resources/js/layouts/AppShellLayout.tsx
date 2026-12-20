import React, { useEffect, useMemo, useState } from 'react';
import { Link, router, usePage } from '@inertiajs/react';
import { Check, Copy, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import type { PageProps } from '@/types';
import { AiAssistantDrawer } from '@/components/AiAssistantDrawer';
import { AppHeader, BrandLogo } from '@/components/AppHeader';
import { ModuleSidebar } from '@/components/ModuleSidebar';
import { buildModules, findActiveModule } from '@/lib/navigation';
import { cn } from '@/lib/utils';

/** Lets Inertia restore the scroll position of panes that scroll independently. */
const SCROLL_REGION = { 'scroll-region': '' };

/**
 * Application frame: modules in the top header, the active module's menu in the left
 * sidebar, and full-width page content. Pass `activeAppKey` when the URL alone does not
 * identify the module. `collapseSidebar` starts the module menu folded into a slim strip
 * (for wide editors); the user can still open it from there.
 */
export function AppShellLayout({
    children,
    activeAppKey,
    collapseSidebar = false,
}: {
    children: React.ReactNode;
    activeAppKey?: string;
    collapseSidebar?: boolean;
}) {
    const { url, props } = usePage<PageProps>();
    const { flash, launcherApps, auth, currentOrganization } = props;
    const [mobileNavOpen, setMobileNavOpen] = useState(false);
    const [assistantOpen, setAssistantOpen] = useState(false);
    const [sidebarExpanded, setSidebarExpanded] = useState(false);

    const modules = useMemo(() => buildModules(props), [launcherApps, auth, currentOrganization]);
    const activeModule = modules.find((module) => module.key === activeAppKey) ?? findActiveModule(modules, url);

    useEffect(() => router.on('navigate', () => setMobileNavOpen(false)), []);

    return (
        <div className="app-shell flex h-dvh flex-col bg-white dark:bg-slate-950">
            <AppHeader
                modules={modules}
                activeModuleKey={activeModule?.key}
                onOpenNavigation={() => setMobileNavOpen(true)}
                onOpenAssistant={() => setAssistantOpen(true)}
            />

            {mobileNavOpen && (
                <div className="fixed inset-0 z-50 flex lg:hidden">
                    <div className="fixed inset-0 bg-slate-950/50" onClick={() => setMobileNavOpen(false)} />
                    <div className="relative z-10 flex w-[280px] max-w-[85vw] flex-col overflow-y-auto bg-slate-50 dark:bg-slate-900">
                        <div className="flex h-16 shrink-0 items-center justify-between border-b border-line bg-white pr-3 pl-6 dark:border-slate-700 dark:bg-slate-900">
                            <BrandLogo />
                            <button
                                type="button"
                                onClick={() => setMobileNavOpen(false)}
                                aria-label="Close navigation"
                                className="flex h-10 w-10 items-center justify-center rounded-md text-nav hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>
                        <nav
                            aria-label="Modules"
                            className="shrink-0 border-b border-line bg-white py-2 dark:border-slate-700 dark:bg-slate-900"
                        >
                            {modules.map((module) => (
                                <Link
                                    key={module.key}
                                    href={module.href}
                                    className={cn(
                                        'flex h-11 items-center px-6 text-sm text-nav dark:text-slate-200',
                                        module.key === activeModule?.key &&
                                            'font-semibold text-slate-900 dark:text-white'
                                    )}
                                >
                                    {module.label}
                                </Link>
                            ))}
                        </nav>
                        {activeModule && <ModuleSidebar module={activeModule} />}
                    </div>
                </div>
            )}

            <div className="flex min-h-0 flex-1">
                {activeModule && collapseSidebar && (
                    <aside
                        {...SCROLL_REGION}
                        className={cn(
                            'hidden shrink-0 overflow-y-auto bg-sidebar lg:block dark:bg-slate-900',
                            sidebarExpanded ? 'w-[280px]' : 'w-14'
                        )}
                    >
                        {sidebarExpanded ? (
                            <>
                                <div className="flex justify-end px-3 pt-3">
                                    <button
                                        type="button"
                                        onClick={() => setSidebarExpanded(false)}
                                        aria-label="Hide menu"
                                        title="Hide menu"
                                        className="flex h-9 w-9 items-center justify-center rounded-md text-nav hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                                    >
                                        <PanelLeftClose className="h-5 w-5" />
                                    </button>
                                </div>
                                <ModuleSidebar module={activeModule} />
                            </>
                        ) : (
                            <div className="flex justify-center pt-4">
                                <button
                                    type="button"
                                    onClick={() => setSidebarExpanded(true)}
                                    aria-label={`Show ${activeModule.label} menu`}
                                    title={`Show ${activeModule.label} menu`}
                                    className="flex h-9 w-9 items-center justify-center rounded-md text-nav hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                    <PanelLeftOpen className="h-5 w-5" />
                                </button>
                            </div>
                        )}
                    </aside>
                )}
                {activeModule && !collapseSidebar && (
                    <aside
                        {...SCROLL_REGION}
                        className="hidden w-[280px] shrink-0 overflow-y-auto bg-sidebar lg:block dark:bg-slate-900"
                    >
                        <ModuleSidebar module={activeModule} />
                    </aside>
                )}
                <main {...SCROLL_REGION} className="min-w-0 flex-1 overflow-y-auto">
                    <FlashBanner success={flash?.success} error={flash?.error} />
                    {children}
                </main>
            </div>

            <AppFooter />

            <AiAssistantDrawer open={assistantOpen} onClose={() => setAssistantOpen(false)} />
        </div>
    );
}

/** Result of the last action, with one-click copy when the message contains a link. */
function FlashBanner({ success, error }: { success?: string | null; error?: string | null }) {
    const [copied, setCopied] = useState(false);
    const message = error || success;

    if (!message) {
        return null;
    }

    const link = message.match(/https?:\/\/[^\s]+/)?.[0];

    return (
        <div
            role={error ? 'alert' : 'status'}
            className={cn(
                'flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs font-medium sm:px-6 lg:px-12',
                error
                    ? 'bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200'
                    : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
            )}
        >
            <span className="break-all">{message}</span>
            {link && (
                <button
                    type="button"
                    onClick={() => {
                        navigator.clipboard?.writeText(link);
                        setCopied(true);
                        setTimeout(() => setCopied(false), 2000);
                    }}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-field bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-100 cursor-pointer"
                >
                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    {copied ? 'Copied' : 'Copy Link'}
                </button>
            )}
        </div>
    );
}

function AppFooter() {
    const { currentOrganization } = usePage<PageProps>().props;

    return (
        <footer className="hidden h-[51px] shrink-0 items-center justify-between border-t border-line bg-white px-6 text-[10px] text-slate-900 md:flex dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
            <span className="flex flex-1 items-center gap-1.5">
                Powered by <BrandLogo size="sm" />
            </span>
            {currentOrganization && (
                <nav aria-label="Footer" className="flex items-center divide-x divide-slate-200 dark:divide-slate-700">
                    <Link href="/settings/organization" className="px-2.5 hover:underline">
                        Organization
                    </Link>
                    <Link href="/settings/organization/billing" className="px-2.5 hover:underline">
                        Plan and Billing
                    </Link>
                    <Link href="/settings/profile" className="px-2.5 hover:underline">
                        Security
                    </Link>
                </nav>
            )}
            <span className="flex-1 text-right">
                Copyright © {new Date().getFullYear()} BoxDocuments. All rights reserved
            </span>
        </footer>
    );
}
