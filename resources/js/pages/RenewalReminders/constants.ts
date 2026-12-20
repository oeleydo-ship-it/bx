export interface ReminderLogRow {
    id: string;
    days_before: number;
    recipient_email: string;
    sent_at: string;
}

export interface ChecklistItem {
    id: string;
    title: string;
    completed: boolean;
    completed_at: string | null;
}

export interface ReminderDocumentSummary {
    id: string;
    name: string;
    original_filename?: string;
    extension: string;
    mime_type: string;
    size_bytes: number;
    current_version?: number;
    folder_id: string | null;
    is_previewable?: boolean;
    created_at?: string | null;
    updated_at?: string | null;
}

export interface ReminderFileAttachment {
    attachment_id: string;
    role: 'primary_document' | 'renewal_quote' | 'payment_receipt' | 'renewed_certificate' | 'supporting_file';
    label: string | null;
    is_primary: boolean;
    attached_at: string | null;
    uploader: { id: number; name: string; email: string } | null;
    document: ReminderDocumentSummary;
}

export interface ReminderNoteEntry {
    id: string;
    entry_type: 'note' | 'status_change' | 'renewal' | 'document';
    content: string;
    metadata: Record<string, unknown> | null;
    created_at: string | null;
    author: { id: number; name: string; email: string } | null;
}

export type WorkflowStatus =
    | 'active'
    | 'in_progress'
    | 'pending_approval'
    | 'on_hold'
    | 'renewed'
    | 'dismissed';

export type ComputedReminderStatus =
    | WorkflowStatus
    | 'expired'
    | 'expiring_soon';

export type ReminderPriority = 'low' | 'medium' | 'high' | 'critical';

export interface ReminderRow {
    id: string;
    title: string;
    reminder_type: 'document' | 'saas_subscription';
    category: string;
    vendor_name: string | null;
    vendor_url: string | null;
    expires_on: string;
    started_on: string | null;
    days_remaining: number;
    computed_status: ComputedReminderStatus;
    urgency_state: 'expired' | 'expiring_soon' | 'on_track' | 'closed';
    status: WorkflowStatus;
    priority: ReminderPriority;
    assigned_to: number | null;
    recipient_email: string;
    notify_days_before: number[] | null;
    amount_cents: number | null;
    currency: string;
    billing_cycle: 'monthly' | 'quarterly' | 'annual' | 'one_time' | null;
    auto_renew: boolean;
    seats_count: number | null;
    cost_per_seat_cents: number | null;
    department: string | null;
    reference_number: string | null;
    notice_period_days: number | null;
    notice_deadline?: string | null;
    notes: string | null;
    checklist: ChecklistItem[];
    last_notified_at: string | null;
    renewed_at: string | null;
    monthly_cost_cents: number;
    annual_cost_cents: number;
    suggested_next_expiry: string | null;
    attachments_count: number;
    note_entries_count: number;
    document?: ReminderDocumentSummary | null;
    client?: { id: string; name: string; email?: string } | null;
    creator?: { id: number; name: string; email: string } | null;
    assignee?: { id: number; name: string; email: string } | null;
    logs?: ReminderLogRow[];
    files?: ReminderFileAttachment[];
    note_entries?: ReminderNoteEntry[];
}

export interface OrgMemberOption {
    id: number;
    name: string;
    email: string;
}

export const DOCUMENT_CATEGORIES: [string, string][] = [
    ['document_expiry', 'Document Expiry'],
    ['license_renewal', 'Trade License Renewal'],
    ['contract_renewal', 'Contract Renewal'],
    ['insurance_renewal', 'Insurance Policy'],
    ['visa_id_expiry', 'Visa / Passport / ID'],
    ['compliance_certificate', 'Compliance Certificate'],
];

export const SAAS_CATEGORIES: [string, string][] = [
    ['subscription_renewal', 'SaaS Subscription'],
    ['saas_software', 'Business Software'],
    ['cloud_infrastructure', 'Cloud & Hosting'],
    ['domain_ssl', 'Domain & SSL'],
];

export const ALL_CATEGORIES: [string, string][] = [...DOCUMENT_CATEGORIES, ...SAAS_CATEGORIES];

export const CATEGORY_LABELS: Record<string, string> = Object.fromEntries(ALL_CATEGORIES);

export const CURRENCIES = ['USD', 'AED', 'EUR', 'GBP', 'CAD', 'AUD'];

