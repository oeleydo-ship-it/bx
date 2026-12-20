import React from 'react';
import { usePage } from '@inertiajs/react';
import { AppShellLayout } from '@/layouts/AppShellLayout';
import { isDocumentCollectionUrl } from '@/lib/navigation';

export function ClientPortalLayout({ children }: { children: React.ReactNode }) {
    const { url } = usePage();

    return (
        <AppShellLayout activeAppKey={isDocumentCollectionUrl(url) ? 'document-collection' : 'client-portal'}>
            {children}
        </AppShellLayout>
    );
}
