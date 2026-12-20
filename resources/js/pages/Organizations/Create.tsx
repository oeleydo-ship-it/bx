import React from 'react';
import { Head, useForm } from '@inertiajs/react';
import { AuthLayout } from '@/layouts/AuthLayout';
import { Button, Input, Label, Select } from '@/components/ui/primitives';
import { formatCurrency } from '@/lib/utils';

interface PlanRow {
    id: number;
    slug: string;
    name: string;
    monthly_price_cents: number;
}

export default function CreateOrganization({ plans }: { plans: PlanRow[] }) {
    const { data, setData, post, processing, errors } = useForm({
        name: '',
        industry: '',
        country: '',
        plan: 'starter',
    });

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        post('/organizations');
    };

    return (
        <AuthLayout
            title="Create a new workspace"
            subtitle="Organizations keep your documents, clients, billing, and team completely isolated."
        >
            <Head title="Create Workspace" />
            <form onSubmit={submit} className="space-y-4">
                <div>
                    <Label htmlFor="name">Organization Name</Label>
                    <Input
                        id="name"
                        value={data.name}
                        onChange={(e) => setData('name', e.target.value)}
                        placeholder="Horizon Accounting LLP"
                        required
                        className="mt-1"
                    />
                    {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name}</p>}
                </div>

                <div>
                    <Label htmlFor="industry">Industry (Optional)</Label>
                    <Input
                        id="industry"
                        value={data.industry}
                        onChange={(e) => setData('industry', e.target.value)}
                        placeholder="Accounting, Legal, Real Estate..."
                        className="mt-1"
                    />
                </div>

                <div>
                    <Label htmlFor="country">Country (Optional)</Label>
                    <Input
                        id="country"
                        value={data.country}
                        onChange={(e) => setData('country', e.target.value)}
                        placeholder="United Arab Emirates"
                        className="mt-1"
                    />
                </div>

                <div>
                    <Label htmlFor="plan">Subscription Plan</Label>
                    <Select
                        id="plan"
                        value={data.plan}
                        onChange={(e) => setData('plan', e.target.value)}
                        className="mt-1"
                    >
                        {plans.map((p) => (
                            <option key={p.slug} value={p.slug}>
                                {p.name} — {formatCurrency(p.monthly_price_cents)}/month
                            </option>
                        ))}
                    </Select>
                </div>

                <Button type="submit" disabled={processing} className="w-full">
                    {processing ? 'Creating...' : 'Create Workspace'}
                </Button>
            </form>
        </AuthLayout>
    );
}