export const ALERT_DAY_OPTIONS = [
    { value: 60, label: '60d' },
    { value: 30, label: '30d' },
    { value: 14, label: '14d' },
    { value: 7, label: '7d' },
    { value: 1, label: '1d' },
    { value: 0, label: 'Day of' },
];

export const BILLING_CYCLE_LABELS: Record<string, string> = {
    monthly: 'mo',
    quarterly: 'qtr',
    annual: 'yr',
    one_time: 'one-time',
};

export const WORKFLOW_STATUS_OPTIONS: {
    value: WorkflowStatus;
    label: string;
    description: string;
}[] = [
    { value: 'active', label: 'Active', description: 'Scheduled and monitored for upcoming renewal' },
    { value: 'in_progress', label: 'In Progress', description: 'Renewal paperwork, review, or vendor negotiation underway' },
    { value: 'pending_approval', label: 'Pending Approval', description: 'Awaiting management sign-off or payment processing' },
    { value: 'on_hold', label: 'On Hold', description: 'Paused pending external authority or supporting documents' },
    { value: 'renewed', label: 'Renewed', description: 'Completed for this term without rolling over' },
    { value: 'dismissed', label: 'Cancelled / Dismissed', description: 'Subscription cancelled or document no longer required' },
];

export const STATUS_LABELS: Record<string, string> = {
    active: 'Active',
    in_progress: 'In Progress',
    pending_approval: 'Pending Approval',
    on_hold: 'On Hold',
    renewed: 'Renewed',
    dismissed: 'Dismissed',
    expired: 'Expired',
    expiring_soon: 'Expiring Soon',
};

export const PRIORITY_OPTIONS: {
    value: ReminderPriority;
    label: string;
}[] = [
    { value: 'low', label: 'Low' },
    { value: 'medium', label: 'Medium' },
    { value: 'high', label: 'High' },
    { value: 'critical', label: 'Critical' },
];

export const DOCUMENT_ROLE_OPTIONS: {
    value: ReminderFileAttachment['role'];
    label: string;
}[] = [
    { value: 'primary_document', label: 'Primary Renewal Document' },
    { value: 'renewal_quote', label: 'Renewal Quote / Invoice' },
    { value: 'payment_receipt', label: 'Payment Receipt / Voucher' },
    { value: 'renewed_certificate', label: 'Renewed License / Certificate' },
    { value: 'supporting_file', label: 'Supporting Attachment' },
];

export const DOCUMENT_ROLE_LABELS: Record<string, string> = Object.fromEntries(
    DOCUMENT_ROLE_OPTIONS.map((o) => [o.value, o.label])
);

export function statusBadgeVariant(
    s: ComputedReminderStatus
): 'red' | 'amber' | 'green' | 'purple' | 'blue' | 'default' {
    if (s === 'expired') return 'red';
    if (s === 'expiring_soon' || s === 'pending_approval' || s === 'on_hold') return 'amber';
    if (s === 'renewed') return 'green';
    if (s === 'in_progress') return 'purple';
    if (s === 'dismissed') return 'default';
    return 'blue';
}

export function priorityBadgeVariant(
    p: ReminderPriority
): 'red' | 'amber' | 'blue' | 'default' {
    if (p === 'critical') return 'red';
    if (p === 'high') return 'amber';
    if (p === 'medium') return 'blue';
    return 'default';
}

/** What the start date means for this kind of renewal. */
export function startedOnLabel(type: 'document' | 'saas_subscription'): string {
    return type === 'saas_subscription' ? 'Subscribed / started using on' : 'Issued / registered on';
}

/** How long something has been in use, e.g. "2 years 3 months" or "5 days". */
export function timeInUse(startedOn: string, until: Date = new Date()): string {
    const start = new Date(`${startedOn.slice(0, 10)}T00:00:00`);
    if (Number.isNaN(start.getTime()) || start > until) {
        return '';
    }
    let months = (until.getFullYear() - start.getFullYear()) * 12 + (until.getMonth() - start.getMonth());
    if (until.getDate() < start.getDate()) {
        months -= 1;
    }
    if (months <= 0) {
        const days = Math.floor((until.getTime() - start.getTime()) / 86_400_000);
        return `${days} ${days === 1 ? 'day' : 'days'}`;
    }
    const years = Math.floor(months / 12);
    const rest = months % 12;
    const parts = [];
    if (years) parts.push(`${years} ${years === 1 ? 'year' : 'years'}`);
    if (rest) parts.push(`${rest} ${rest === 1 ? 'month' : 'months'}`);
    return parts.join(' ');
}
