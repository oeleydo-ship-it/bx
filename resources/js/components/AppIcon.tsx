import React from 'react';
import {
    FolderOpen,
    FolderKanban,
    Sparkles,
    FileType,
    PenTool,
    FilePlus,
    CalendarClock,
    Workflow,
    AppWindow,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
    FolderOpen,
    FolderKanban,
    Sparkles,
    FileType,
    PenTool,
    FilePlus,
    CalendarClock,
    Workflow,
};

export function AppIcon({
    icon,
    size = 'md',
    muted = false,
}: {
    icon: string;
    size?: 'sm' | 'md' | 'lg';
    muted?: boolean;
}) {
    const Icon = ICON_MAP[icon] ?? AppWindow;
    const sizeClasses = {
        sm: 'h-8 w-8 rounded-lg',
        md: 'h-11 w-11 rounded-xl',
        lg: 'h-14 w-14 rounded-2xl',
    }[size];
    const iconSizes = {
        sm: 'h-4 w-4',
        md: 'h-5 w-5',
        lg: 'h-7 w-7',
    }[size];

    return (
        <div
            className={cn(
                'flex shrink-0 items-center justify-center',
                sizeClasses,
                muted
                    ? 'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-300'
                    : 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white'
            )}
        >
            <Icon className={iconSizes} />
        </div>
    );
}
