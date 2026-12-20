import React from 'react';
import { AppShellLayout } from '@/layouts/AppShellLayout';

export function DocumentsLayout({ children }: { children: React.ReactNode }) {
    return <AppShellLayout activeAppKey="documents">{children}</AppShellLayout>;
}
