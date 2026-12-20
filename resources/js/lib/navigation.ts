import type { PageProps } from '@/types';

export interface NavItem {
    label: string;
    href: string;
    /** Match the path exactly instead of by prefix. */
    exact?: boolean;
    /** Only show when the workspace can open this application. */
    appKey?: string;
}

export interface NavSection {
    title?: string;
    items: NavItem[];
}

export interface NavModule {
    key: string;
    label: string;
    title: string;
    href: string;
    /** Extra path prefixes that belong to this module (for modules that share a URL space). */
    matchPaths?: string[];
    sections: NavSection[];
}

const HOME: NavModule = {
    key: 'home',
    label: 'Home',
    title: 'Home',
    href: '/dashboard',
    sections: [
        {
            items: [
                { label: 'Overview', href: '/dashboard', exact: true },
                { label: 'Search', href: '/search' },
            ],
        },
        {
            title: 'Shortcuts',
            items: [
                { label: 'Recent Files', href: '/app/documents/recent', appKey: 'documents' },
                { label: 'Starred Files', href: '/app/documents/starred', appKey: 'documents' },
                { label: 'Document Requests', href: '/app/client-portal/requests', appKey: 'client-portal' },
                { label: 'Pending Reviews', href: '/app/client-portal/pending-reviews', appKey: 'client-portal' },
                { label: 'Awaiting Signature', href: '/app/digital-signatures?status=pending', appKey: 'digital-signatures' },
                { label: 'Expiring Soon', href: '/app/renewals?status=expiring_soon', appKey: 'renewal-reminders' },
            ],
        },
    ],
};

const SETTINGS: NavModule = {
    key: 'settings',
    label: 'Settings',
    title: 'Settings',
    href: '/settings/organization',
    sections: [
        {
            title: 'Organization',
            items: [
                { label: 'Organization Profile', href: '/settings/organization', exact: true },
                { label: 'Team Members', href: '/settings/organization/members' },
                { label: 'Roles and Permissions', href: '/settings/organization/roles' },
                { label: 'Plan and Billing', href: '/settings/organization/billing' },
                { label: 'Audit Logs', href: '/settings/organization/audit-logs' },
            ],
        },
        {
            title: 'Your account',
            items: [{ label: 'Profile and Security', href: '/settings/profile' }],
        },
    ],
};

const ADMIN: NavModule = {
    key: 'admin',
    label: 'Admin',
    title: 'Super Admin',
    href: '/admin',
    sections: [
        { items: [{ label: 'Overview', href: '/admin', exact: true }] },
        {
            title: 'Accounts',
            items: [
                { label: 'Organizations', href: '/admin/organizations' },
                { label: 'Users', href: '/admin/users' },
            ],
        },
        {
            title: 'Platform',
            items: [
                { label: 'Applications', href: '/admin/applications' },
                { label: 'Document Storage', href: '/admin/settings/storage' },
                { label: 'Subscription Plans', href: '/admin/plans' },
                { label: 'AI Configuration', href: '/admin/ai-settings' },
                { label: 'Audit Logs', href: '/admin/audit-logs' },
            ],
        },
    ],
};

