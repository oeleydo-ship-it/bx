export interface User {
    id: number;
    name: string;
    email: string;
    email_verified_at: string | null;
    avatar_path: string | null;
    is_super_admin: boolean;
    appearance: 'light' | 'dark' | 'system';
    two_factor_enabled: boolean;
}

export interface OrganizationSummary {
    id: string;
    name: string;
    slug: string;
    logo_path: string | null;
    industry?: string | null;
    storage_used_bytes?: number;
    settings?: Record<string, unknown>;
}

export interface ApplicationItem {
    id: number;
    key: string;
    name: string;
    description: string;
    icon: string;
    color: string;
    route: string;
    status: 'active' | 'coming_soon' | 'disabled' | 'maintenance';
    access_status: string;
    has_access: boolean;
    requires_upgrade: boolean;
    sort_order: number;
    metadata: {
        action_label?: string;
        category?: string;
        capabilities?: string[];
    };
    usage_summary: string | null;
}

export interface UsageSummary {
    plan: {
        id: number;
        slug: string;
        name: string;
        monthly_price_cents: number;
        annual_price_cents: number;
    } | null;
    billing_cycle?: 'monthly' | 'annual' | null;
    storage_used_bytes: number;
    storage_limit_bytes: number;
    storage_percent: number;
    members_used: number;
    members_limit: number;
    active_requests_used: number;
    active_requests_limit: number;
}

export interface PageProps {
    appName: string;
    platform?: {
        name: string;
        tagline: string;
        logo_url: string | null;
        version: string;
    };
    auth: {
        user: User | null;
        role: { id: number; slug: string; name: string } | null;
        permissions: string[];
    };
    currentOrganization: OrganizationSummary | null;
    organizations: OrganizationSummary[];
    launcherApps: {
        active: ApplicationItem[];
        upcoming: ApplicationItem[];
    } | null;
    usage: UsageSummary | null;
    unreadNotificationsCount: number;
    flash: {
        success?: string | null;
        error?: string | null;
        status?: string | null;
    };
    [key: string]: unknown;
}
