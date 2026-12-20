import { Head, router, usePage } from '@inertiajs/react';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { PortalFormRenderer } from '@/components/PortalFormRenderer';
import { Card, CardContent } from '@/components/ui/primitives';
import type { BuilderField, FormTemplateDesign } from '@/pages/ClientPortal/FormBuilder/types';
import { cn } from '@/lib/utils';
import type { PageProps } from '@/types';

export default function PublicForm({
    token,
    form,
    organization,
    brandColor = '#4F46E5',
}: {
    token: string;
    form: {
        id: string;
        name: string;
        description: string | null;
        submit_button_label: string;
        settings: {
            template_design?: FormTemplateDesign;
            accent_color?: string;
        } | null;
        fields: BuilderField[];
    };
    organization: { id: string; name: string; logo_path: string | null };
    brandColor?: string;
}) {
    const { flash, errors } = usePage<PageProps>().props;
    const [submitting, setSubmitting] = useState(false);

    const templateDesign: FormTemplateDesign =
        form.settings?.template_design ?? 'classic_card';
    const accentColor = form.settings?.accent_color ?? brandColor;

    const handleSubmit = (
        values: Record<string, unknown>,
        files: Record<string, File[]>
    ) => {
        const fd = new FormData();
        for (const [key, val] of Object.entries(values)) {
            if (Array.isArray(val)) {
                val.forEach((v) => fd.append(`values[${key}][]`, String(v)));
            } else if (val !== null && val !== undefined) {
                fd.append(`values[${key}]`, String(val));
            }
        }
        for (const [key, fileList] of Object.entries(files)) {
            fileList.forEach((file) => {
                fd.append(`files[${key}][]`, file);
            });
        }

        setSubmitting(true);
        router.post(`/forms/${token}`, fd, {
            forceFormData: true,
            onFinish: () => setSubmitting(false),
        });
    };

    return (
        <div className="min-h-screen bg-slate-50 px-4 py-10 dark:bg-slate-950">
            <Head title={`${form.name} · ${organization.name}`} />

            <div className="mx-auto max-w-3xl space-y-5">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                        <div
                            className="flex h-9 w-9 items-center justify-center rounded-lg text-sm font-bold text-white"
                            style={{ backgroundColor: accentColor }}
                        >
                            {organization.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                            <div className="text-sm font-bold text-slate-900 dark:text-white">
                                {organization.name}
                            </div>
                            <div className="flex items-center gap-1 text-2xs text-slate-500">
                                <ShieldCheck className="h-3 w-3 text-emerald-600" />
                                Secure Form Submission
                            </div>
                        </div>
                    </div>
                </div>

                {flash?.success && (
                    <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700 dark:border-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        {flash.success}
                    </div>
                )}

                <Card
                    className={cn(
                        templateDesign === 'classic_card' && 'border-t-4',
                        templateDesign === 'minimal_flat' && 'border-0 bg-transparent shadow-none'
                    )}
                    style={
                        templateDesign === 'classic_card'
                            ? { borderTopColor: accentColor }
                            : undefined
                    }
                >
                    <CardContent className={cn(templateDesign === 'minimal_flat' ? 'p-0' : 'p-6')}>
                        <PortalFormRenderer
                            formName={form.name}
                            formDescription={form.description}
                            submitButtonLabel={form.submit_button_label}
                            fields={form.fields}
                            brandColor={accentColor}
                            templateDesign={templateDesign}
                            submitting={submitting}
                            errors={(errors as Record<string, string>) ?? {}}
                            onSubmit={handleSubmit}
                        />
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
