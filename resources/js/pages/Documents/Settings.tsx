import React from 'react';
import { Head, useForm } from '@inertiajs/react';
import { DocumentsLayout } from '@/layouts/DocumentsLayout';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label, Select } from '@/components/ui/primitives';

export default function DocumentsSettings({
    settings,
    externalAvailable,
    activeStorage,
}: {
    externalAvailable: boolean;
    activeStorage: string;
    settings: {
        storage_mode: string;
        retention_days: number;
        default_share_allow_download: boolean;
        require_share_password: boolean;
        default_share_expiry_days: number | null;
    };
}) {
    const form = useForm({
        storage_mode: !externalAvailable && settings.storage_mode === 'external' ? 'default' : settings.storage_mode,
        retention_days: settings.retention_days ?? 30,
        default_share_allow_download: settings.default_share_allow_download ?? true,
        require_share_password: settings.require_share_password ?? false,
        default_share_expiry_days: settings.default_share_expiry_days ?? 14,
    });

    return (
        <DocumentsLayout>
            <Head title="Documents Settings" />

            <div className="page-body space-y-4">
                <div>
                    <h1 className="document-title">Documents Settings</h1>
                    <p className="text-xs text-slate-500">
                        Configure trash retention policies and default document sharing rules.
                    </p>
                </div>

                <Card>
                    <CardHeader>
                        <CardTitle>Storage, retention and sharing</CardTitle>
                        <CardDescription>
                            Applies across all folders and shared links in this workspace.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                form.put('/app/documents/settings');
                            }}
                            className="space-y-4"
                        >
                            <div className="space-y-2 border-b pb-5">
                                <Label htmlFor="storage-mode">Save new files and versions</Label>
                                <Select id="storage-mode" className="max-w-sm" value={form.data.storage_mode}
                                    onChange={(event) => form.setData('storage_mode', event.target.value)}>
                                    <option value="default">Use platform default</option>
                                    <option value="local">Local storage</option>
                                    <option value="external" disabled={!externalAvailable}>External storage</option>
                                </Select>
                                <p className="text-sm text-slate-500">Current destination · {activeStorage}. Existing files stay in place.
                                    {!externalAvailable && ' External storage needs an eligible plan and an active provider.'}
                                </p>
                                {form.errors.storage_mode && <p role="alert" className="text-sm text-red-600">{form.errors.storage_mode}</p>}
                            </div>
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <Label htmlFor="retention">Trash Retention Period (Days)</Label>
                                    <Input
                                        id="retention"
                                        type="number"
                                        min={1}
                                        max={365}
                                        value={form.data.retention_days}
                                        onChange={(e) => form.setData('retention_days', Number(e.target.value))}
                                        className="mt-1"
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="expiry">Default Share Link Expiry (Days)</Label>
                                    <Input
                                        id="expiry"
                                        type="number"
                                        min={1}
                                        max={365}
                                        value={form.data.default_share_expiry_days ?? ''}
                                        onChange={(e) =>
                                            form.setData(
                                                'default_share_expiry_days',
                                                e.target.value ? Number(e.target.value) : 14
                                            )
                                        }
                                        className="mt-1"
                                    />
                                </div>
                            </div>

                            <div className="space-y-2 pt-1">
                                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                                    <input
                                        type="checkbox"
                                        checked={form.data.default_share_allow_download}
                                        onChange={(e) =>
                                            form.setData('default_share_allow_download', e.target.checked)
                                        }
                                    />
                                    Allow file downloads on newly created external share links by default
                                </label>
                                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                                    <input
                                        type="checkbox"
                                        checked={form.data.require_share_password}
                                        onChange={(e) => form.setData('require_share_password', e.target.checked)}
                                    />
                                    Recommend password protection for external share links
                                </label>
                            </div>

                            <div className="flex justify-end">
                                <Button type="submit" disabled={form.processing}>
                                    Save Documents Settings
                                </Button>
                            </div>
                        </form>
                    </CardContent>
                </Card>
            </div>
        </DocumentsLayout>
    );
}
