import React from 'react';
import { AppShellLayout } from '@/layouts/AppShellLayout';

export function FormsLayout({
    children,
    collapseSidebar = false,
}: {
    children: React.ReactNode;
    collapseSidebar?: boolean;
}) {
    return (
        <AppShellLayout activeAppKey="forms" collapseSidebar={collapseSidebar}>
            {children}
        </AppShellLayout>
    );
}
