import { usePage } from '@inertiajs/react';
import type { PageProps } from '@/types';

/**
 * Returns a checker for the current user's permissions in this workspace.
 * Mirrors the server: super admins and workspace owners may do everything.
 */
export function useCan(): (permission: string) => boolean {
    const { auth } = usePage<PageProps>().props;
    const fullAccess = Boolean(auth.user?.is_super_admin) || auth.role?.slug === 'owner';
    const granted = new Set(auth.permissions ?? []);

    return (permission: string) => fullAccess || granted.has(permission);
}
