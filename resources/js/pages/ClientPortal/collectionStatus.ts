type BadgeTone = 'green' | 'amber' | 'red' | 'blue' | 'default';

const REQUEST_STATUS_LABELS: Record<string, string> = {
    draft: 'Draft',
    sent: 'Sent',
    in_progress: 'In progress',
    submitted: 'Needs review',
    under_review: 'Needs review',
    partially_approved: 'Partly approved',
    completed: 'Completed',
    overdue: 'Overdue',
    cancelled: 'Cancelled',
};

const SUBMISSION_STATUS_LABELS: Record<string, string> = {
    pending: 'Not uploaded',
    not_uploaded: 'Not uploaded',
    uploaded: 'Needs review',
    under_review: 'Needs review',
    approved: 'Approved',
    rejected: 'Rejected',
    resubmission_required: 'Resubmission requested',
};

/** Plain-language label for a document request status. */
export function requestStatusLabel(status: string): string {
    return REQUEST_STATUS_LABELS[status] ?? status.replace(/_/g, ' ');
}

export function requestStatusVariant(status: string): BadgeTone {
    if (status === 'completed') {
        return 'green';
    }
    if (status === 'overdue' || status === 'cancelled') {
        return 'red';
    }
    if (status === 'submitted' || status === 'under_review' || status === 'partially_approved') {
        return 'amber';
    }
    return 'default';
}

/** Plain-language label for a requested document or uploaded file status. */
export function submissionStatusLabel(status: string): string {
    return SUBMISSION_STATUS_LABELS[status] ?? status.replace(/_/g, ' ');
}

export function submissionStatusVariant(status: string): BadgeTone {
    if (status === 'approved') {
        return 'green';
    }
    if (status === 'rejected') {
        return 'red';
    }
    if (status === 'resubmission_required' || status === 'uploaded' || status === 'under_review') {
        return 'amber';
    }
    return 'default';
}
