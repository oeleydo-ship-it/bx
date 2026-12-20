import React from 'react';
import { Head, Link, useForm } from '@inertiajs/react';
import { AuthLayout } from '@/layouts/AuthLayout';
import { Button, Input, Label, Select } from '@/components/ui/primitives';
import { formatCurrency } from '@/lib/utils';

interface PlanOption {
    id: number;
    slug: string;
    name: string;
    monthly_price_cents: number;
}

export default function Register({ plans }: { plans: PlanOption[] }) {
    const { data, setData, post, processing, errors } = useForm({
        name: '',
        email: '',
        organization_name: '',
        plan: 'starter',
        password: '',
        password_confirmation: '',
    });

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        post('/register');
    };

    return (
        <AuthLayout
            title="Create your BoxDocuments account"
            subtitle="Set up your organization workspace in seconds."
        >
            <Head title="Register" />

            <form onSubmit={submit} className="space-y-4">
                <div>
                    <Label htmlFor="name">Full Name</Label>
                    <Input
                        id="name"
                        value={data.name}
                        onChange={(e) => setData('name', e.target.value)}
                        placeholder="Jane Doe"
                        required
                        className="mt-1"
                    />
                    {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name}</p>}
                </div>

                <div>
                    <Label htmlFor="email">Work Email</Label>
                    <Input
                        id="email"
                        type="email"
                        value={data.email}
                        onChange={(e) => setData('email', e.target.value)}
                        placeholder="jane@company.com"
                        required
                        className="mt-1"
                    />
                    {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email}</p>}
                </div>

                <div>
                    <Label htmlFor="organization_name">Organization / Workspace Name</Label>
                    <Input
                        id="organization_name"
                        value={data.organization_name}
                        onChange={(e) => setData('organization_name', e.target.value)}
                        placeholder="Acme Advisory LLC"
                        required
                        className="mt-1"
                    />
                    {errors.organization_name && (
                        <p className="mt-1 text-xs text-red-600">{errors.organization_name}</p>
                    )}
                </div>

                <div>
                    <Label htmlFor="plan">Starting Plan</Label>
                    <Select
                        id="plan"
                        value={data.plan}
                        onChange={(e) => setData('plan', e.target.value)}
                        className="mt-1"
                    >
                        {plans.map((p) => (
                            <option key={p.slug} value={p.slug}>
                                {p.name} — {formatCurrency(p.monthly_price_cents)}/mo
                            </option>
                        ))}
                    </Select>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                        <Label htmlFor="password">Password</Label>
                        <Input
                            id="password"
                            type="password"
                            value={data.password}
                            onChange={(e) => setData('password', e.target.value)}
                            required
                            className="mt-1"
                        />
                        {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password}</p>}
                    </div>
                    <div>
                        <Label htmlFor="password_confirmation">Confirm Password</Label>
                        <Input
                            id="password_confirmation"
                            type="password"
                            value={data.password_confirmation}
                            onChange={(e) => setData('password_confirmation', e.target.value)}
                            required
                            className="mt-1"
                        />
                    </div>
                </div>

                <Button type="submit" disabled={processing} className="w-full">
                    {processing ? 'Creating workspace...' : 'Create Workspace'}
                </Button>
            </form>

            <p className="mt-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Already have an account?{' '}
                <Link href="/login" className="font-medium text-blue-600 underline dark:text-blue-400">
                    Sign in
                </Link>
            </p>
        </AuthLayout>
    );
}