/** Sidebar menus per application key. `label` is the short name used in the top header. */
const APPLICATIONS: Record<string, { label: string; sections: NavSection[] }> = {
    documents: {
        label: 'Documents',
        sections: [
            {
                items: [
                    { label: 'Overview', href: '/app/documents', exact: true },
                    { label: 'My Files', href: '/app/documents/files' },
                    { label: 'Recent', href: '/app/documents/recent' },
                    { label: 'Starred', href: '/app/documents/starred' },
                    { label: 'Folders', href: '/app/documents/folders' },
                ],
            },
            {
                title: 'Sharing',
                items: [
                    { label: 'Shared with Me', href: '/app/documents/shared-with-me' },
                    { label: 'Shared by Me', href: '/app/documents/shared-by-me' },
                ],
            },
            {
                title: 'Manage',
                items: [
                    { label: 'Storage', href: '/app/documents/storage' },
                    { label: 'Trash', href: '/app/documents/trash' },
                    { label: 'Settings', href: '/app/documents/settings' },
                ],
            },
        ],
    },
    'client-portal': {
        label: 'Client Portal',
        sections: [
            {
                items: [
                    { label: 'Overview', href: '/app/client-portal', exact: true },
                    { label: 'Clients', href: '/app/client-portal/clients' },
                ],
            },
            {
                title: 'Manage',
                items: [
                    { label: 'Activity', href: '/app/client-portal/activity' },
                ],
            },
        ],
    },
    forms: {
        label: 'Forms',
        sections: [
            {
                items: [
                    { label: 'Overview', href: '/app/forms', exact: true },
                    { label: 'My Forms', href: '/app/forms/list' },
                    { label: 'Templates', href: '/app/forms/templates' },
                ],
            },
            {
                title: 'Responses',
                items: [
                    { label: 'Submissions', href: '/app/forms/submissions' },
                    { label: 'Analytics', href: '/app/forms/analytics' },
                ],
            },
            {
                title: 'Manage',
                items: [
                    { label: 'Integrations', href: '/app/forms/integrations' },
                    { label: 'Notifications', href: '/app/forms/notifications' },
                    { label: 'Settings', href: '/app/forms/settings' },
                ],
            },
        ],
    },
    'pdf-tools': {
        label: 'PDF Tools',
        sections: [
            {
                items: [
                    { label: 'All PDF Tools', href: '/app/pdf-tools', exact: true },
                    { label: 'PDF Editor', href: '/app/pdf-tools/editor' },
                ],
            },
            {
                title: 'Convert',
                items: [
                    { label: 'PDF to Word', href: '/app/pdf-tools/pdf-to-word' },
                    { label: 'Office to PDF', href: '/app/pdf-tools/office-to-pdf' },
                    { label: 'Images to PDF', href: '/app/pdf-tools/images-to-pdf' },
                    { label: 'Compress PDF', href: '/app/pdf-tools/compress' },
                ],
            },
            {
                title: 'Organize pages',
                items: [
                    { label: 'Merge PDFs', href: '/app/pdf-tools/merge' },
                    { label: 'Split / Extract Pages', href: '/app/pdf-tools/split' },
                    { label: 'Rotate Pages', href: '/app/pdf-tools/rotate' },
                    { label: 'Add Page Numbers', href: '/app/pdf-tools/page-numbers' },
                    { label: 'Add Watermark', href: '/app/pdf-tools/watermark' },
                ],
            },
        ],
    },
    'ai-processing': {
        label: 'AI Processing',
        sections: [
            { items: [{ label: 'Overview', href: '/app/ai-processing', exact: true }] },
            {
                title: 'Analyze',
                items: [
                    { label: 'Summarize', href: '/app/ai-processing?type=summarize' },
                    { label: 'Invoice Extraction', href: '/app/ai-processing?type=extract_invoice' },
                    { label: 'Contract Analysis', href: '/app/ai-processing?type=analyze_contract' },
                    { label: 'Classify and Tag', href: '/app/ai-processing?type=classify' },
                    { label: 'Extract Text', href: '/app/ai-processing?type=ocr_extract' },
                ],
            },
        ],
    },
    'digital-signatures': {
        label: 'Signatures',
        sections: [
            {
                items: [
                    { label: 'All Requests', href: '/app/digital-signatures', exact: true },
                    { label: 'New Request', href: '/app/digital-signatures/create' },
                ],
            },
            {
                title: 'Status',
                items: [
                    { label: 'Awaiting Signatures', href: '/app/digital-signatures?status=pending' },
                    { label: 'Completed', href: '/app/digital-signatures?status=completed' },
                    { label: 'Declined', href: '/app/digital-signatures?status=declined' },
                ],
            },
        ],
    },
    'document-generator': {
        label: 'Generator',
        sections: [
            {
                items: [
                    { label: 'Generate Document', href: '/app/document-generator', exact: true },
                    { label: 'Generated Documents', href: '/app/document-generator?view=history' },
                    { label: 'New Template', href: '/app/document-generator?action=new-template' },
                ],
            },
        ],
    },
    'renewal-reminders': {
        label: 'Renewals',
        sections: [
            {
                items: [
                    { label: 'All Renewals', href: '/app/renewals' },
                    { label: 'Document Expiries', href: '/app/renewals?type=document' },
                    { label: 'SaaS Subscriptions', href: '/app/renewals?type=saas_subscription' },
                    { label: 'Cost Analytics', href: '/app/renewals?view=analytics' },
                ],
            },
            {
                title: 'Status',
                items: [
                    { label: 'Expired', href: '/app/renewals?status=expired' },
                    { label: 'Expiring Soon', href: '/app/renewals?status=expiring_soon' },
                    { label: 'Renewed', href: '/app/renewals?status=renewed' },
                ],
            },
            {
                title: 'Add new',
                items: [
                    { label: 'Document Expiry', href: '/app/renewals/create?type=document' },
                    { label: 'SaaS Subscription', href: '/app/renewals/create?type=saas_subscription' },
                ],
            },
        ],
    },
    'workflow-automation': {
        label: 'Workflow',
        sections: [
            {
                items: [
                    { label: 'My Reviews', href: '/app/workflow-automation', exact: true },
                    { label: 'Runs', href: '/app/workflow-automation/runs' },
                    { label: 'Workflows', href: '/app/workflow-automation/workflows' },
                ],
            },
        ],
    },
};

/**
 * Document collection runs on the Client Portal application (same routes, plan and
 * permissions) but has its own top-header entry and sidebar.
 */
