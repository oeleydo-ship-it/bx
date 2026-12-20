import React from 'react';
import { Head, useForm, usePage } from '@inertiajs/react';
import { ShieldCheck } from 'lucide-react';
import { AuthLayout } from '@/layouts/AuthLayout';
import { Button, Input, Label } from '@/components/ui/primitives';
import type { PageProps } from '@/types';

/**
 * First-run setup: shown on a fresh installation until the Super Admin account exists.
 */
export default function SetupWelcome() {
    const { flash } = usePage<PageProps>().props;
    const { data, setData, post, processing, errors } = useForm({
        name: '',
        email: '',
        password: '',
        password_confirmation: '',
        organization_name: '',
    });

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        post('/setup');
    };

    return (
        <AuthLayout
            title="Set up your installation"
            subtitle="Create the Super Admin account. It manages plans, settings and every workspace on this installation."
        >
            <Head title="First-time setup" />

            <div className="mb-5 flex items-start gap-3 rounded-lg border border-[#E3E1E8] bg-[#F7F6F9] p-3 text-xs text-[#5B5966] dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#26065D] dark:text-violet-300" />
                <p>
                    This page only appears once. After the account is created, setup closes and everyone signs in
                    normally.
                </p>
            </div>

            {flash?.error && (
                <div className="mb-4 rounded-lg bg-red-50 p-3 text-xs font-medium text-red-700 dark:bg-red-950/50 dark:text-red-300">
                    {flash.error}
                </div>
            )}

            <form onSubmit={submit} className="space-y-4">
                <div>
                    <Label htmlFor="setup-name">Your name</Label>
                    <Input
                        id="setup-name"
                        value={data.name}
                        onChange={(e) => setData('name', e.target.value)}
                        autoComplete="name"
                        required
                        autoFocus
                        className="mt-1"
                    />
                    {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name}</p>}
                </div>

                <div>
                    <Label htmlFor="setup-email">Email</Label>
                    <Input
                        id="setup-email"
                        type="email"
                        value={data.email}
                        onChange={(e) => setData('email', e.target.value)}
                        autoComplete="email"
                        placeholder="you@company.com"
                        required
                        className="mt-1"
                    />
                    {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email}</p>}
                </div>

                <div>
                    <Label htmlFor="setup-password">Password</Label>
                    <Input
                        id="setup-password"
                        type="password"
                        value={data.password}
                        onChange={(e) => setData('password', e.target.value)}
                        autoComplete="new-password"
                        required
                        className="mt-1"
                    />
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        At least 10 characters, with upper and lower case letters and a number.
                    </p>
                    {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password}</p>}
                </div>

                <div>
                    <Label htmlFor="setup-password-confirmation">Confirm password</Label>
                    <Input
                        id="setup-password-confirmation"
                        type="password"
                        value={data.password_confirmation}
                        onChange={(e) => setData('password_confirmation', e.target.value)}
                        autoComplete="new-password"
                        required
                        className="mt-1"
                    />
                </div>

                <div>
                    <Label htmlFor="setup-organization">
                        First workspace name <span className="font-normal text-slate-500">(optional)</span>
                    </Label>
                    <Input
                        id="setup-organization"
                        value={data.organization_name}
                        onChange={(e) => setData('organization_name', e.target.value)}
                        placeholder="e.g. Apex Advisory Group"
                        className="mt-1"
                    />
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Creates a workspace on the Business plan so you can start using the apps straight away.
                    </p>
                    {errors.organization_name && (
                        <p className="mt-1 text-xs text-red-600">{errors.organization_name}</p>
                    )}
                </div>

                <Button type="submit" disabled={processing} className="w-full">
                    {processing ? 'Creating account...' : 'Create Super Admin account'}
                </Button>
            </form>
        </AuthLayout>
    );
}
