import React, { useState } from 'react';
import { Head, Link, useForm } from '@inertiajs/react';
import { ArrowLeft, Edit3, ExternalLink, FolderOpen } from 'lucide-react';
import { ClientPortalLayout } from '@/layouts/ClientPortalLayout';
import { Badge, Button, Card, CardContent, Input, Label, Modal, Select, Textarea } from '@/components/ui/primitives';
import { cn, formatBytes, formatDate, formatDateTime } from '@/lib/utils';

export default function ClientDetail({
    client,
    submissions,
    activity,
}: {
    client: {
        id: string;
        name: string;
        type: string;
        email: string;
        phone: string | null;
        company_name: string | null;
        contact_person: string | null;
        status: string;
        notes: string | null;
        documents_folder_id: string | null;
        created_at: string;
        document_requests: { id: string; title: string; status: string; due_date: string | null; items_count: number }[];
    };
    submissions: {
        id: string;
        status: string;
        submitted_at: string;
        document: { id: string; name: string; extension: string; size_bytes: number; folder_id: string | null };
        item: { name: string; request: { id: string; title: string } };
    }[];
    activity: { id: string; action: string; created_at: string; user?: { name: string } | null }[];
}) {
    const [tab, setTab] = useState<'overview' | 'requests' | 'documents' | 'activity' | 'notes'>('overview');
    const [editOpen, setEditOpen] = useState(false);
    const notesForm = useForm({ notes: client.notes || '' });
    const editForm = useForm({
        name: client.name,
        email: client.email,
        phone: client.phone || '',
        company_name: client.company_name || '',
        contact_person: client.contact_person || '',
        status: client.status,
    });

    return (
        <ClientPortalLayout>
            <Head title={client.name} />

            <div className="page-body space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <Link
                            href="/app/client-portal/clients"
                            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
                        >
                            <ArrowLeft className="h-3.5 w-3.5" /> All Clients
                        </Link>
                        <div className="mt-1 flex items-center gap-2.5">
                            <h1 className="text-xl font-bold text-slate-900 dark:text-white">{client.name}</h1>
                            <Badge variant={client.status === 'active' ? 'green' : 'default'}>{client.status}</Badge>
                        </div>
                        <p className="text-xs text-slate-500">
                            {client.email} {client.company_name ? `· ${client.company_name}` : ''}
                        </p>
                    </div>

                    <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit Client
                        </Button>
                        {client.documents_folder_id && (
                            <Link href={`/app/documents/files?folder=${client.documents_folder_id}`}>
                                <Button variant="outline" size="sm">
                                    <FolderOpen className="h-4 w-4 text-blue-600" />
                                    View in Documents
                                </Button>
                            </Link>
                        )}
                        <Link href={`/app/client-portal/requests?client=${client.id}`}>
                            <Button variant="purple" size="sm">New Request</Button>
                        </Link>
                    </div>
                </div>

                {/* Tabs */}
                <div className="flex gap-1 border-b border-slate-200 dark:border-slate-800">
                    {(
                        [
                            ['overview', 'Overview'],
                            ['requests', `Document Requests (${client.document_requests.length})`],
                            ['documents', `Submitted Documents (${submissions.length})`],
                            ['activity', 'Activity'],
                            ['notes', 'Notes'],
                        ] as const
                    ).map(([key, label]) => (
                        <button
                            key={key}
                            type="button"
                            onClick={() => setTab(key)}
                            className={cn(
                                'border-b-2 px-4 py-2.5 text-xs font-medium transition-colors cursor-pointer',
                                tab === key
                                    ? 'border-blue-600 text-blue-700 dark:text-blue-400'
                                    : 'border-transparent text-slate-500 hover:text-slate-800'
                            )}
                        >
                            {label}
                        </button>
                    ))}
                </div>

                {tab === 'overview' && (
                    <Card className="p-6">
                        <dl className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-3">
                            <div>
                                <dt className="text-slate-500">Client Type</dt>
                                <dd className="mt-0.5 font-medium capitalize text-slate-900 dark:text-white">
                                    {client.type}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-slate-500">Contact Person</dt>
                                <dd className="mt-0.5 font-medium text-slate-900 dark:text-white">
                                    {client.contact_person || '—'}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-slate-500">Phone</dt>
                                <dd className="mt-0.5 font-medium text-slate-900 dark:text-white">
                                    {client.phone || '—'}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-slate-500">Added On</dt>
                                <dd className="mt-0.5 font-medium text-slate-900 dark:text-white">
                                    {formatDate(client.created_at)}
                                </dd>
                            </div>
                        </dl>
                    </Card>
                )}

                {tab === 'requests' && (
                    <Card className="divide-y divide-slate-100 dark:divide-slate-800">
                        {client.document_requests.length === 0 ? (
                            <p className="p-6 text-xs text-slate-500">No document requests created for this client.</p>
                        ) : (
                            client.document_requests.map((req) => (
                                <Link
                                    key={req.id}
                                    href={`/app/client-portal/requests/${req.id}`}
                                    className="flex items-center justify-between px-5 py-3.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40"
                                >
                                    <div>
                                        <div className="font-semibold text-slate-900 dark:text-white">{req.title}</div>
                                        <div className="text-2xs text-slate-500">
                                            {req.items_count} required items · Due {formatDate(req.due_date)}
                                        </div>
                                    </div>
                                    <Badge variant={req.status === 'completed' ? 'green' : 'purple'}>
                                        {req.status.replace('_', ' ')}
                                    </Badge>
                                </Link>
                            ))
                        )}
                    </Card>
                )}

                {tab === 'documents' && (
                    <Card className="divide-y divide-slate-100 dark:divide-slate-800">
                        {submissions.length === 0 ? (
                            <p className="p-6 text-xs text-slate-500">No documents submitted by this client yet.</p>
                        ) : (
                            submissions.map((sub) => (
                                <div key={sub.id} className="flex items-center justify-between px-5 py-3.5 text-xs">
                                    <div>
                                        <div className="font-medium text-slate-900 dark:text-white">
                                            {sub.document.name}
                                        </div>
                                        <div className="text-2xs text-slate-500">
                                            {sub.item.name} ({sub.item.request.title}) ·{' '}
                                            {formatBytes(sub.document.size_bytes)} · {formatDateTime(sub.submitted_at)}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Badge variant={sub.status === 'approved' ? 'green' : 'amber'}>
                                            {sub.status.replace('_', ' ')}
                                        </Badge>
                                        <Link
                                            href={
                                                sub.document.folder_id
                                                    ? `/app/documents/files?folder=${sub.document.folder_id}`
                                                    : '/app/documents/files'
                                            }
                                            className="inline-flex items-center gap-1 text-blue-600 underline"
                                        >
                                            View in Documents <ExternalLink className="h-3 w-3" />
                                        </Link>
                                    </div>
                                </div>
                            ))
                        )}
                    </Card>
                )}

                {tab === 'activity' && (
                    <Card className="divide-y divide-slate-100 dark:divide-slate-800">
                        {activity.map((log) => (
                            <div key={log.id} className="flex items-center justify-between px-5 py-3 text-xs">
                                <Badge variant="default">{log.action}</Badge>
                                <span className="text-slate-400">{formatDateTime(log.created_at)}</span>
                            </div>
                        ))}
                    </Card>
                )}

                {tab === 'notes' && (
                    <Card>
                        <CardContent className="p-5">
                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    notesForm.put(`/app/client-portal/clients/${client.id}`);
                                }}
                                className="space-y-3"
                            >
                                <Textarea
                                    value={notesForm.data.notes}
                                    onChange={(e) => notesForm.setData('notes', e.target.value)}
                                    rows={5}
                                    placeholder="Internal notes about this client..."
                                />
                                <Button type="submit" variant="purple" disabled={notesForm.processing}>
                                    Save Notes
                                </Button>
                            </form>
                        </CardContent>
                    </Card>
                )}
            </div>

            <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Client">
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        editForm.put(`/app/client-portal/clients/${client.id}`, {
                            onSuccess: () => setEditOpen(false),
                        });
                    }}
                    className="space-y-3"
                >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                            <Label htmlFor="ec-name">Name</Label>
                            <Input
                                id="ec-name"
                                value={editForm.data.name}
                                onChange={(e) => editForm.setData('name', e.target.value)}
                                required
                                className="mt-1"
                            />
                        </div>
                        <div>
                            <Label htmlFor="ec-status">Status</Label>
                            <Select
                                id="ec-status"
                                value={editForm.data.status}
                                onChange={(e) => editForm.setData('status', e.target.value)}
                                className="mt-1"
                            >
                                <option value="active">Active</option>
                                <option value="inactive">Inactive</option>
                                <option value="archived">Archived</option>
                            </Select>
                        </div>
                        <div>
                            <Label htmlFor="ec-email">Email</Label>
                            <Input
                                id="ec-email"
                                type="email"
                                value={editForm.data.email}
                                onChange={(e) => editForm.setData('email', e.target.value)}
                                required
                                className="mt-1"
                            />
                        </div>
                        <div>
                            <Label htmlFor="ec-phone">Phone</Label>
                            <Input
                                id="ec-phone"
                                value={editForm.data.phone}
                                onChange={(e) => editForm.setData('phone', e.target.value)}
                                className="mt-1"
                            />
                        </div>
                        <div>
                            <Label htmlFor="ec-company">Company</Label>
                            <Input
                                id="ec-company"
                                value={editForm.data.company_name}
                                onChange={(e) => editForm.setData('company_name', e.target.value)}
                                className="mt-1"
                            />
                        </div>
                        <div>
                            <Label htmlFor="ec-contact">Contact Person</Label>
                            <Input
                                id="ec-contact"
                                value={editForm.data.contact_person}
                                onChange={(e) => editForm.setData('contact_person', e.target.value)}
                                className="mt-1"
                            />
                        </div>
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                        <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" variant="purple" disabled={editForm.processing}>
                            Save Changes
                        </Button>
                    </div>
                </form>
            </Modal>
        </ClientPortalLayout>
    );
}
