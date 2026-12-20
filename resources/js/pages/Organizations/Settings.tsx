import React from 'react';
import { Head, useForm } from '@inertiajs/react';
import { AppShellLayout } from '@/layouts/AppShellLayout';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label, Textarea } from '@/components/ui/primitives';

interface OrgData {
    id: string;
    name: string;
    slug: string;
    industry: string | null;
    website: string | null;
    phone: string | null;
    address: string | null;
    country: string | null;
}

export default function OrganizationSettings({ organization }: { organization: OrgData }) {
    const { data, setData, put, processing, errors } = useForm({
        name: organization.name || '',
        industry: organization.industry || '',
        website: organization.website || '',
        phone: organization.phone || '',
        address: organization.address || '',
        country: organization.country || '',
    });

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        put('/settings/organization');
    };

    return (
        <AppShellLayout>
            <Head title="Organization Settings" />

            <div className="page-body">
                <div className="mb-6 flex items-center justify-between">
                    <div>
                        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Organization Settings</h1>
                        <p className="text-xs text-slate-500">Manage your workspace profile and details.</p>
                    </div>
                </div>

                <Card>
                    <CardHeader>
                        <CardTitle>Workspace Profile</CardTitle>
                        <CardDescription>
                            This information is displayed in your workspace header and branded Client Portal links.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form onSubmit={submit} className="space-y-4">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <Label htmlFor="name">Organization Name</Label>
                                    <Input
                                        id="name"
                                        value={data.name}
                                        onChange={(e) => setData('name', e.target.value)}
                                        required
                                        className="mt-1"
                                    />
                                    {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name}</p>}
                                </div>
                                <div>
                                    <Label htmlFor="industry">Industry</Label>
                                    <Input
                                        id="industry"
                                        value={data.industry}
                                        onChange={(e) => setData('industry', e.target.value)}
                                        className="mt-1"
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="website">Website</Label>
                                    <Input
                                        id="website"
                                        type="url"
                                        value={data.website}
                                        onChange={(e) => setData('website', e.target.value)}
                                        placeholder="https://example.com"
                                        className="mt-1"
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="phone">Phone</Label>
                                    <Input
                                        id="phone"
                                        value={data.phone}
                                        onChange={(e) => setData('phone', e.target.value)}
                                        className="mt-1"
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="country">Country</Label>
                                    <Input
                                        id="country"
                                        value={data.country}
                                        onChange={(e) => setData('country', e.target.value)}
                                        className="mt-1"
                                    />
                                </div>
                            </div>

                            <div>
                                <Label htmlFor="address">Business Address</Label>
                                <Textarea
                                    id="address"
                                    value={data.address}
                                    onChange={(e) => setData('address', e.target.value)}
                                    className="mt-1"
                                />
                            </div>

                            <div className="flex justify-end">
                                <Button type="submit" disabled={processing}>
                                    {processing ? 'Saving...' : 'Save Changes'}
                                </Button>
                            </div>
                        </form>
                    </CardContent>
                </Card>
            </div>
        </AppShellLayout>
    );
}
