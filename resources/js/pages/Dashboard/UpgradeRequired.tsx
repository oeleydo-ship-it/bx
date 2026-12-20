import React from 'react';
import { Head, Link } from '@inertiajs/react';
import { ArrowLeft, Lock, Sparkles } from 'lucide-react';
import { AppShellLayout } from '@/layouts/AppShellLayout';
import { AppIcon } from '@/components/AppIcon';
import { Badge, Button, Card, CardContent } from '@/components/ui/primitives';
import { formatBytes, formatCurrency } from '@/lib/utils';
import type { ApplicationItem } from '@/types';

interface PlanRow {
    id: number;
    slug: string;
    name: string;
    description: string;
    monthly_price_cents: number;
    storage_limit_bytes: number;
    member_limit: number;
    active_request_limit: number;
    entitlements: { entitlement_key: string; is_enabled: boolean }[];
}

export default function UpgradeRequired({
    application,
    plans,
}: {
    application: ApplicationItem;
    plans: PlanRow[];
}) {
    const eligiblePlans = plans.filter((plan) =>
        plan.entitlements.some(
            (e) => e.entitlement_key === `app.${application.key}` && e.is_enabled
        )
    );

    return (
        <AppShellLayout>
            <Head title={`Upgrade for ${application.name}`} />

            <div className="page-body">
                <Card className="mb-8">
                    <CardContent className="flex flex-col items-start gap-5 p-7 sm:flex-row sm:items-center">
                        <AppIcon icon={application.icon} size="lg" />
                        <div className="flex-1">
                            <Badge variant="amber">
                                <Lock className="h-3 w-3" /> Plan Upgrade Required
                            </Badge>
                            <h1 className="mt-2 text-xl font-bold text-slate-900 dark:text-white">
                                Unlock {application.name} for your workspace
                            </h1>
                            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                                Your current subscription plan does not include {application.name}. Upgrade to one of
                                the plans below to enable instant access.
                            </p>
                        </div>
                        <Link href="/dashboard">
                            <Button variant="outline">
                                <ArrowLeft className="h-4 w-4" />
                                Back to Apps
                            </Button>
                        </Link>
                    </CardContent>
                </Card>

                <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
                    {eligiblePlans.map((plan) => (
                        <Card key={plan.id} className="flex flex-col justify-between p-6">
                            <div>
                                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                                    {plan.name}
                                </h3>
                                <p className="mt-1 text-xs text-slate-500">{plan.description}</p>
                                <div className="mt-4">
                                    <span className="text-3xl font-bold text-slate-900 dark:text-white">
                                        {formatCurrency(plan.monthly_price_cents)}
                                    </span>
                                    <span className="text-xs text-slate-500"> / month</span>
                                </div>
                                <ul className="mt-4 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                                    <li>• {formatBytes(plan.storage_limit_bytes)} storage</li>
                                    <li>• Up to {plan.member_limit} team members</li>
                                    <li>• {plan.active_request_limit} active client requests</li>
                                </ul>
                            </div>
                            <Link href="/settings/organization/billing" className="mt-6 block">
                                <Button className="w-full">
                                    <Sparkles className="h-3.5 w-3.5" />
                                    Upgrade to {plan.name}
                                </Button>
                            </Link>
                        </Card>
                    ))}
                </div>
            </div>
        </AppShellLayout>
    );
}
