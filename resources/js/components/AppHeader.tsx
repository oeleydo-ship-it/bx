import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, router, usePage } from '@inertiajs/react';
import {
    Bell,
    Check,
    ChevronDown,
    HelpCircle,
    Layers,
    LogOut,
    Menu,
    Moon,
    Plus,
    Search,
    Shield,
    Sparkles,
    Sun,
    User as UserIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { NavModule } from '@/lib/navigation';
import type { PageProps } from '@/types';

interface HeaderNotification {
    id: string;
    read_at: string | null;
    created_at: string;
    data: { title?: string; body?: string; action_url?: string };
}

type HeaderMenu = 'more' | 'notifications' | 'user';

const ICON_BUTTON =
    'relative flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-nav hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer';
const MENU_PANEL =
    'absolute right-0 top-full z-50 mt-2 rounded-md border border-card-line bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900';
const MENU_ITEM =
    'flex w-full items-center gap-3 px-4 py-2 text-left text-xs text-slate-900 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer';

const MORE_WIDTH = 72;

export function BrandLogo({ size = 'md' }: { size?: 'sm' | 'md' }) {
    const { platform } = usePage<PageProps>().props;
    const brandName = platform?.name || 'BoxDocuments';
    const logoUrl = platform?.logo_url;

    return (
        <span className="inline-flex items-center gap-1.5 text-slate-950 dark:text-white">
            {logoUrl ? (
                <img
                    src={logoUrl}
                    alt={brandName}
                    className={cn(
                        'rounded-xs object-contain',
                        size === 'md' ? 'h-6 w-6' : 'h-3.5 w-3.5'
                    )}
                />
            ) : (
                <span
                    className={cn(
                        'flex items-center justify-center rounded-xs bg-blue-600 text-white',
                        size === 'md' ? 'h-6 w-6' : 'h-3 w-3'
                    )}
                >
                    <Layers className={size === 'md' ? 'h-4 w-4' : 'h-2 w-2'} />
                </span>
            )}
            <span className={cn('font-semibold', size === 'md' ? 'text-lg tracking-tight' : 'text-[10px] leading-4')}>
                {brandName}
            </span>
        </span>
    );
}

/** How many modules fit on one line; the rest move into the "More" menu. */
function useVisibleModuleCount(modules: NavModule[]) {
    const containerRef = useRef<HTMLElement>(null);
    const measureRef = useRef<HTMLDivElement>(null);
    const [visibleCount, setVisibleCount] = useState(modules.length);
    const labels = modules.map((module) => module.label).join('|');

    useLayoutEffect(() => {
        const container = containerRef.current;
        const measure = measureRef.current;
        if (!container || !measure) {
            return;
        }

        const update = () => {
            const gap = parseFloat(getComputedStyle(measure).columnGap) || 0;
            const widths = Array.from(measure.children, (child) => child.getBoundingClientRect().width);
            const available = container.clientWidth;
            const total = widths.reduce((sum, width) => sum + width, 0) + gap * (widths.length - 1);

            if (total <= available) {
                setVisibleCount(widths.length);
                return;
            }

            let used = MORE_WIDTH;
            let count = 0;
            for (const width of widths) {
                used += width + gap;
                if (used > available) {
                    break;
                }
                count++;
            }
            setVisibleCount(count);
        };

        update();
        const observer = new ResizeObserver(update);
        observer.observe(container);
        observer.observe(measure);

        return () => observer.disconnect();
    }, [labels]);

    return { containerRef, measureRef, visibleCount };
}

export function AppHeader({
    modules,
    activeModuleKey,
    onOpenNavigation,
    onOpenAssistant,
}: {
    modules: NavModule[];
    activeModuleKey?: string;
    onOpenNavigation: () => void;
    onOpenAssistant: () => void;
}) {
    const { auth, currentOrganization, organizations, usage, unreadNotificationsCount } =
        usePage<PageProps>().props;
    const [openMenu, setOpenMenu] = useState<HeaderMenu | null>(null);
    const [notifications, setNotifications] = useState<HeaderNotification[]>([]);
    const [darkMode, setDarkMode] = useState(false);
    const { containerRef, measureRef, visibleCount } = useVisibleModuleCount(modules);

    const visibleModules = modules.slice(0, visibleCount);
    const overflowModules = modules.slice(visibleCount);
    const closeMenu = () => setOpenMenu(null);

    useEffect(() => {
        const isDark = localStorage.getItem('boxdocs-theme') === 'dark';
        setDarkMode(isDark);
        document.documentElement.classList.toggle('dark', isDark);
    }, []);

    useEffect(() => {
        if (!openMenu) {
            return;
        }
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setOpenMenu(null);
            }
        };
        document.addEventListener('keydown', onKeyDown);

        return () => document.removeEventListener('keydown', onKeyDown);
    }, [openMenu]);

    const toggleMenu = (menu: HeaderMenu) => setOpenMenu((current) => (current === menu ? null : menu));

    const toggleTheme = () => {
        const next = !darkMode;
        setDarkMode(next);
        localStorage.setItem('boxdocs-theme', next ? 'dark' : 'light');
        document.documentElement.classList.toggle('dark', next);
    };

    const toggleNotifications = async () => {
        const isOpening = openMenu !== 'notifications';
        toggleMenu('notifications');
        if (!isOpening) {
            return;
        }
        try {
            const response = await fetch('/notifications', { headers: { Accept: 'application/json' } });
            if (response.ok) {
                const json = await response.json();
                setNotifications(json.notifications || []);
            }
        } catch {
            // Keep the last known list when the network is unavailable
        }
    };

    const openNotification = (notification: HeaderNotification) => {
        router.post(
            `/notifications/${notification.id}/read`,
            {},
            {
                onFinish: () => {
                    closeMenu();
                    if (notification.data?.action_url) {
                        window.location.href = notification.data.action_url;
                    }
                },
            }
        );
    };

    return (
        <header className="relative z-40 flex h-16 shrink-0 items-center border-b border-line bg-white pr-4 pl-4 sm:pr-7 lg:pl-[26px] dark:border-slate-700 dark:bg-slate-900">
            {openMenu && <div className="fixed inset-0" onClick={closeMenu} />}

            <button
                type="button"
                onClick={onOpenNavigation}
                aria-label="Open navigation"
                className={cn(ICON_BUTTON, '-ml-2 lg:hidden')}
            >
                <Menu className="h-5 w-5" />
            </button>

            <Link href="/dashboard" aria-label="BoxDocuments home" className="shrink-0 lg:mr-10">
                <BrandLogo />
            </Link>

            {/* Modules */}
            <nav ref={containerRef} aria-label="Modules" className="relative hidden h-full min-w-0 flex-1 lg:block">
                <div
                    ref={measureRef}
                    aria-hidden="true"
                    className="pointer-events-none invisible absolute flex gap-6 text-base font-semibold whitespace-nowrap min-[1800px]:gap-12"
                >
                    {modules.map((module) => (
                        <span key={module.key}>{module.label}</span>
                    ))}
                </div>

                <div className="flex h-full items-center gap-6 min-[1800px]:gap-12">
                    {visibleModules.map((module) => {
                        const isActive = module.key === activeModuleKey;

                        return (
                            <Link
                                key={module.key}
                                href={module.href}
                                title={module.title}
                                aria-current={isActive ? 'true' : undefined}
                                className={cn(
                                    'relative flex h-full items-center text-base whitespace-nowrap transition-colors hover:text-nav-active dark:hover:text-white',
                                    isActive
                                        ? 'font-semibold text-nav-active after:absolute after:-inset-x-3 min-[1800px]:after:-inset-x-6 after:bottom-0 after:h-[3px] after:bg-nav-active dark:text-white dark:after:bg-blue-300'
                                        : 'font-medium text-nav dark:text-slate-300'
                                )}
                            >
                                {module.label}
                            </Link>
                        );
                    })}

                    {overflowModules.length > 0 && (
                        <div className="relative flex h-full items-center">
                            <button
                                type="button"
                                onClick={() => toggleMenu('more')}
                                aria-expanded={openMenu === 'more'}
                                className="flex items-center gap-1 text-base font-semibold text-nav hover:text-slate-900 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                            >
                                More
                                <ChevronDown className="h-4 w-4" />
                            </button>
                            {openMenu === 'more' && (
                                <div className={cn(MENU_PANEL, 'mt-0 w-56 py-2')}>
                                    {overflowModules.map((module) => (
                                        <Link
                                            key={module.key}
                                            href={module.href}
                                            onClick={closeMenu}
                                            className={cn(
                                                MENU_ITEM,
                                                module.key === activeModuleKey && 'font-semibold'
                                            )}
                                        >
                                            {module.title}
                                        </Link>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </nav>

            {/* Utilities */}
            <div className="ml-auto flex shrink-0 items-center lg:ml-6">
                <Link href="/search" aria-label="Search" title="Search" className={cn(ICON_BUTTON, 'hidden sm:flex')}>
                    <Search className="h-5 w-5" />
                </Link>
                <button
                    type="button"
                    onClick={() => {
                        closeMenu();
                        onOpenAssistant();
                    }}
                    aria-label="Ask AI"
                    title="Ask AI"
                    className={ICON_BUTTON}
                >
                    <Sparkles className="h-5 w-5" />
                </button>

                <div className="relative">
                    <button
                        type="button"
                        onClick={toggleNotifications}
                        aria-label="Notifications"
                        aria-expanded={openMenu === 'notifications'}
                        title="Notifications"
                        className={ICON_BUTTON}
                    >
                        <Bell className="h-5 w-5" />
                        {unreadNotificationsCount > 0 && (
                            <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-semibold text-white">
                                {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                            </span>
                        )}
                    </button>

                    {openMenu === 'notifications' && (
                        <div className={cn(MENU_PANEL, '-right-16 w-80 max-w-[90vw] sm:right-0 sm:w-96')}>
                            <div className="flex items-center justify-between border-b border-card-rule px-4 py-3 dark:border-slate-700">
                                <span className="text-base font-medium text-slate-900 dark:text-white">
                                    Notifications
                                </span>
                                {unreadNotificationsCount > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            router.post('/notifications/read-all');
                                            closeMenu();
                                        }}
                                        className="text-xs text-blue-600 underline dark:text-blue-300 cursor-pointer"
                                    >
                                        Mark all read
                                    </button>
                                )}
                            </div>
                            <div className="max-h-96 divide-y divide-slate-200 overflow-y-auto dark:divide-slate-700">
                                {notifications.length === 0 ? (
                                    <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-300">
                                        No notifications yet.
                                    </p>
                                ) : (
                                    notifications.map((notification) => (
                                        <button
                                            key={notification.id}
                                            type="button"
                                            onClick={() => openNotification(notification)}
                                            className={cn(
                                                'block w-full px-4 py-3 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer',
                                                !notification.read_at && 'bg-blue-50 dark:bg-slate-800'
                                            )}
                                        >
                                            <span className="block font-medium text-slate-900 dark:text-white">
                                                {notification.data?.title || 'Notification'}
                                            </span>
                                            {notification.data?.body && (
                                                <span className="mt-0.5 line-clamp-2 text-slate-500 dark:text-slate-300">
                                                    {notification.data.body}
                                                </span>
                                            )}
                                        </button>
                                    ))
                                )}
                            </div>
                        </div>
                    )}
                </div>

                <button
                    type="button"
                    onClick={() =>
                        alert(
                            'BoxDocuments Help Center: Manage documents, share securely, and collect client files via Client Portal.'
                        )
                    }
                    aria-label="Help"
                    title="Help"
                    className={cn(ICON_BUTTON, 'hidden sm:flex')}
                >
                    <HelpCircle className="h-5 w-5" />
                </button>

                {auth.user && (
                    <div className="relative ml-3">
                        <button
                            type="button"
                            onClick={() => toggleMenu('user')}
                            aria-label="Account menu"
                            aria-expanded={openMenu === 'user'}
                            className="flex h-10 w-10 items-center justify-center rounded-full bg-avatar text-base font-medium text-avatar-ink cursor-pointer"
                        >
                            {auth.user.name.slice(0, 2).toUpperCase()}
                        </button>

                        {openMenu === 'user' && (
                            <div className={cn(MENU_PANEL, 'max-h-[80vh] w-72 overflow-y-auto')}>
                                <div className="border-b border-card-rule px-4 py-3 dark:border-slate-700">
                                    <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                                        {auth.user.name}
                                    </p>
                                    <p className="truncate text-xs text-slate-500 dark:text-slate-300">
                                        {auth.user.email}
                                    </p>
                                </div>

                                <div className="border-b border-card-rule py-2 dark:border-slate-700">
                                    <p className="px-4 py-1 text-2xs font-medium text-slate-900 uppercase dark:text-white">
                                        Workspaces
                                    </p>
                                    {organizations.map((organization) => (
                                        <button
                                            key={organization.id}
                                            type="button"
                                            onClick={() => {
                                                closeMenu();
                                                router.post(`/organizations/${organization.id}/switch`);
                                            }}
                                            className={cn(MENU_ITEM, 'justify-between')}
                                        >
                                            <span className="truncate">{organization.name}</span>
                                            {organization.id === currentOrganization?.id && (
                                                <Check className="h-4 w-4 shrink-0" />
                                            )}
                                        </button>
                                    ))}
                                    <Link href="/organizations/create" onClick={closeMenu} className={MENU_ITEM}>
                                        <Plus className="h-4 w-4" />
                                        Create Workspace
                                    </Link>
                                </div>

                                <div className="py-2">
                                    {usage?.plan && (
                                        <Link
                                            href="/settings/organization/billing"
                                            onClick={closeMenu}
                                            className={cn(MENU_ITEM, 'justify-between')}
                                        >
                                            Current plan
                                            <span className="font-medium">{usage.plan.name}</span>
                                        </Link>
                                    )}
                                    {auth.user.is_super_admin && (
                                        <Link href="/admin" onClick={closeMenu} className={MENU_ITEM}>
                                            <Shield className="h-4 w-4 text-purple-600" />
                                            SuperAdmin Control Panel
                                        </Link>
                                    )}
                                    <Link href="/settings/profile" onClick={closeMenu} className={MENU_ITEM}>
                                        <UserIcon className="h-4 w-4" />
                                        Profile and Security
                                    </Link>
                                    <button type="button" onClick={toggleTheme} className={MENU_ITEM}>
                                        {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                                        {darkMode ? 'Light theme' : 'Dark theme'}
                                    </button>
                                    <button type="button" onClick={() => router.post('/logout')} className={MENU_ITEM}>
                                        <LogOut className="h-4 w-4" />
                                        Sign Out
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </header>
    );
}
