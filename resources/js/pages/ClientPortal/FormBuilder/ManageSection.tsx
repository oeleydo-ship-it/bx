import { Head, Link, useForm } from '@inertiajs/react';
import {
    Bell,
    Database,
    FileSpreadsheet,
    FolderKanban,
    HardDrive,
    Link2,
    Palette,
    Save,
    Settings,
    ShieldCheck,
    UploadCloud,
} from 'lucide-react';
import React from 'react';
import { Badge, Button, Card, CardContent, Input, Label, Select, Textarea } from '@/components/ui/primitives';
import { FormsLayout } from '@/layouts/FormsLayout';
import { FORM_TEMPLATE_DESIGNS } from './types';

interface FormsSettingsData {
    notify_on_submission: boolean;
    notification_emails: string;
    default_max_file_size_mb: number;
    default_max_files_per_field: number;
    allowed_file_extensions: string;
    default_template_design: string;
    default_accent_color: string;
    default_submit_button_label: string;
    default_success_message: string;
    show_organization_branding: boolean;
    custom_footer_text: string;
    auto_save_uploads_to_documents: boolean;
    auto_organize_by_client_folder: boolean;
    require_respondent_identity: boolean;
    prevent_duplicate_submissions: boolean;
    enable_spam_honeypot: boolean;
    public_link_expiry_days: number;
    redirect_url_after_submit: string;
    default_export_format: string;
    include_metadata_in_exports: boolean;
    submission_retention_days: number;
}

const ACCENT_PRESETS = ['#4F46E5', '#2563EB', '#7C3AED', '#059669', '#D97706', '#DC2626', '#0F172A'];
const COMMON_EXTENSIONS = ['pdf', 'docx', 'xlsx', 'pptx', 'jpg', 'png', 'webp', 'csv', 'txt', 'zip'];