export const DOCUMENT_COLLECTION_PATHS = [
    '/app/client-portal/requests',
    '/app/client-portal/submissions',
    '/app/client-portal/pending-reviews',
    '/app/client-portal/templates',
    '/app/client-portal/reminders',
    '/app/client-portal/collection-settings',
];

const DOCUMENT_COLLECTION_SECTIONS: NavSection[] = [
    {
        items: [
            { label: 'Document Requests', href: '/app/client-portal/requests' },
            { label: 'Submissions', href: '/app/client-portal/submissions' },
            { label: 'Pending Reviews', href: '/app/client-portal/pending-reviews' },
        ],
    },
    {
        title: 'Manage',
        items: [
            { label: 'Templates', href: '/app/client-portal/templates' },
            { label: 'Reminders', href: '/app/client-portal/reminders' },
            { label: 'Settings', href: '/app/client-portal/collection-settings' },
        ],
    },
];

/** Whether a URL belongs to Document Collection rather than the Client Portal. */
export function isDocumentCollectionUrl(url: string): boolean {
    const path = url.split('?')[0];
    return DOCUMENT_COLLECTION_PATHS.some((base) => isWithin(path, base));
}

const HEADER_MODULE_ORDER: Record<string, number> = {
    documents: 1,
    'client-portal': 2,
    forms: 3,
    'digital-signatures': 4,
    'renewal-reminders': 5,
    'pdf-tools': 6,
    'ai-processing': 7,
    'document-generator': 8,
    'workflow-automation': 9,
};

/** Every module the current user can see, in header order. */
export function buildModules({ launcherApps, auth, currentOrganization }: PageProps): NavModule[] {
    const rawApps = launcherApps ? [...launcherApps.active, ...launcherApps.upcoming] : [];
    const apps = [...rawApps].sort(
        (a, b) => (HEADER_MODULE_ORDER[a.key] ?? 99) - (HEADER_MODULE_ORDER[b.key] ?? 99)
    );
    const accessibleKeys = new Set(apps.filter((app) => app.has_access).map((app) => app.key));

    const modules: NavModule[] = [
        {
            ...HOME,
            sections: HOME.sections
                .map((section) => ({
                    ...section,
                    items: section.items.filter((item) => !item.appKey || accessibleKeys.has(item.appKey)),
                }))
                .filter((section) => section.items.length > 0),
        },
        ...apps.flatMap((app): NavModule[] => {
            const module: NavModule = {
                key: app.key,
                label: APPLICATIONS[app.key]?.label ?? app.name,
                title: app.name,
                href: app.route,
                sections: APPLICATIONS[app.key]?.sections ?? [
                    { items: [{ label: 'Overview', href: app.route, exact: true }] },
                ],
            };

            if (app.key !== 'client-portal') {
                return [module];
            }

            return [
                module,
                {
                    key: 'document-collection',
                    label: 'Document Collection',
                    title: 'Document Collection',
                    href: DOCUMENT_COLLECTION_PATHS[0],
                    matchPaths: DOCUMENT_COLLECTION_PATHS,
                    sections: DOCUMENT_COLLECTION_SECTIONS,
                },
            ];
        }),
    ];

    if (currentOrganization) {
        modules.push(SETTINGS);
    }

    return modules;
}

function isWithin(path: string, base: string): boolean {
    return path === base || path.startsWith(`${base}/`);
}

export function findActiveModule(modules: NavModule[], url: string): NavModule | undefined {
    const path = url.split('?')[0];

    if (isWithin(path, '/settings')) {
        return modules.find((module) => module.key === 'settings');
    }

    let best: { module: NavModule; length: number } | null = null;
    for (const module of modules) {
        for (const base of [module.href, ...(module.matchPaths ?? [])]) {
            if (isWithin(path, base) && (!best || base.length > best.length)) {
                best = { module, length: base.length };
            }
        }
    }

    return best?.module ?? modules.find((module) => module.key === 'home');
}

/**
 * The one menu entry that best describes the current URL. Entries carrying a query
 * string (filters) win over their plain parent when every parameter matches.
 */
export function findActiveHref(module: NavModule | undefined, url: string): string | null {
    const [path, query = ''] = url.split('?');
    const params = new URLSearchParams(query);
    let best: { href: string; score: number } | null = null;

    for (const item of module?.sections.flatMap((section) => section.items) ?? []) {
        const [itemPath, itemQuery = ''] = item.href.split('?');
        const itemParams = [...new URLSearchParams(itemQuery)];
        const pathMatches = item.exact || itemQuery ? path === itemPath : isWithin(path, itemPath);

        if (!pathMatches || !itemParams.every(([key, value]) => params.get(key) === value)) {
            continue;
        }

        const score = itemPath.length + itemParams.length * 1000;
        if (!best || score > best.score) {
            best = { href: item.href, score };
        }
    }

    return best?.href ?? null;
}
