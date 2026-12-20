export type FormFieldType =
    | 'text'
    | 'textarea'
    | 'email'
    | 'phone'
    | 'number'
    | 'url'
    | 'date'
    | 'time'
    | 'select'
    | 'radio'
    | 'checkbox'
    | 'toggle'
    | 'rating'
    | 'file_upload'
    | 'signature'
    | 'heading'
    | 'divider';

export interface FieldOption {
    label: string;
    value: string;
}

export interface FieldValidationRules {
    min_length?: number | null;
    max_length?: number | null;
    min_value?: number | null;
    max_value?: number | null;
    step?: number | null;
    pattern?: string | null;
    custom_error?: string | null;
}

export interface FieldUploadConfig {
    allowed_extensions: string[];
    max_file_size_mb: number;
    allow_multiple: boolean;
    max_files: number;
    dropzone_text: string;
    save_to_client_folder: boolean;
}

export interface FieldConditionalLogic {
    enabled: boolean;
    field_key: string;
    operator: 'equals' | 'not_equals' | 'contains' | 'not_empty';
    value: string;
}

export interface BuilderField {
    id: string;
    field_key: string;
    type: FormFieldType;
    label: string;
    placeholder: string;
    help_text: string;
    default_value: string;
    is_required: boolean;
    width: 'full' | 'half';
    options: FieldOption[];
    validation_rules: FieldValidationRules;
    upload_config: FieldUploadConfig;
    conditional_logic: FieldConditionalLogic;
}

export type FormTemplateDesign =
    | 'classic_card'
    | 'split_header'
    | 'minimal_flat'
    | 'boxed_grid';

export const FORM_TEMPLATE_DESIGNS: {
    key: FormTemplateDesign;
    label: string;
    description: string;
}[] = [
    {
        key: 'classic_card',
        label: 'Classic Card',
        description: 'Clean white card with solid top accent border',
    },
    {
        key: 'split_header',
        label: 'Structured Header',
        description: 'Solid colored header block with crisp white form body',
    },
    {
        key: 'minimal_flat',
        label: 'Minimal Flat',
        description: 'Clean editorial layout with thin horizontal dividers',
    },
    {
        key: 'boxed_grid',
        label: 'Boxed Grid',
        description: 'Bordered field tiles in a structured 2-column grid',
    },
];

export interface PortalFormRecord {
    id: string;
    name: string;
    description: string | null;
    status: 'draft' | 'published' | 'archived';
    submit_button_label: string;
    success_message: string | null;
    is_active: boolean;
    public_token?: string | null;
    is_public_enabled?: boolean;
    settings: {
        template_design?: FormTemplateDesign;
        accent_color?: string;
        [key: string]: unknown;
    } | null;
    fields?: BuilderField[];
    fields_count?: number;
    submissions_count?: number;
    document_requests_count?: number;
    updated_at?: string;
    creator?: { id: number; name: string } | null;
}

export interface FieldCatalogItem {
    type: FormFieldType;
    label: string;
    category: 'Basic Inputs' | 'Choice & Rating' | 'Upload & Layout';
    description: string;
    defaultLabel: string;
    defaultPlaceholder: string;
}