export default function FormsManageSection({
    section,
    connectedRequestsCount = 0,
    formsSettings,
}: {
    section: 'integrations' | 'notifications' | 'settings';
    connectedRequestsCount?: number;
    formsSettings?: Partial<FormsSettingsData>;
}) {
    const form = useForm<FormsSettingsData>({
        notify_on_submission: formsSettings?.notify_on_submission ?? true,
        notification_emails: formsSettings?.notification_emails ?? '',
        default_max_file_size_mb: formsSettings?.default_max_file_size_mb ?? 25,
        default_max_files_per_field: formsSettings?.default_max_files_per_field ?? 5,
        allowed_file_extensions:
            formsSettings?.allowed_file_extensions ?? 'pdf,docx,xlsx,pptx,jpg,png,webp,zip',
        default_template_design: formsSettings?.default_template_design ?? 'classic_card',
        default_accent_color: formsSettings?.default_accent_color ?? '#4F46E5',
        default_submit_button_label: formsSettings?.default_submit_button_label ?? 'Submit Form',
        default_success_message:
            formsSettings?.default_success_message ??
            'Thank you! Your form response and documents have been received.',
        show_organization_branding: formsSettings?.show_organization_branding ?? true,
        custom_footer_text: formsSettings?.custom_footer_text ?? '',
        auto_save_uploads_to_documents: formsSettings?.auto_save_uploads_to_documents ?? true,
        auto_organize_by_client_folder: formsSettings?.auto_organize_by_client_folder ?? true,
        require_respondent_identity: formsSettings?.require_respondent_identity ?? true,
        prevent_duplicate_submissions: formsSettings?.prevent_duplicate_submissions ?? false,
        enable_spam_honeypot: formsSettings?.enable_spam_honeypot ?? true,
        public_link_expiry_days: formsSettings?.public_link_expiry_days ?? 0,
        redirect_url_after_submit: formsSettings?.redirect_url_after_submit ?? '',
        default_export_format: formsSettings?.default_export_format ?? 'xlsx',
        include_metadata_in_exports: formsSettings?.include_metadata_in_exports ?? true,
        submission_retention_days: formsSettings?.submission_retention_days ?? 0,
    });

    const handleSave = (e: React.FormEvent) => {
        e.preventDefault();
        form.put('/app/forms/settings', { preserveScroll: true });
    };

    const toggleExtension = (ext: string) => {
        const current = form.data.allowed_file_extensions
            .split(',')
            .map((s) => s.trim().toLowerCase())
            .filter(Boolean);
        const next = current.includes(ext)
            ? current.filter((item) => item !== ext)
            : [...current, ext];
        form.setData('allowed_file_extensions', next.join(','));
    };

    const activeExtensions = form.data.allowed_file_extensions
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);

    const meta = {
        integrations: {
            title: 'Form Integrations',
            description: 'Connect Forms with Client Portal Document Requests and Documents storage.',
            icon: <Link2 className="h-5 w-5 text-purple-600" />,
        },
        notifications: {
            title: 'Form Notifications',
            description: 'Configure email alerts when clients submit standalone forms or Document Request forms.',
            icon: <Bell className="h-5 w-5 text-purple-600" />,
        },
        settings: {
            title: 'Forms Settings',
            description: 'Configure appearance defaults, file upload limits, security rules, Documents archival, and export behavior.',
            icon: <Settings className="h-5 w-5 text-purple-600" />,
        },
    }[section];

    return (
        <FormsLayout>
            <Head title={`${meta.title} — Forms`} />
            <div className="space-y-6 p-6">
                <div className="flex items-center gap-3">
                    {meta.icon}
                    <div>
                        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                            {meta.title}
                        </h1>
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                            {meta.description}
                        </p>
                    </div>
                </div>

                {section === 'integrations' && (
                    <div className="grid gap-4 md:grid-cols-2">
                        <Card>
                            <CardContent className="space-y-3 p-5">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                                        <FolderKanban className="h-4 w-4 text-purple-600" />
                                        Client Portal Collection
                                    </div>
                                    <Badge variant="green">Connected</Badge>
                                </div>
                                <p className="text-xs text-slate-500">
                                    Attach any published form to a Client Portal Document Request. Currently linked to{' '}
                                    <strong>{connectedRequestsCount}</strong> requests.
                                </p>
                                <Link href="/app/client-portal/requests">
                                    <Button variant="outline" size="xs">
                                        Open Client Portal Requests
                                    </Button>
                                </Link>
                            </CardContent>
                        </Card>
                        <Card>
                            <CardContent className="space-y-3 p-5">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                                        <HardDrive className="h-4 w-4 text-blue-600" />
                                        Documents Auto-Archival
                                    </div>
                                    <Badge variant="green">Active</Badge>
                                </div>
                                <p className="text-xs text-slate-500">
                                    Files uploaded through form drag-and-drop zones are automatically stored in the organization&apos;s Documents vault (and client folders when linked).
                                </p>
                                <Link href="/app/documents/files">
                                    <Button variant="outline" size="xs">
                                        Open Documents
                                    </Button>
                                </Link>
                            </CardContent>
                        </Card>
                    </div>
                )}

                {section === 'notifications' && (
                    <form onSubmit={handleSave}>
                        <Card>
                            <CardContent className="space-y-4 p-6">
                                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                                    <div>
                                        <div className="text-sm font-medium text-slate-900 dark:text-white">
                                            Email Alert on New Form Submission
                                        </div>
                                        <div className="text-xs text-slate-500">
                                            Send an instant email notification whenever a respondent submits a public form.
                                        </div>
                                    </div>
                                    <input
                                        type="checkbox"
                                        checked={form.data.notify_on_submission}
                                        onChange={(e) =>
                                            form.setData('notify_on_submission', e.target.checked)
                                        }
                                        className="h-4 w-4 accent-purple-600"
                                    />
                                </label>

                                <div>
                                    <Label>Additional Notification Recipients (comma-separated emails)</Label>
                                    <Input
                                        value={form.data.notification_emails}
                                        onChange={(e) =>
                                            form.setData('notification_emails', e.target.value)
                                        }
                                        placeholder="ops@company.com, intake@company.com"
                                    />
                                    <p className="mt-1 text-2xs text-slate-400">
                                        Leave blank to notify the form creator&apos;s email address.
                                    </p>
                                </div>

                                <div className="flex justify-end">
                                    <Button type="submit" variant="primary" disabled={form.processing}>
                                        <Save className="h-4 w-4" />
                                        {form.processing ? 'Saving...' : 'Save Notification Settings'}
                                    </Button>
                                </div>
                            </CardContent>
                        </Card>
                    </form>
                )}

                {section === 'settings' && (
                    <form onSubmit={handleSave} className="space-y-5">
                        {/* 1. Appearance & Branding Defaults */}
                        <Card>
                            <CardContent className="space-y-4 p-6">
                                <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                                    <Palette className="h-4 w-4 text-purple-600" />
                                    <div>
                                        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                                            Appearance &amp; Branding Defaults
                                        </h2>
                                        <p className="text-2xs text-slate-500">
                                            Applied automatically when creating new forms in this workspace.
                                        </p>
                                    </div>
                                </div>

                                <div className="grid gap-4 sm:grid-cols-2">
                                    <div>
                                        <Label>Default Template Design (Flat)</Label>
                                        <Select
                                            value={form.data.default_template_design}
                                            onChange={(e) =>
                                                form.setData('default_template_design', e.target.value)
                                            }
                                            className="mt-1"
                                        >
                                            {FORM_TEMPLATE_DESIGNS.map((tpl) => (
                                                <option key={tpl.key} value={tpl.key}>
                                                    {tpl.label}
                                                </option>
                                            ))}
                                        </Select>
                                    </div>

                                    <div>
                                        <Label>Default Brand Accent Color</Label>
                                        <div className="mt-1 flex items-center gap-2">
                                            <input
                                                type="color"
                                                value={form.data.default_accent_color}
                                                onChange={(e) =>
                                                    form.setData('default_accent_color', e.target.value)
                                                }
                                                className="h-9 w-11 cursor-pointer rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900"
                                            />
                                            <Input
                                                value={form.data.default_accent_color}
                                                onChange={(e) =>
                                                    form.setData('default_accent_color', e.target.value)
                                                }
                                                className="w-28 font-mono text-xs"
                                            />
                                            <div className="flex items-center gap-1">
                                                {ACCENT_PRESETS.map((hex) => (
                                                    <button
                                                        key={hex}
                                                        type="button"
                                                        onClick={() => form.setData('default_accent_color', hex)}
                                                        title={hex}
                                                        className="h-5 w-5 rounded-full border border-slate-200 transition hover:scale-110 cursor-pointer"
                                                        style={{ backgroundColor: hex }}
                                                    />
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div className="grid gap-4 sm:grid-cols-2">
                                    <div>
                                        <Label>Default Submit Button Label</Label>
                                        <Input
                                            value={form.data.default_submit_button_label}
                                            onChange={(e) =>
                                                form.setData('default_submit_button_label', e.target.value)
                                            }
                                            placeholder="Submit Form"
                                            className="mt-1"
                                        />
                                    </div>
                                    <div>
                                        <Label>Custom Footer / Privacy Disclaimer</Label>
                                        <Input
                                            value={form.data.custom_footer_text}
                                            onChange={(e) =>
                                                form.setData('custom_footer_text', e.target.value)
                                            }
                                            placeholder="e.g. All submitted documents are encrypted and kept confidential."
                                            className="mt-1"
                                        />
                                    </div>
                                </div>

                                <div>
                                    <Label>Default Confirmation / Thank-You Message</Label>
                                    <Textarea
                                        rows={2}
                                        value={form.data.default_success_message}
                                        onChange={(e) =>
                                            form.setData('default_success_message', e.target.value)
                                        }
                                        className="mt-1"
                                    />
                                </div>

                                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                                    <div>
                                        <div className="text-sm font-medium text-slate-900 dark:text-white">
                                            Show Organization Logo &amp; Name on Public Forms
                                        </div>
                                        <div className="text-xs text-slate-500">
                                            Display your workspace branding header on standalone public form links.
                                        </div>
                                    </div>
                                    <input
                                        type="checkbox"
                                        checked={form.data.show_organization_branding}
                                        onChange={(e) =>
                                            form.setData('show_organization_branding', e.target.checked)
                                        }
                                        className="h-4 w-4 accent-purple-600"
                                    />
                                </label>
                            </CardContent>
                        </Card>

                        {/* 2. File Uploads & Documents Archival */}
                        <Card>
                            <CardContent className="space-y-4 p-6">
                                <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                                    <UploadCloud className="h-4 w-4 text-blue-600" />
                                    <div>
                                        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                                            File Uploads &amp; Documents Archival
                                        </h2>
                                        <p className="text-2xs text-slate-500">
                                            Control attachment limits, accepted formats, and how uploads sync into Documents.
                                        </p>
                                    </div>
                                </div>

                                <div className="grid gap-4 sm:grid-cols-2">
                                    <div>
                                        <Label>Default Max Upload Size (MB)</Label>
                                        <Input
                                            type="number"
                                            min={1}
                                            max={100}
                                            value={form.data.default_max_file_size_mb}
                                            onChange={(e) =>
                                                form.setData(
                                                    'default_max_file_size_mb',
                                                    Number(e.target.value) || 25
                                                )
                                            }
                                            className="mt-1"
                                        />
                                    </div>
                                    <div>
                                        <Label>Max Files per Upload Field</Label>
                                        <Input
                                            type="number"
                                            min={1}
                                            max={20}
                                            value={form.data.default_max_files_per_field}
                                            onChange={(e) =>
                                                form.setData(
                                                    'default_max_files_per_field',
                                                    Number(e.target.value) || 5
                                                )
                                            }
                                            className="mt-1"
                                        />
                                    </div>
                                </div>

                                <div>
                                    <Label>Allowed File Extensions</Label>
                                    <Input
                                        value={form.data.allowed_file_extensions}
                                        onChange={(e) =>
                                            form.setData('allowed_file_extensions', e.target.value)
                                        }
                                        placeholder="pdf,docx,xlsx,jpg,png,webp,zip"
                                        className="mt-1 font-mono text-xs"
                                    />
                                    <div className="mt-2 flex flex-wrap gap-1.5">
                                        {COMMON_EXTENSIONS.map((ext) => {
                                            const active = activeExtensions.includes(ext);
                                            return (
                                                <button
                                                    key={ext}
                                                    type="button"
                                                    onClick={() => toggleExtension(ext)}
                                                    className={`rounded-md border px-2 py-0.5 text-2xs font-medium uppercase transition cursor-pointer ${
                                                        active
                                                            ? 'border-purple-300 bg-purple-50 text-purple-700 dark:border-purple-700 dark:bg-purple-950/50 dark:text-purple-300'
                                                            : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900'
                                                    }`}
                                                >
                                                    .{ext}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                <div className="space-y-2.5">
                                    <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                                        <div>
                                            <div className="text-sm font-medium text-slate-900 dark:text-white">
                                                Auto-Save Uploaded Form Files to Documents
                                            </div>
                                            <div className="text-xs text-slate-500">
                                                Automatically archive all form upload field attachments into the shared Documents library.
                                            </div>
                                        </div>
                                        <input
                                            type="checkbox"
                                            checked={form.data.auto_save_uploads_to_documents}
                                            onChange={(e) =>
                                                form.setData('auto_save_uploads_to_documents', e.target.checked)
                                            }
                                            className="h-4 w-4 accent-purple-600"
                                        />
                                    </label>

                                    <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                                        <div>
                                            <div className="text-sm font-medium text-slate-900 dark:text-white">
                                                Auto-Organize Uploads into Client &amp; Request Folders
                                            </div>
                                            <div className="text-xs text-slate-500">
                                                Place uploaded files inside dedicated client/request subfolders in Documents automatically.
                                            </div>
                                        </div>
                                        <input
                                            type="checkbox"
                                            checked={form.data.auto_organize_by_client_folder}
                                            onChange={(e) =>
                                                form.setData('auto_organize_by_client_folder', e.target.checked)
                                            }
                                            className="h-4 w-4 accent-purple-600"
                                        />
                                    </label>
                                </div>
                            </CardContent>
                        </Card>

                        {/* 3. Submissions, Security & Access Control */}
                        <Card>
                            <CardContent className="space-y-4 p-6">
                                <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                                    <div>
                                        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                                            Submissions, Security &amp; Access Control
                                        </h2>
                                        <p className="text-2xs text-slate-500">
                                            Safeguard public form links against spam, duplicate entries, and stale URLs.
                                        </p>
                                    </div>
                                </div>

                                <div className="space-y-2.5">
                                    <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                                        <div>
                                            <div className="text-sm font-medium text-slate-900 dark:text-white">
                                                Require Respondent Name &amp; Email on Public Forms
                                            </div>
                                            <div className="text-xs text-slate-500">
                                                Always collect respondent identity before accepting standalone public form submissions.
                                            </div>
                                        </div>
                                        <input
                                            type="checkbox"
                                            checked={form.data.require_respondent_identity}
                                            onChange={(e) =>
                                                form.setData('require_respondent_identity', e.target.checked)
                                            }
                                            className="h-4 w-4 accent-purple-600"
                                        />
                                    </label>

                                    <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                                        <div>
                                            <div className="text-sm font-medium text-slate-900 dark:text-white">
                                                Prevent Duplicate Submissions per Email
                                            </div>
                                            <div className="text-xs text-slate-500">
                                                Limit each email address to one submission per standalone public form.
                                            </div>
                                        </div>
                                        <input
                                            type="checkbox"
                                            checked={form.data.prevent_duplicate_submissions}
                                            onChange={(e) =>
                                                form.setData('prevent_duplicate_submissions', e.target.checked)
                                            }
                                            className="h-4 w-4 accent-purple-600"
                                        />
                                    </label>

                                    <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                                        <div>
                                            <div className="text-sm font-medium text-slate-900 dark:text-white">
                                                Enable Anti-Spam Honeypot &amp; Rate Protection
                                            </div>
                                            <div className="text-xs text-slate-500">
                                                Silently block automated bot submissions on public form endpoints.
                                            </div>
                                        </div>
                                        <input
                                            type="checkbox"
                                            checked={form.data.enable_spam_honeypot}
                                            onChange={(e) =>
                                                form.setData('enable_spam_honeypot', e.target.checked)
                                            }
                                            className="h-4 w-4 accent-purple-600"
                                        />
                                    </label>
                                </div>

                                <div className="grid gap-4 sm:grid-cols-2">
                                    <div>
                                        <Label>Default Public Link Expiry (days)</Label>
                                        <Input
                                            type="number"
                                            min={0}
                                            max={365}
                                            value={form.data.public_link_expiry_days}
                                            onChange={(e) =>
                                                form.setData(
                                                    'public_link_expiry_days',
                                                    Math.max(0, Number(e.target.value) || 0)
                                                )
                                            }
                                            className="mt-1"
                                        />
                                        <p className="mt-1 text-2xs text-slate-400">
                                            Set to 0 for links that do not expire automatically.
                                        </p>
                                    </div>
                                    <div>
                                        <Label>Default Post-Submission Redirect URL (optional)</Label>
                                        <Input
                                            type="url"
                                            value={form.data.redirect_url_after_submit}
                                            onChange={(e) =>
                                                form.setData('redirect_url_after_submit', e.target.value)
                                            }
                                            placeholder="https://yourcompany.com/thank-you"
                                            className="mt-1"
                                        />
                                        {form.errors.redirect_url_after_submit && (
                                            <p className="mt-1 text-2xs text-red-600">
                                                {form.errors.redirect_url_after_submit}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            </CardContent>
                        </Card>

                        {/* 4. Exports & Data Retention */}
                        <Card>
                            <CardContent className="space-y-4 p-6">
                                <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                                    <Database className="h-4 w-4 text-amber-600" />
                                    <div>
                                        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                                            Exports &amp; Data Retention
                                        </h2>
                                        <p className="text-2xs text-slate-500">
                                            Configure default spreadsheet export format and submission retention policy.
                                        </p>
                                    </div>
                                </div>

                                <div className="grid gap-4 sm:grid-cols-2">
                                    <div>
                                        <Label className="inline-flex items-center gap-1.5">
                                            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                                            Default Export Format
                                        </Label>
                                        <Select
                                            value={form.data.default_export_format}
                                            onChange={(e) =>
                                                form.setData('default_export_format', e.target.value)
                                            }
                                            className="mt-1"
                                        >
                                            <option value="xlsx">Excel Workbook (.xlsx)</option>
                                            <option value="csv">Comma-Separated Values (.csv)</option>
                                        </Select>
                                    </div>
                                    <div>
                                        <Label>Submission Retention Period (days)</Label>
                                        <Input
                                            type="number"
                                            min={0}
                                            max={3650}
                                            value={form.data.submission_retention_days}
                                            onChange={(e) =>
                                                form.setData(
                                                    'submission_retention_days',
                                                    Math.max(0, Number(e.target.value) || 0)
                                                )
                                            }
                                            className="mt-1"
                                        />
                                        <p className="mt-1 text-2xs text-slate-400">
                                            Set to 0 to retain submitted form records indefinitely.
                                        </p>
                                    </div>
                                </div>

                                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                                    <div>
                                        <div className="text-sm font-medium text-slate-900 dark:text-white">
                                            Include Submission Metadata in CSV / Excel Exports
                                        </div>
                                        <div className="text-xs text-slate-500">
                                            Include Form Title, Document Request, Submitter Name, Email, and Timestamp columns.
                                        </div>
                                    </div>
                                    <input
                                        type="checkbox"
                                        checked={form.data.include_metadata_in_exports}
                                        onChange={(e) =>
                                            form.setData('include_metadata_in_exports', e.target.checked)
                                        }
                                        className="h-4 w-4 accent-purple-600"
                                    />
                                </label>
                            </CardContent>
                        </Card>

                        <div className="flex justify-end">
                            <Button type="submit" variant="primary" disabled={form.processing}>
                                <Save className="h-4 w-4" />
                                {form.processing ? 'Saving...' : 'Save Forms Settings'}
                            </Button>
                        </div>
                    </form>
                )}
            </div>
        </FormsLayout>
    );
}
