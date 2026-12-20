import { Head, router } from '@inertiajs/react';
import {
    LayoutTemplate,
    Plus,
    Search,
    Sparkles,
    Trash2,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import {
    Badge,
    Button,
    Card,
    CardContent,
    Input,
    Label,
    Modal,
    Select,
    Textarea,
} from '@/components/ui/primitives';
import { FormsLayout } from '@/layouts/FormsLayout';
import { cn } from '@/lib/utils';

interface TemplateField {
    field_key?: string;
    type: string;
    label: string;
    is_required?: boolean;
    width?: 'full' | 'half';
    placeholder?: string;
    options?: { label: string; value: string }[];
    upload_config?: Record<string, unknown>;
}

interface FormTemplateItem {
    id?: string;
    name: string;
    description: string | null;
    category: string;
    submit_button_label?: string;
    fields: TemplateField[];
    is_custom?: boolean;
    creator?: { name: string } | null;
}

interface ExistingFormOption {
    id: string;
    name: string;
    description: string | null;
    fields_count: number;
}

const STARTER_TEMPLATES: FormTemplateItem[] = [
    {
        name: 'Client KYC & Document Onboarding',
        description: 'Collect legal entity details, primary contact, and passport/trade license uploads.',
        category: 'Client Onboarding',
        fields: [
            { field_key: 'company_name', type: 'text', label: 'Legal Company Name', is_required: true, width: 'half' },
            { field_key: 'contact_email', type: 'email', label: 'Primary Contact Email', is_required: true, width: 'half' },
            { field_key: 'entity_type', type: 'select', label: 'Entity Type', is_required: true, width: 'full', options: [{ label: 'LLC', value: 'llc' }, { label: 'Corporation', value: 'corp' }, { label: 'Sole Proprietorship', value: 'sole_prop' }] },
            { field_key: 'kyc_documents', type: 'file_upload', label: 'Trade License & ID Upload', is_required: true, width: 'full', upload_config: { allowed_extensions: ['pdf', 'jpg', 'png'], max_file_size_mb: 25, allow_multiple: true, max_files: 5, dropzone_text: 'Drag & drop Trade License and ID copies here', save_to_client_folder: true } },
        ],
    },
    {
        name: 'Tax & Accounting Intake Form',
        description: 'Gather fiscal year details, VAT TRN, and supporting bank/invoice statements.',
        category: 'Accounting',
        fields: [
            { field_key: 'tax_registration_no', type: 'text', label: 'Tax Registration Number (TRN)', is_required: true, width: 'half' },
            { field_key: 'fiscal_period_end', type: 'date', label: 'Fiscal Period End', is_required: true, width: 'half' },
            { field_key: 'bank_statements', type: 'file_upload', label: 'Bank Statements (PDF/CSV)', is_required: true, width: 'full', upload_config: { allowed_extensions: ['pdf', 'csv', 'xlsx'], max_file_size_mb: 50, allow_multiple: true, max_files: 10, dropzone_text: 'Drag & drop bank statements here', save_to_client_folder: true } },
        ],
    },
    {
        name: 'Vendor Registration & Compliance',
        description: 'Onboard new suppliers with banking details, compliance confirmation, and W-9/certificate uploads.',
        category: 'Procurement',
        fields: [
            { field_key: 'vendor_name', type: 'text', label: 'Vendor Legal Name', is_required: true, width: 'half' },
            { field_key: 'vendor_website', type: 'url', label: 'Website', is_required: false, width: 'half' },
            { field_key: 'compliance_confirm', type: 'toggle', label: 'We confirm all tax and compliance records are accurate', is_required: true, width: 'full' },
            { field_key: 'compliance_pack', type: 'file_upload', label: 'Registration & Tax Certificates', is_required: true, width: 'full', upload_config: { allowed_extensions: ['pdf'], max_file_size_mb: 25, allow_multiple: true, max_files: 5, dropzone_text: 'Drag & drop compliance PDFs here', save_to_client_folder: true } },
        ],
    },
    {
        name: 'Employee Onboarding Pack',
        description: 'Collect new hire personal info, emergency contacts, start date, and signed ID/visa documents.',
        category: 'Human Resources',
        fields: [
            { field_key: 'employee_name', type: 'text', label: 'Full Legal Name', is_required: true, width: 'half' },
            { field_key: 'start_date', type: 'date', label: 'Start Date', is_required: true, width: 'half' },
            { field_key: 'phone_number', type: 'phone', label: 'Mobile Number', is_required: true, width: 'half' },
            { field_key: 'personal_email', type: 'email', label: 'Personal Email', is_required: true, width: 'half' },
            { field_key: 'id_documents', type: 'file_upload', label: 'Passport / National ID & Visa', is_required: true, width: 'full', upload_config: { allowed_extensions: ['pdf', 'jpg', 'png'], max_file_size_mb: 25, allow_multiple: true, max_files: 5, dropzone_text: 'Drag & drop ID and visa scans here', save_to_client_folder: true } },
        ],
    },
    {
        name: 'Legal Matter Intake & Retainer',
        description: 'Gather case summary, urgency rating, opposing party info, and supporting evidence files.',
        category: 'Legal',
        fields: [
            { field_key: 'client_full_name', type: 'text', label: 'Client Name', is_required: true, width: 'half' },
            { field_key: 'matter_type', type: 'radio', label: 'Matter Category', is_required: true, width: 'half', options: [{ label: 'Corporate / Commercial', value: 'corporate' }, { label: 'Employment', value: 'employment' }, { label: 'Dispute / Litigation', value: 'dispute' }] },
            { field_key: 'matter_summary', type: 'textarea', label: 'Matter Summary', is_required: true, width: 'full' },
            { field_key: 'supporting_docs', type: 'file_upload', label: 'Contracts & Supporting Evidence', is_required: false, width: 'full', upload_config: { allowed_extensions: ['pdf', 'doc', 'docx'], max_file_size_mb: 50, allow_multiple: true, max_files: 10, dropzone_text: 'Drag & drop contracts or evidence here', save_to_client_folder: true } },
        ],
    },
    {
        name: 'Real Estate Tenant Application',
        description: 'Screen prospective tenants with employment details, move-in date, and income/ID verification.',
        category: 'Real Estate',
        fields: [
            { field_key: 'applicant_name', type: 'text', label: 'Applicant Full Name', is_required: true, width: 'half' },
            { field_key: 'move_in_date', type: 'date', label: 'Preferred Move-in Date', is_required: true, width: 'half' },
            { field_key: 'monthly_income', type: 'number', label: 'Monthly Income', is_required: true, width: 'half' },
            { field_key: 'tenant_rating', type: 'rating', label: 'Application Urgency', is_required: false, width: 'half' },
            { field_key: 'income_proof', type: 'file_upload', label: 'ID & Proof of Income', is_required: true, width: 'full', upload_config: { allowed_extensions: ['pdf', 'jpg', 'png'], max_file_size_mb: 25, allow_multiple: true, max_files: 6, dropzone_text: 'Drag & drop payslips and ID here', save_to_client_folder: true } },
        ],
    },
    {
        name: 'Company Formation & License Renewal',
        description: 'Collect shareholder details, business activity, and trade license/MOA documents for setup or renewal.',
        category: 'Corporate Services',
        fields: [
            { field_key: 'trade_name', type: 'text', label: 'Proposed / Existing Trade Name', is_required: true, width: 'half' },
            { field_key: 'license_number', type: 'text', label: 'License Number (if renewal)', is_required: false, width: 'half' },
            { field_key: 'jurisdiction', type: 'select', label: 'Jurisdiction', is_required: true, width: 'half', options: [{ label: 'Mainland', value: 'mainland' }, { label: 'Free Zone', value: 'freezone' }, { label: 'Offshore', value: 'offshore' }] },
            { field_key: 'expiry_date', type: 'date', label: 'Current License Expiry Date', is_required: false, width: 'half' },
            { field_key: 'license_docs', type: 'file_upload', label: 'Shareholder Passports, MOA & License', is_required: true, width: 'full', upload_config: { allowed_extensions: ['pdf', 'jpg', 'png'], max_file_size_mb: 25, allow_multiple: true, max_files: 8, dropzone_text: 'Drag & drop corporate documents here', save_to_client_folder: true } },
        ],
    },
    {
        name: 'Insurance Claim Submission',
        description: 'Capture policy number, incident date, claim description, and photo/invoice evidence.',
        category: 'Insurance',
        fields: [
            { field_key: 'policy_number', type: 'text', label: 'Policy Number', is_required: true, width: 'half' },
            { field_key: 'incident_date', type: 'date', label: 'Date of Incident', is_required: true, width: 'half' },
            { field_key: 'claim_amount', type: 'number', label: 'Estimated Claim Amount', is_required: true, width: 'half' },
            { field_key: 'claim_type', type: 'select', label: 'Claim Type', is_required: true, width: 'half', options: [{ label: 'Medical', value: 'medical' }, { label: 'Motor / Auto', value: 'motor' }, { label: 'Property', value: 'property' }, { label: 'Liability', value: 'liability' }] },
            { field_key: 'incident_details', type: 'textarea', label: 'Incident Description', is_required: true, width: 'full' },
            { field_key: 'claim_evidence', type: 'file_upload', label: 'Invoices, Police/Medical Reports & Photos', is_required: true, width: 'full', upload_config: { allowed_extensions: ['pdf', 'jpg', 'png', 'webp'], max_file_size_mb: 25, allow_multiple: true, max_files: 10, dropzone_text: 'Drag & drop supporting claim files here', save_to_client_folder: true } },
        ],
    },
    {
        name: 'Financial Audit Readiness Pack',
        description: 'Collect trial balance, general ledger, fixed asset register, and signed management letter.',
        category: 'Accounting',
        fields: [
            { field_key: 'audit_year', type: 'text', label: 'Audit Fiscal Year', is_required: true, width: 'half' },
            { field_key: 'auditor_contact', type: 'email', label: 'Finance Controller Email', is_required: true, width: 'half' },
            { field_key: 'trial_balance', type: 'file_upload', label: 'Trial Balance & General Ledger (Excel/PDF)', is_required: true, width: 'full', upload_config: { allowed_extensions: ['xlsx', 'csv', 'pdf'], max_file_size_mb: 50, allow_multiple: true, max_files: 10, dropzone_text: 'Drag & drop audit workbooks here', save_to_client_folder: true } },
            { field_key: 'management_rep', type: 'signature', label: 'Authorized Signatory Confirmation', is_required: true, width: 'full' },
        ],
    },
    {
        name: 'Loan & Credit Application',
        description: 'Collect borrower details, requested facility amount, and 6-month bank statements & IDs.',
        category: 'Finance',
        fields: [
            { field_key: 'borrower_name', type: 'text', label: 'Applicant / Business Name', is_required: true, width: 'half' },
            { field_key: 'requested_amount', type: 'number', label: 'Requested Facility Amount', is_required: true, width: 'half' },
            { field_key: 'contact_phone', type: 'phone', label: 'Phone Number', is_required: true, width: 'half' },
            { field_key: 'borrower_email', type: 'email', label: 'Email Address', is_required: true, width: 'half' },
            { field_key: 'financial_statements', type: 'file_upload', label: '6-Month Bank Statements & Financial Reports', is_required: true, width: 'full', upload_config: { allowed_extensions: ['pdf', 'xlsx'], max_file_size_mb: 50, allow_multiple: true, max_files: 8, dropzone_text: 'Drag & drop statements and financials here', save_to_client_folder: true } },
        ],
    },
    {
        name: 'Freelancer & Contractor Onboarding',
        description: 'Onboard independent contractors with payout details, NDA acceptance, and portfolio/tax ID uploads.',
        category: 'Human Resources',
        fields: [
            { field_key: 'contractor_name', type: 'text', label: 'Full Name / Studio Name', is_required: true, width: 'half' },
            { field_key: 'contractor_email', type: 'email', label: 'Email Address', is_required: true, width: 'half' },
            { field_key: 'hourly_rate', type: 'number', label: 'Agreed Rate', is_required: false, width: 'half' },
            { field_key: 'nda_accepted', type: 'toggle', label: 'I accept the Independent Contractor NDA & Confidentiality Terms', is_required: true, width: 'full' },
            { field_key: 'contractor_docs', type: 'file_upload', label: 'ID, Tax Form & Signed Agreement', is_required: true, width: 'full', upload_config: { allowed_extensions: ['pdf', 'jpg', 'png'], max_file_size_mb: 25, allow_multiple: true, max_files: 5, dropzone_text: 'Drag & drop ID and tax forms here', save_to_client_folder: true } },
        ],
    },
    {
        name: 'Patient / Client Medical Intake',
        description: 'Securely collect patient contact info, medical history notes, insurance card, and consent signature.',
        category: 'Healthcare',
        fields: [
            { field_key: 'patient_name', type: 'text', label: 'Patient Full Name', is_required: true, width: 'half' },
            { field_key: 'dob', type: 'date', label: 'Date of Birth', is_required: true, width: 'half' },
            { field_key: 'patient_phone', type: 'phone', label: 'Phone Number', is_required: true, width: 'half' },
            { field_key: 'medical_notes', type: 'textarea', label: 'Allergies / Medical Notes', is_required: false, width: 'full' },
            { field_key: 'insurance_card', type: 'file_upload', label: 'Insurance Card & Referral Upload', is_required: true, width: 'full', upload_config: { allowed_extensions: ['pdf', 'jpg', 'png'], max_file_size_mb: 25, allow_multiple: true, max_files: 4, dropzone_text: 'Drag & drop insurance card scans here', save_to_client_folder: true } },
            { field_key: 'consent_signature', type: 'signature', label: 'Patient Consent Signature', is_required: true, width: 'full' },
        ],
    },
];

const FIELD_TYPES = [
    { value: 'text', label: 'Short Text' },
    { value: 'textarea', label: 'Long Text' },
    { value: 'email', label: 'Email Address' },
    { value: 'phone', label: 'Phone Number' },
    { value: 'number', label: 'Number' },
    { value: 'date', label: 'Date' },
    { value: 'url', label: 'Website URL' },
    { value: 'select', label: 'Dropdown Select' },
    { value: 'radio', label: 'Single Choice (Radio)' },
    { value: 'toggle', label: 'Yes/No Toggle' },
    { value: 'file_upload', label: 'File Upload Zone' },
    { value: 'signature', label: 'Signature' },
];

const CATEGORIES = [
    'All',
    'Custom',
    'Client Onboarding',
    'Accounting',
    'Corporate Services',
    'Human Resources',
    'Legal',
    'Procurement',
    'Real Estate',
    'Insurance',
    'Finance',
    'Healthcare',
];

export default function FormTemplates({
    customTemplates = [],
    existingForms = [],
}: {
    customTemplates?: FormTemplateItem[];
    existingForms?: ExistingFormOption[];
}) {
    const [search, setSearch] = useState('');
    const [selectedCategory, setSelectedCategory] = useState('All');
    const [createModal, setCreateModal] = useState(false);
    const [createMode, setCreateMode] = useState<'scratch' | 'from_form'>('scratch');
    const [submitting, setSubmitting] = useState(false);

    // Create Template state
    const [tplName, setTplName] = useState('');
    const [tplCategory, setTplCategory] = useState('Client Onboarding');
    const [tplDesc, setTplDesc] = useState('');
    const [tplButtonLabel, setTplButtonLabel] = useState('Submit Form');
    const [sourceFormId, setSourceFormId] = useState(existingForms[0]?.id ?? '');
    const [tplFields, setTplFields] = useState<TemplateField[]>([
        { type: 'text', label: 'Full Name', is_required: true, width: 'half' },
        { type: 'email', label: 'Email Address', is_required: true, width: 'half' },
        { type: 'file_upload', label: 'Supporting Documents', is_required: true, width: 'full' },
    ]);

    const allTemplates = useMemo<FormTemplateItem[]>(() => {
        const custom = customTemplates.map((t) => ({ ...t, is_custom: true }));
        return [...custom, ...STARTER_TEMPLATES];
    }, [customTemplates]);

    const filteredTemplates = useMemo(() => {
        const q = search.trim().toLowerCase();
        return allTemplates.filter((tpl) => {
            if (selectedCategory === 'Custom' && !tpl.is_custom) {
                return false;
            }
            if (
                selectedCategory !== 'All' &&
                selectedCategory !== 'Custom' &&
                tpl.category !== selectedCategory
            ) {
                return false;
            }
            if (!q) {
                return true;
            }
            return (
                tpl.name.toLowerCase().includes(q) ||
                (tpl.description ?? '').toLowerCase().includes(q) ||
                tpl.category.toLowerCase().includes(q)
            );
        });
    }, [allTemplates, search, selectedCategory]);

    const createFromTemplate = (tpl: FormTemplateItem) => {
        router.post('/app/forms', {
            name: tpl.name,
            description: tpl.description,
            status: 'published',
            submit_button_label: tpl.submit_button_label || 'Submit Form',
            fields: tpl.fields,
        } as never);
    };

    const addFieldRow = () => {
        setTplFields((prev) => [
            ...prev,
            { type: 'text', label: `Field ${prev.length + 1}`, is_required: false, width: 'full' },
        ]);
    };

    const updateFieldRow = (index: number, patch: Partial<TemplateField>) => {
        setTplFields((prev) => prev.map((f, i) => (i === index ? { ...f, ...patch } : f)));
    };

    const removeFieldRow = (index: number) => {
        setTplFields((prev) => prev.filter((_, i) => i !== index));
    };

    const handleCreateTemplate = (e: React.FormEvent) => {
        e.preventDefault();
        setSubmitting(true);

        const payload =
            createMode === 'from_form'
                ? {
                      name: tplName,
                      description: tplDesc,
                      category: tplCategory,
                      submit_button_label: tplButtonLabel,
                      source_form_id: sourceFormId,
                  }
                : {
                      name: tplName,
                      description: tplDesc,
                      category: tplCategory,
                      submit_button_label: tplButtonLabel,
                      fields: tplFields.map((f) => ({
                          ...f,
                          options:
                              f.type === 'select' || f.type === 'radio'
                                  ? f.options ?? [
                                        { label: 'Option 1', value: 'option_1' },
                                        { label: 'Option 2', value: 'option_2' },
                                    ]
                                  : undefined,
                      })),
                  };

        router.post('/app/forms/templates', payload as never, {
            onSuccess: () => {
                setCreateModal(false);
                setTplName('');
                setTplDesc('');
            },
            onFinish: () => setSubmitting(false),
        });
    };

    return (
        <FormsLayout>
            <Head title="Form Templates" />
            <div className="page-body space-y-6 bg-white dark:bg-slate-950">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <h1 className="text-[28px] leading-[36px] font-normal tracking-[-0.015em] text-[#191823] dark:text-white">
                            Form Templates
                        </h1>
                        <p className="mt-1 text-[13.5px] text-[#5E5C6C] dark:text-slate-400">
                            Start quickly with {allTemplates.length} ready-made templates or create your own reusable workspace templates.
                        </p>
                    </div>
                    <Button variant="primary" onClick={() => setCreateModal(true)}>
                        <Plus className="h-4 w-4" />
                        Create Template
                    </Button>
                </div>

                {/* Search & Category Filter */}
                <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-3">
                        <div className="relative w-full sm:w-72">
                            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-[#5E5C6C]" />
                            <Input
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Search templates..."
                                className="pl-8"
                            />
                        </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                        {CATEGORIES.map((cat) => (
                            <button
                                key={cat}
                                type="button"
                                onClick={() => setSelectedCategory(cat)}
                                className={cn(
                                    'rounded-[4px] border px-3 py-1 text-[12.5px] font-medium transition cursor-pointer',
                                    selectedCategory === cat
                                        ? 'border-[#26065D] bg-[#26065D] text-white'
                                        : 'border-[#E6E5EA] bg-[#F7F6F9] text-[#353342] hover:bg-[#ECEBF0] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                                )}
                            >
                                {cat}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {filteredTemplates.map((tpl) => (
                        <Card
                            key={tpl.id ?? `starter-${tpl.name}`}
                            className="flex flex-col justify-between transition hover:border-[#26065D]"
                        >
                            <CardContent className="space-y-3 p-5">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        {tpl.is_custom ? (
                                            <Sparkles className="h-4 w-4 text-[#26065D]" />
                                        ) : (
                                            <LayoutTemplate className="h-4 w-4 text-[#26065D]" />
                                        )}
                                        <Badge variant={tpl.is_custom ? 'blue' : 'purple'}>
                                            {tpl.category}
                                        </Badge>
                                        {tpl.is_custom && <Badge variant="green">Custom</Badge>}
                                    </div>
                                    {tpl.is_custom && tpl.id && (
                                        <button
                                            type="button"
                                            title="Delete custom template"
                                            onClick={() => {
                                                if (confirm(`Delete template "${tpl.name}"?`)) {
                                                    router.delete(`/app/forms/templates/${tpl.id}`);
                                                }
                                            }}
                                            className="rounded p-1 text-[#5E5C6C] hover:bg-red-50 hover:text-red-600 cursor-pointer"
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                    )}
                                </div>
                                <h2 className="text-[16px] font-semibold text-[#191823] dark:text-white">
                                    {tpl.name}
                                </h2>
                                <p className="text-[13px] leading-relaxed text-[#5E5C6C] dark:text-slate-400">
                                    {tpl.description || 'Reusable form template ready for immediate deployment.'}
                                </p>
                                <div className="text-[12px] text-[#767483]">
                                    {tpl.fields.length} pre-configured {tpl.fields.length === 1 ? 'field' : 'fields'}
                                    {tpl.creator?.name ? ` · Created by ${tpl.creator.name}` : ''}
                                </div>
                            </CardContent>
                            <div className="border-t border-[#E6E5EA] p-4 dark:border-slate-800">
                                <Button
                                    variant="primary"
                                    size="sm"
                                    className="w-full"
                                    onClick={() => createFromTemplate(tpl)}
                                >
                                    <Plus className="h-4 w-4" />
                                    Use Template
                                </Button>
                            </div>
                        </Card>
                    ))}
                </div>
            </div>

            {/* Create Ready-Made Template Modal */}
            <Modal
                open={createModal}
                onClose={() => setCreateModal(false)}
                title="Create Ready-Made Form Template"
                description="Save a reusable template for your workspace from scratch or from an existing form."
                maxWidth="max-w-2xl"
            >
                <form onSubmit={handleCreateTemplate} className="space-y-4">
                    {existingForms.length > 0 && (
                        <div className="flex rounded-[4px] border border-[#E6E5EA] bg-[#F7F6F9] p-1 dark:border-slate-800 dark:bg-slate-900">
                            <button
                                type="button"
                                onClick={() => setCreateMode('scratch')}
                                className={cn(
                                    'flex-1 rounded-[4px] px-3 py-1.5 text-[13px] font-medium transition cursor-pointer',
                                    createMode === 'scratch'
                                        ? 'bg-white text-[#191823] shadow-xs dark:bg-slate-800 dark:text-white'
                                        : 'text-[#5E5C6C]'
                                )}
                            >
                                Build Custom Fields
                            </button>
                            <button
                                type="button"
                                onClick={() => setCreateMode('from_form')}
                                className={cn(
                                    'flex-1 rounded-[4px] px-3 py-1.5 text-[13px] font-medium transition cursor-pointer',
                                    createMode === 'from_form'
                                        ? 'bg-white text-[#191823] shadow-xs dark:bg-slate-800 dark:text-white'
                                        : 'text-[#5E5C6C]'
                                )}
                            >
                                Save from Existing Form
                            </button>
                        </div>
                    )}

                    <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                            <Label htmlFor="tpl-name">Template Name</Label>
                            <Input
                                id="tpl-name"
                                value={tplName}
                                onChange={(e) => setTplName(e.target.value)}
                                placeholder="e.g., VIP Client Onboarding Pack"
                                required
                                className="mt-1"
                            />
                        </div>
                        <div>
                            <Label htmlFor="tpl-category">Category</Label>
                            <Select
                                id="tpl-category"
                                value={tplCategory}
                                onChange={(e) => setTplCategory(e.target.value)}
                                className="mt-1"
                            >
                                {CATEGORIES.filter((c) => c !== 'All').map((cat) => (
                                    <option key={cat} value={cat}>
                                        {cat}
                                    </option>
                                ))}
                            </Select>
                        </div>
                    </div>

                    <div>
                        <Label htmlFor="tpl-desc">Description</Label>
                        <Textarea
                            id="tpl-desc"
                            rows={2}
                            value={tplDesc}
                            onChange={(e) => setTplDesc(e.target.value)}
                            placeholder="Explain what this template collects..."
                            className="mt-1"
                        />
                    </div>

                    {createMode === 'from_form' ? (
                        <div>
                            <Label htmlFor="source-form">Source Form</Label>
                            <Select
                                id="source-form"
                                value={sourceFormId}
                                onChange={(e) => {
                                    setSourceFormId(e.target.value);
                                    const picked = existingForms.find((f) => f.id === e.target.value);
                                    if (picked && !tplName) {
                                        setTplName(`${picked.name} Template`);
                                    }
                                }}
                                className="mt-1"
                            >
                                {existingForms.map((f) => (
                                    <option key={f.id} value={f.id}>
                                        {f.name} ({f.fields_count} fields)
                                    </option>
                                ))}
                            </Select>
                        </div>
                    ) : (
                        <div className="space-y-2.5">
                            <div className="flex items-center justify-between">
                                <Label>Template Fields ({tplFields.length})</Label>
                                <Button type="button" size="xs" variant="outline" onClick={addFieldRow}>
                                    <Plus className="h-3.5 w-3.5" /> Add Field
                                </Button>
                            </div>
                            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                                {tplFields.map((field, idx) => (
                                    <div
                                        key={idx}
                                        className="grid grid-cols-12 items-center gap-2 rounded-[4px] border border-[#E6E5EA] bg-[#F7F6F9] p-2 dark:border-slate-800 dark:bg-slate-900"
                                    >
                                        <div className="col-span-5">
                                            <Input
                                                value={field.label}
                                                onChange={(e) =>
                                                    updateFieldRow(idx, { label: e.target.value })
                                                }
                                                placeholder="Field label"
                                                required
                                                className="h-8 text-xs"
                                            />
                                        </div>
                                        <div className="col-span-4">
                                            <Select
                                                value={field.type}
                                                onChange={(e) =>
                                                    updateFieldRow(idx, { type: e.target.value })
                                                }
                                                className="h-8 text-xs"
                                            >
                                                {FIELD_TYPES.map((ft) => (
                                                    <option key={ft.value} value={ft.value}>
                                                        {ft.label}
                                                    </option>
                                                ))}
                                            </Select>
                                        </div>
                                        <label className="col-span-2 flex items-center gap-1 text-[12px] text-[#353342] dark:text-slate-300">
                                            <input
                                                type="checkbox"
                                                checked={!!field.is_required}
                                                onChange={(e) =>
                                                    updateFieldRow(idx, {
                                                        is_required: e.target.checked,
                                                    })
                                                }
                                            />
                                            Req
                                        </label>
                                        <div className="col-span-1 text-right">
                                            {tplFields.length > 1 && (
                                                <button
                                                    type="button"
                                                    onClick={() => removeFieldRow(idx)}
                                                    className="rounded p-1 text-[#5E5C6C] hover:text-red-600 cursor-pointer"
                                                    title="Remove field"
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="flex justify-end gap-2 border-t border-[#E6E5EA] pt-4 dark:border-slate-800">
                        <Button type="button" variant="outline" onClick={() => setCreateModal(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" variant="primary" disabled={submitting}>
                            {submitting ? 'Saving...' : 'Save Ready-Made Template'}
                        </Button>
                    </div>
                </form>
            </Modal>
        </FormsLayout>
    );
}
