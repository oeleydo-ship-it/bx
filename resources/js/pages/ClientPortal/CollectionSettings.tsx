import React from 'react';
import { Head, useForm } from '@inertiajs/react';
import { Columns2, LayoutGrid, List, StepForward } from 'lucide-react';
import { ClientPortalLayout } from '@/layouts/ClientPortalLayout';
import { PageHeader } from '@/components/PageSections';
import { Button, Card, Input, Label } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

const PORTAL_THEMES = [
    {
        key: 'step_by_step',
        name: 'Guided step-by-step',
        desc: 'One document per screen with a progress bar',
        icon: StepForward,
    },
    {
        key: 'split_sidebar',
        name: 'Split screen',
        desc: 'Checklist on the left, upload panel on the right',
        icon: Columns2,
    },
    {
        key: 'card_grid',
        name: 'Card grid',
        desc: 'Banner with two columns of upload tiles',
        icon: LayoutGrid,
    },
    {
        key: 'classic_checklist',
        name: 'Classic checklist',
        desc: 'Every requested document on one page',
        icon: List,
    },
] as const;

const ALL_EXTENSIONS = ['pdf', 'docx', 'xlsx', 'pptx', 'txt', 'csv', 'jpg', 'png', 'webp', 'zip'];

export default function CollectionSettings({
    settings,
}: {
    settings: {
        portal_brand_color?: string;
        portal_theme?: string;
        default_due_days: number;
        max_upload_mb: number;
        require_otp_by_default: boolean;
        allowed_extensions: string[];
    };
}) {
    const form = useForm({
        portal_brand_color: settings.portal_brand_color || '#7C3AED',
        portal_theme: settings.portal_theme || 'step_by_step',
        default_due_days: settings.default_due_days ?? 7,
        max_upload_mb: settings.max_upload_mb ?? 25,
        require_otp_by_default: !!settings.require_otp_by_default,
        allowed_extensions: settings.allowed_extensions || ['pdf', 'docx', 'xlsx', 'jpg', 'png'],
    });

    const toggleExtension = (extension: string) => {
        const selected = form.data.allowed_extensions.includes(extension);
        form.setData(
            'allowed_extensions',
            selected
                ? form.data.allowed_extensions.filter((e) => e !== extension)
                : [...form.data.allowed_extensions, extension]
        );
    };

    return (
        <ClientPortalLayout>
            <Head title="Document Collection Settings" />

            <div className="page-body space-y-6">
                <PageHeader
                    title="Document Collection settings"
                    description="Defaults for new requests, what clients can upload, and how the upload page looks."
                />

                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        form.put('/app/client-portal/collection-settings', { preserveScroll: true });
                    }}
                >
                    <Card className="p-6">
                        <h2 className="text-xl font-bold text-[#191823] dark:text-white">Request defaults</h2>
                        <p className="mt-1 text-sm text-[#5B5966] dark:text-slate-400">
                            Applied when you create a new document request.
                        </p>

                        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:max-w-2xl">
                            <div>
                                <Label htmlFor="due-days">Default due date (days after sending)</Label>
                                <Input
                                    id="due-days"
                                    type="number"
                                    min={1}
                                    max={90}
                                    value={form.data.default_due_days}
                                    onChange={(e) => form.setData('default_due_days', Number(e.target.value))}
                                    className="mt-1"
                                />
                                {form.errors.default_due_days && (
                                    <p className="mt-1 text-xs text-red-600">{form.errors.default_due_days}</p>
                                )}
                            </div>
                        </div>

                        <label className="mt-5 flex items-start gap-3 text-[15px] text-[#191823] dark:text-slate-200">
                            <input
                                type="checkbox"
                                checked={form.data.require_otp_by_default}
                                onChange={(e) => form.setData('require_otp_by_default', e.target.checked)}
                                className="mt-1 h-4 w-4 rounded border-[#767483] accent-[#26065D]"
                            />
                            <span>
                                Require an email code before clients can upload
                                <span className="block text-sm text-[#5B5966] dark:text-slate-400">
                                    Turned on by default for new upload links.
                                </span>
                            </span>
                        </label>

                        <div className="mt-8 border-t border-[#ECEBF0] pt-6 dark:border-slate-800">
                            <h2 className="text-xl font-bold text-[#191823] dark:text-white">Upload rules</h2>
                            <p className="mt-1 text-sm text-[#5B5966] dark:text-slate-400">
                                What clients are allowed to upload.
                            </p>

                            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:max-w-2xl">
                                <div>
                                    <Label htmlFor="max-mb">Maximum file size (MB)</Label>
                                    <Input
                                        id="max-mb"
                                        type="number"
                                        min={1}
                                        max={100}
                                        value={form.data.max_upload_mb}
                                        onChange={(e) => form.setData('max_upload_mb', Number(e.target.value))}
                                        className="mt-1"
                                    />
                                    {form.errors.max_upload_mb && (
                                        <p className="mt-1 text-xs text-red-600">{form.errors.max_upload_mb}</p>
                                    )}
                                </div>
                            </div>

                            <fieldset className="mt-5">
                                <legend className="text-sm font-medium text-[#191823] dark:text-slate-200">
                                    Allowed file types
                                </legend>
                                <div className="mt-2 flex flex-wrap gap-2">
                                    {ALL_EXTENSIONS.map((extension) => {
                                        const selected = form.data.allowed_extensions.includes(extension);
                                        return (
                                            <button
                                                key={extension}
                                                type="button"
                                                aria-pressed={selected}
                                                onClick={() => toggleExtension(extension)}
                                                className={cn(
                                                    'rounded-[4px] border px-3 py-1.5 text-sm font-medium uppercase transition-colors cursor-pointer',
                                                    selected
                                                        ? 'border-[#26065D] bg-[#26065D] text-white dark:border-blue-400 dark:bg-blue-500'
                                                        : 'border-[#C9C7D1] bg-white text-[#5B5966] hover:bg-[#F7F6F9] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-400'
                                                )}
                                            >
                                                .{extension}
                                            </button>
                                        );
                                    })}
                                </div>
                                {form.errors.allowed_extensions && (
                                    <p className="mt-1 text-xs text-red-600">{form.errors.allowed_extensions}</p>
                                )}
                            </fieldset>
                        </div>

                        <div className="mt-8 border-t border-[#ECEBF0] pt-6 dark:border-slate-800">
                            <h2 className="text-xl font-bold text-[#191823] dark:text-white">Branding</h2>
                            <p className="mt-1 text-sm text-[#5B5966] dark:text-slate-400">
                                Used for buttons and highlights on the client upload pages.
                            </p>
                            <div className="mt-5 max-w-sm">
                                <Label htmlFor="brand-color">Brand colour</Label>
                                <div className="mt-1 flex items-center gap-2">
                                    <input
                                        id="brand-color"
                                        type="color"
                                        value={form.data.portal_brand_color}
                                        onChange={(e) => form.setData('portal_brand_color', e.target.value)}
                                        className="h-9 w-12 cursor-pointer rounded-[4px] border border-[#767483] p-1"
                                        aria-label="Pick brand colour"
                                    />
                                    <Input
                                        value={form.data.portal_brand_color}
                                        onChange={(e) => form.setData('portal_brand_color', e.target.value)}
                                        aria-label="Brand colour hex value"
                                    />
                                </div>
                                {form.errors.portal_brand_color && (
                                    <p className="mt-1 text-xs text-red-600">{form.errors.portal_brand_color}</p>
                                )}
                            </div>
                        </div>

                        <div className="mt-8 border-t border-[#ECEBF0] pt-6 dark:border-slate-800">
                            <h2 className="text-xl font-bold text-[#191823] dark:text-white">Upload page layout</h2>
                            <p className="mt-1 text-sm text-[#5B5966] dark:text-slate-400">
                                The default layout clients see. A request can still choose its own.
                            </p>
                            <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2">
                                {PORTAL_THEMES.map((theme) => {
                                    const Icon = theme.icon;
                                    const active = form.data.portal_theme === theme.key;
                                    return (
                                        <button
                                            key={theme.key}
                                            type="button"
                                            aria-pressed={active}
                                            onClick={() => form.setData('portal_theme', theme.key)}
                                            className={cn(
                                                'flex items-start gap-4 rounded-md border p-4 text-left transition-colors cursor-pointer',
                                                active
                                                    ? 'border-[#26065D] bg-[#F7F6F9] ring-1 ring-[#26065D] dark:border-blue-400 dark:bg-slate-800'
                                                    : 'border-[#E3E1E8] hover:bg-[#F7F6F9] dark:border-slate-700 dark:hover:bg-slate-800/50'
                                            )}
                                        >
                                            <span
                                                className={cn(
                                                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-md',
                                                    active
                                                        ? 'bg-[#26065D] text-white dark:bg-blue-500'
                                                        : 'bg-[#ECEBF0] text-[#353342] dark:bg-slate-800 dark:text-slate-300'
                                                )}
                                            >
                                                <Icon className="h-5 w-5" />
                                            </span>
                                            <span className="min-w-0">
                                                <span className="block text-[15px] font-semibold text-[#191823] dark:text-white">
                                                    {theme.name}
                                                </span>
                                                <span className="mt-0.5 block text-sm text-[#5B5966] dark:text-slate-400">
                                                    {theme.desc}
                                                </span>
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="mt-8 flex justify-end border-t border-[#ECEBF0] pt-5 dark:border-slate-800">
                            <Button type="submit" size="lg" disabled={form.processing}>
                                {form.processing ? 'Saving…' : 'Save changes'}
                            </Button>
                        </div>
                    </Card>
                </form>
            </div>
        </ClientPortalLayout>
    );
}
