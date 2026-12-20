import React from 'react';
import { Head, Link, useForm } from '@inertiajs/react';
import { Cloud, HardDrive } from 'lucide-react';
import { AdminLayout } from '@/layouts/AdminLayout';
import { Button, Card, Input, Label, Select } from '@/components/ui/primitives';

interface StorageProps {
    profiles: Record<string, string>;
    policy: { profile: string | null; default: string };
}

export default function StorageSettings({ profiles, policy }: StorageProps) {
    const selection = useForm({ profile: policy.profile ?? '', default: policy.default });
    const connection = useForm({
        provider: 'aws', bucket: '', region: 'us-east-1', endpoint: '',
        access_key: '', secret_key: '', path_style: false,
    });
    const provider = connection.data.provider;
    const fields = [
        { key: 'bucket', label: 'Bucket name' },
        ...(provider === 'r2' ? [] : [{ key: 'region' as const, label: 'Region' }]),
        ...(['r2', 's3'].includes(provider) ? [{ key: 'endpoint' as const, label: 'HTTPS endpoint' }] : []),
        { key: 'access_key', label: 'Access key ID' },
        { key: 'secret_key', label: 'Secret access key' },
    ] as const;

    return (
        <AdminLayout>
            <Head title="Document Storage" />
            <div className="page-body max-w-6xl space-y-6">
                <header className="space-y-2">
                    <h1 className="document-title">Document storage</h1>
                    <p className="text-sm text-slate-500">Choose where workspaces save new documents, copies and versions.
                        Existing files stay on their original disks. Keep previous buckets and credentials available.</p>
                </header>
                <div className="grid items-start gap-6 xl:grid-cols-2">
                    <Card className="space-y-5 p-6">
                        <h2 className="flex items-center gap-3 text-lg font-semibold"><HardDrive className="size-5" /> Workspace defaults</h2>
                        <form className="space-y-4" onSubmit={event => {
                            event.preventDefault();
                            selection.put('/admin/settings/storage', { preserveScroll: true });
                        }}>
                            <div>
                                <Label htmlFor="profile">External connection</Label>
                                <Select id="profile" value={selection.data.profile} onChange={event => {
                                    const profile = event.target.value;
                                    selection.setData({ profile, default: profile ? selection.data.default : 'local' });
                                }}>
                                    <option value="">External storage disabled</option>
                                    {Object.entries(profiles).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                                </Select>
                            </div>
                            <div>
                                <Label htmlFor="destination">Default destination</Label>
                                <Select id="destination" value={selection.data.default} onChange={event => selection.setData('default', event.target.value)}>
                                    <option value="local">Private local storage</option>
                                    <option value="external" disabled={!selection.data.profile}>External storage</option>
                                </Select>
                            </div>
                            <p className="text-sm text-slate-500">Only eligible workspaces can use the active connection. Other plans use local storage.
                                Workspace managers can choose a destination in Documents settings.</p>
                            {Object.values(selection.errors).map(error => <p role="alert" key={error} className="text-sm text-red-600">{error}</p>)}
                            <Button disabled={selection.processing}>Save defaults</Button>
                        </form>
                        <div className="space-y-2 border-t pt-4 text-sm">
                            <Link className="document-link" href="/admin/plans">Manage plan quotas and external access</Link>
                            <p className="text-slate-500">Both locations share one quota. Versions and files in trash count until permanently deleted.</p>
                        </div>
                    </Card>
                    <Card className="space-y-5 p-6">
                        <h2 className="flex items-center gap-3 text-lg font-semibold"><Cloud className="size-5" /> Add a connection</h2>
                        <form className="space-y-4" autoComplete="off" onSubmit={event => {
                            event.preventDefault();
                            connection.post('/admin/settings/storage/profiles', {
                                preserveScroll: true,
                                onSuccess: () => connection.reset(),
                            });
                        }}>
                            <div>
                                <Label htmlFor="provider">Provider</Label>
                                <Select id="provider" value={provider} onChange={event => {
                                    const next = event.target.value;
                                    connection.setData({ ...connection.data, provider: next, endpoint: '', access_key: '', secret_key: '', path_style: next === 'r2' || next === 's3' });
                                }}>
                                    <option value="aws">Amazon S3</option>
                                    <option value="wasabi">Wasabi</option>
                                    <option value="r2">Cloudflare R2</option>
                                    <option value="s3">Other S3-compatible service</option>
                                </Select>
                            </div>
                            {fields.map(({ key, label }) => (
                                <div key={key}>
                                    <Label htmlFor={key}>{label}</Label>
                                    <Input id={key} required type={key === 'secret_key' ? 'password' : key === 'endpoint' ? 'url' : 'text'}
                                        autoComplete={key === 'secret_key' ? 'new-password' : 'off'}
                                        value={connection.data[key]} onChange={event => connection.setData(key, event.target.value)} />
                                </div>
                            ))}
                            <label className="flex items-center gap-2 text-sm">
                                <input type="checkbox" checked={connection.data.path_style} onChange={event => connection.setData('path_style', event.target.checked)} />
                                Use path-style bucket URLs
                            </label>
                            <p className="text-sm text-slate-500">Use a private bucket. Saving encrypts credentials without testing or activating the connection.</p>
                            {Object.values(connection.errors).map(error => <p role="alert" key={error} className="text-sm text-red-600">{error}</p>)}
                            <Button disabled={connection.processing}>Save connection</Button>
                        </form>
                    </Card>
                </div>
            </div>
        </AdminLayout>
    );
}
