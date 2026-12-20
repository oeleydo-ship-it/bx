import React, { useState } from 'react';
import { Head, Link, router, useForm } from '@inertiajs/react';
import { Search, UserPlus, Users } from 'lucide-react';
import { ClientPortalLayout } from '@/layouts/ClientPortalLayout';
import {
    Badge,
    Button,
    Card,
    EmptyState,
    Input,
    Label,
    Modal,
    Select,
    Textarea,
} from '@/components/ui/primitives';
import { formatDate } from '@/lib/utils';

interface ClientRow {
    id: string;
    name: string;
    type: 'individual' | 'business';
    email: string;
    phone: string | null;
    company_name: string | null;
    status: string;
    document_requests_count: number;
    created_at: string;
}

export default function Clients({
    clients,
    filters,
}: {
    clients: ClientRow[];
    filters: { search: string; status?: string };
}) {
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState(filters.search || '');

    const applyFilter = (overrides: Record<string, string> = {}) => {
        router.get(
            '/app/client-portal/clients',
            { search, status: filters.status || '', ...overrides },
            { preserveState: true }
        );
    };

    const form = useForm({
        name: '',
        type: 'business',
        email: '',
        phone: '',
        company_name: '',
        contact_person: '',
        notes: '',
    });

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.post('/app/client-portal/clients', {
            onSuccess: () => {
                form.reset();
                setOpen(false);
            },
        });
    };

    return (
        <ClientPortalLayout>
            <Head title="Clients" />

            <div className="page-body space-y-4">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Clients</h1>
                        <p className="text-xs text-slate-500">Manage business and individual client records.</p>
                    </div>
                    <Button variant="purple" onClick={() => setOpen(true)}>
                        <UserPlus className="h-4 w-4" />
                        Add Client
                    </Button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            applyFilter();
                        }}
                        className="relative min-w-[220px] flex-1 max-w-sm"
                    >
                        <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <Input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search clients by name, email, or company..."
                            className="pl-8"
                        />
                    </form>
                    <Select
                        value={filters.status || ''}
                        onChange={(e) => applyFilter({ status: e.target.value })}
                        className="w-40"
                    >
                        <option value="">All Statuses</option>
                        <option value="active">Active</option>
                        <option value="inactive">Inactive</option>
                        <option value="archived">Archived</option>
                    </Select>
                </div>

                {clients.length === 0 ? (
                    <EmptyState
                        icon={Users}
                        title="No clients yet"
                        description="Add your first client to start sending secure document requests."
                        action={
                            <Button variant="purple" onClick={() => setOpen(true)}>
                                <UserPlus className="h-4 w-4" /> Add Client
                            </Button>
                        }
                    />
                ) : (
                    <Card className="overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                                    <tr>
                                        <th className="px-4 py-3 font-medium">Client</th>
                                        <th className="px-4 py-3 font-medium">Type</th>
                                        <th className="px-4 py-3 font-medium">Email / Phone</th>
                                        <th className="px-4 py-3 font-medium">Requests</th>
                                        <th className="px-4 py-3 font-medium">Status</th>
                                        <th className="px-4 py-3 font-medium">Created</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                    {clients.map((c) => (
                                        <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                                            <td className="px-4 py-3">
                                                <Link
                                                    href={`/app/client-portal/clients/${c.id}`}
                                                    className="font-semibold text-slate-900 hover:text-blue-600 dark:text-white"
                                                >
                                                    {c.name}
                                                </Link>
                                                {c.company_name && (
                                                    <div className="text-2xs text-slate-500">{c.company_name}</div>
                                                )}
                                            </td>
                                            <td className="px-4 py-3 capitalize text-slate-600 dark:text-slate-400">
                                                {c.type}
                                            </td>
                                            <td className="px-4 py-3">
                                                <div className="text-slate-800 dark:text-slate-200">{c.email}</div>
                                                {c.phone && <div className="text-2xs text-slate-500">{c.phone}</div>}
                                            </td>
                                            <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                                                {c.document_requests_count}
                                            </td>
                                            <td className="px-4 py-3">
                                                <Badge variant={c.status === 'active' ? 'green' : 'default'}>
                                                    {c.status}
                                                </Badge>
                                            </td>
                                            <td className="px-4 py-3 text-slate-500">{formatDate(c.created_at)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                )}
            </div>

            <Modal open={open} onClose={() => setOpen(false)} title="Add New Client">
                <form onSubmit={submit} className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                            <Label htmlFor="c-name">Client Name</Label>
                            <Input
                                id="c-name"
                                value={form.data.name}
                                onChange={(e) => form.setData('name', e.target.value)}
                                required
                                className="mt-1"
                            />
                        </div>
                        <div>
                            <Label htmlFor="c-type">Client Type</Label>
                            <Select
                                id="c-type"
                                value={form.data.type}
                                onChange={(e) => form.setData('type', e.target.value)}
                                className="mt-1"
                            >
                                <option value="business">Business</option>
                                <option value="individual">Individual</option>
                            </Select>
                        </div>
                        <div>
                            <Label htmlFor="c-email">Email Address</Label>
                            <Input
                                id="c-email"
                                type="email"
                                value={form.data.email}
                                onChange={(e) => form.setData('email', e.target.value)}
                                required
                                className="mt-1"
                            />
                        </div>
                        <div>
                            <Label htmlFor="c-phone">Phone</Label>
                            <Input
                                id="c-phone"
                                value={form.data.phone}
                                onChange={(e) => form.setData('phone', e.target.value)}
                                className="mt-1"
                            />
                        </div>
                        <div>
                            <Label htmlFor="c-company">Company Name</Label>
                            <Input
                                id="c-company"
                                value={form.data.company_name}
                                onChange={(e) => form.setData('company_name', e.target.value)}
                                className="mt-1"
                            />
                        </div>
                        <div>
                            <Label htmlFor="c-contact">Contact Person</Label>
                            <Input
                                id="c-contact"
                                value={form.data.contact_person}
                                onChange={(e) => form.setData('contact_person', e.target.value)}
                                className="mt-1"
                            />
                        </div>
                    </div>
                    <div>
                        <Label htmlFor="c-notes">Internal Notes</Label>
                        <Textarea
                            id="c-notes"
                            value={form.data.notes}
                            onChange={(e) => form.setData('notes', e.target.value)}
                            className="mt-1"
                        />
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                        <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" variant="purple" disabled={form.processing}>
                            Save Client
                        </Button>
                    </div>
                </form>
            </Modal>
        </ClientPortalLayout>
    );
}
