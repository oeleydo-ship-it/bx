import React from 'react';
import { cn } from '@/lib/utils';

/** One plan limit and how much of it the workspace has used. */
export interface PlanQuota {
    key: string;
    label: string;
    period: 'month' | 'total';
    used: number;
    limit: number | null;
    included: boolean;
}

/** A labelled usage bar; amber from 80% and red once the limit is reached. */
export function UsageMeter({
    label,
    used,
    limit,
    usedText,
    limitText,
    note,
}: {
    label: React.ReactNode;
    used: number;
    limit: number | null;
    usedText?: string;
    limitText?: string;
    note?: string;
}) {
    const percent = limit && limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
    const full = limit !== null && limit > 0 && used >= limit;

    return (
        <div>
            <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-[#191823] dark:text-slate-100">{label}</span>
                <span className={cn('shrink-0 text-xs', full ? 'font-semibold text-red-700' : 'text-[#5B5966] dark:text-slate-400')}>
                    {usedText ?? used.toLocaleString()} of {limit === null ? 'unlimited' : (limitText ?? limit.toLocaleString())}
                </span>
            </div>
            {limit !== null && (
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#ECEBF0] dark:bg-slate-800">
                    <div
                        className={cn('h-full rounded-full', full ? 'bg-red-600' : percent >= 80 ? 'bg-amber-500' : 'bg-[#26065D] dark:bg-blue-400')}
                        style={{ width: `${Math.max(percent, used > 0 ? 2 : 0)}%` }}
                    />
                </div>
            )}
            {note && <p className="mt-1 text-xs text-[#5B5966] dark:text-slate-400">{note}</p>}
        </div>
    );
}

/** Per-app plan limits as usage bars; monthly ones say so. */
export function QuotaMeters({ quotas }: { quotas: PlanQuota[] }) {
    return (
        <>
            {quotas
                .filter((quota) => quota.included)
                .map((quota) => (
                    <UsageMeter
                        key={quota.key}
                        label={quota.period === 'month' ? `${quota.label} this month` : quota.label}
                        used={quota.used}
                        limit={quota.limit}
                    />
                ))}
        </>
    );
}