export const FIELD_CATALOG: FieldCatalogItem[] = [
    {
        type: 'text',
        label: 'Short Text',
        category: 'Basic Inputs',
        description: 'Single-line text input',
        defaultLabel: 'Full Name',
        defaultPlaceholder: 'Enter text...',
    },
    {
        type: 'textarea',
        label: 'Long Text',
        category: 'Basic Inputs',
        description: 'Multi-line paragraph response',
        defaultLabel: 'Additional Notes',
        defaultPlaceholder: 'Enter details...',
    },
    {
        type: 'email',
        label: 'Email Address',
        category: 'Basic Inputs',
        description: 'Validated email input',
        defaultLabel: 'Email Address',
        defaultPlaceholder: 'name@company.com',
    },
    {
        type: 'phone',
        label: 'Phone Number',
        category: 'Basic Inputs',
        description: 'Telephone or mobile number',
        defaultLabel: 'Phone Number',
        defaultPlaceholder: '+1 (555) 000-0000',
    },
    {
        type: 'number',
        label: 'Number',
        category: 'Basic Inputs',
        description: 'Numeric value with min/max/step',
        defaultLabel: 'Amount / Quantity',
        defaultPlaceholder: '0',
    },
    {
        type: 'url',
        label: 'Website URL',
        category: 'Basic Inputs',
        description: 'Validated web address',
        defaultLabel: 'Company Website',
        defaultPlaceholder: 'https://example.com',
    },
    {
        type: 'date',
        label: 'Date Picker',
        category: 'Basic Inputs',
        description: 'Calendar date selection',
        defaultLabel: 'Effective Date',
        defaultPlaceholder: '',
    },
    {
        type: 'time',
        label: 'Time Picker',
        category: 'Basic Inputs',
        description: 'Time of day input',
        defaultLabel: 'Preferred Time',
        defaultPlaceholder: '',
    },
    {
        type: 'select',
        label: 'Dropdown Select',
        category: 'Choice & Rating',
        description: 'Single selection from dropdown',
        defaultLabel: 'Entity Type',
        defaultPlaceholder: 'Choose an option...',
    },
    {
        type: 'radio',
        label: 'Radio Group',
        category: 'Choice & Rating',
        description: 'Single choice radio buttons',
        defaultLabel: 'Priority Level',
        defaultPlaceholder: '',
    },
    {
        type: 'checkbox',
        label: 'Checkbox Group',
        category: 'Choice & Rating',
        description: 'Multiple choice checkboxes',
        defaultLabel: 'Services Required',
        defaultPlaceholder: '',
    },
    {
        type: 'toggle',
        label: 'Yes / No Switch',
        category: 'Choice & Rating',
        description: 'Boolean confirmation toggle',
        defaultLabel: 'I confirm the information is accurate',
        defaultPlaceholder: '',
    },
    {
        type: 'rating',
        label: 'Star Rating',
        category: 'Choice & Rating',
        description: '1 to 5 star rating selector',
        defaultLabel: 'Satisfaction Rating',
        defaultPlaceholder: '',
    },
    {
        type: 'file_upload',
        label: 'File Upload',
        category: 'Upload & Layout',
        description: 'Drag & drop file upload to Documents',
        defaultLabel: 'Supporting Document Upload',
        defaultPlaceholder: '',
    },
    {
        type: 'signature',
        label: 'Typed Signature',
        category: 'Upload & Layout',
        description: 'Legal name confirmation signature',
        defaultLabel: 'Authorized Signature',
        defaultPlaceholder: 'Type your full legal name',
    },
    {
        type: 'heading',
        label: 'Section Heading',
        category: 'Upload & Layout',
        description: 'Organize form into sections',
        defaultLabel: 'Section Title',
        defaultPlaceholder: '',
    },
    {
        type: 'divider',
        label: 'Divider Line',
        category: 'Upload & Layout',
        description: 'Visual horizontal separator',
        defaultLabel: 'Divider',
        defaultPlaceholder: '',
    },
];

export function createDefaultField(type: FormFieldType, index: number): BuilderField {
    const catalogItem = FIELD_CATALOG.find((item) => item.type === type) ?? FIELD_CATALOG[0];
    const uid = `fld_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const slugBase = catalogItem.defaultLabel
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '');

    return {
        id: uid,
        field_key: `${slugBase}_${index + 1}`,
        type,
        label: catalogItem.defaultLabel,
        placeholder: catalogItem.defaultPlaceholder,
        help_text: type === 'heading' ? 'Provide instructions for this section.' : '',
        default_value: '',
        is_required: type === 'file_upload',
        width: 'full',
        options: ['select', 'radio', 'checkbox'].includes(type)
            ? [
                  { label: 'Option 1', value: 'option_1' },
                  { label: 'Option 2', value: 'option_2' },
              ]
            : [],
        validation_rules: {
            min_length: null,
            max_length: null,
            min_value: null,
            max_value: null,
            step: null,
            pattern: null,
            custom_error: null,
        },
        upload_config: {
            allowed_extensions: ['pdf', 'jpg', 'jpeg', 'png'],
            max_file_size_mb: 25,
            allow_multiple: false,
            max_files: 5,
            dropzone_text: 'Drag & drop files here, or click to browse',
            save_to_client_folder: true,
        },
        conditional_logic: {
            enabled: false,
            field_key: '',
            operator: 'equals',
            value: '',
        },
    };
}
