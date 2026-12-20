import { Head, router } from '@inertiajs/react';
import { ImagePlus, Save, Trash2 } from 'lucide-react';
import React, { useState } from 'react';
import { Button, Card, CardContent, Input, Label, Select } from '@/components/ui/primitives';
import { AdminLayout } from '@/layouts/AdminLayout';

interface GeneralSettingsProps {
    settings: {
        name: string;
        tagline: string;
        support_email: string;
        timezone: string;
        locale: string;
        allow_registration: boolean;
        maintenance_mode: boolean;
        maintenance_message: string;
        logo_url: string | null;
    };
}

export default function GeneralSettings({ settings }: GeneralSettingsProps) {
    const [name, setName] = useState(settings.name);
    const [tagline, setTagline] = useState(settings.tagline);
    const [supportEmail, setSupportEmail] = useState(settings.support_email);
    const [timezone, setTimezone] = useState(settings.timezone);
    const [locale, setLocale] = useState(settings.locale);
    const [allowRegistration, setAllowRegistration] = useState(settings.allow_registration);
    const [maintenanceMode, setMaintenanceMode] = useState(settings.maintenance_mode);
    const [maintenanceMessage, setMaintenanceMessage] = useState(settings.maintenance_message);
    const [logoFile, setLogoFile] = useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(settings.logo_url);
    const [removeLogo, setRemoveLogo] = useState(false);
    const [saving, setSaving] = useState(false);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        const fd = new FormData();
        fd.append('name', name);
        fd.append('tagline', tagline);
        fd.append('support_email', supportEmail);
        fd.append('timezone', timezone);
        fd.append('locale', locale);
        fd.append('allow_registration', allowRegistration ? '1' : '0');
        fd.append('maintenance_mode', maintenanceMode ? '1' : '0');
        fd.append('maintenance_message', maintenanceMessage);
        if (removeLogo) {
            fd.append('remove_logo', '1');
        }
        if (logoFile) {
            fd.append('logo', logoFile);
        }

        router.post('/admin/settings/general', fd, {
            forceFormData: true,
            onFinish: () => setSaving(false),
        });
    };

    return (
        <AdminLayout>
            <Head title="General Settings & Branding — Control Panel" />
            <div className="space-y-6">
                <div>
                    <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                        General Settings &amp; Platform Logo
                    </h1>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                        Configure global BoxDocuments identity, custom platform logo, registration, and maintenance mode.
                    </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-6">
                    <Card>
                        <CardContent className="space-y-4 p-6">
                            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                                Custom Platform Logo
                            </h2>
                            <div className="flex flex-wrap items-center gap-4">
                                <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
                                    {previewUrl ? (
                                        <img
                                            src={previewUrl}
                                            alt="Platform Logo"
                                            className="h-full w-full object-contain p-1.5"
                                        />
                                    ) : (
                                        <ImagePlus className="h-7 w-7 text-slate-400" />
                                    )}
                                </div>
                                <div className="space-y-2">
                                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                        <ImagePlus className="h-3.5 w-3.5" />
                                        Upload Custom Logo
                                        <input
                                            type="file"
                                            accept="image/*"
                                            className="hidden"
                                            onChange={(e) => {
                                                const file = e.target.files?.[0] ?? null;
                                                if (file) {
                                                    setLogoFile(file);
                                                    setRemoveLogo(false);
                                                    setPreviewUrl(URL.createObjectURL(file));
                                                }
                                            }}
                                        />
                                    </label>
                                    {previewUrl && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setLogoFile(null);
                                                setPreviewUrl(null);
                                                setRemoveLogo(true);
                                            }}
                                            className="ml-2 inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20"
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                            Reset to Default
                                        </button>
                                    )}
                                    <p className="text-2xs text-slate-400">
                                        PNG, SVG, JPG or WebP up to 4 MB. Displayed across the workspace and Control Panel.
                                    </p>
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardContent className="space-y-4 p-6">
                            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                                Platform Identity &amp; Locale
                            </h2>
                            <div className="grid gap-4 sm:grid-cols-2">
                                <div>
                                    <Label>Platform Name</Label>
                                    <Input
                                        value={name}
                                        onChange={(e) => setName(e.target.value)}
                                        required
                                    />
                                </div>
                                <div>
                                    <Label>Support Email</Label>
                                    <Input
                                        type="email"
                                        value={supportEmail}
                                        onChange={(e) => setSupportEmail(e.target.value)}
                                    />
                                </div>
                            </div>
                            <div>
                                <Label>Platform Tagline</Label>
                                <Input
                                    value={tagline}
                                    onChange={(e) => setTagline(e.target.value)}
                                />
                            </div>
                            <div className="grid gap-4 sm:grid-cols-2">
                                <div>
                                    <Label>Default Timezone</Label>
                                    <Select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                                        <option value="UTC">UTC</option>
                                        <option value="Asia/Dubai">Asia/Dubai (GMT+4)</option>
                                        <option value="America/New_York">America/New_York</option>
                                        <option value="Europe/London">Europe/London</option>
                                        <option value="Asia/Singapore">Asia/Singapore</option>
                                    </Select>
                                </div>
                                <div>
                                    <Label>Default Locale</Label>
                                    <Select value={locale} onChange={(e) => setLocale(e.target.value)}>
                                        <option value="en">English (en)</option>
                                        <option value="ar">Arabic (ar)</option>
                                        <option value="fr">French (fr)</option>
                                        <option value="es">Spanish (es)</option>
                                    </Select>
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardContent className="space-y-4 p-6">
                            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                                Access &amp; Maintenance
                            </h2>
                            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                                <div>
                                    <div className="text-sm font-medium text-slate-900 dark:text-white">
                                        Allow New Organization Registration
                                    </div>
                                    <div className="text-xs text-slate-500">
                                        Permit new users to register accounts and create workspaces.
                                    </div>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={allowRegistration}
                                    onChange={(e) => setAllowRegistration(e.target.checked)}
                                    className="h-4 w-4 accent-slate-900"
                                />
                            </label>
                            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                                <div>
                                    <div className="text-sm font-medium text-slate-900 dark:text-white">
                                        Maintenance Mode Banner
                                    </div>
                                    <div className="text-xs text-slate-500">
                                        Flag platform maintenance state across operations.
                                    </div>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={maintenanceMode}
                                    onChange={(e) => setMaintenanceMode(e.target.checked)}
                                    className="h-4 w-4 accent-slate-900"
                                />
                            </label>
                            {maintenanceMode && (
                                <div>
                                    <Label>Maintenance Message</Label>
                                    <Input
                                        value={maintenanceMessage}
                                        onChange={(e) => setMaintenanceMessage(e.target.value)}
                                    />
                                </div>
                            )}
                        </CardContent>
                    </Card>

                    <div className="flex justify-end">
                        <Button type="submit" variant="primary" disabled={saving}>
                            <Save className="h-4 w-4" />
                            {saving ? 'Saving...' : 'Save General Settings'}
                        </Button>
                    </div>
                </form>
            </div>
        </AdminLayout>
    );
}
