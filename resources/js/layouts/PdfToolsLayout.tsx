import React from 'react';
import { AppShellLayout } from '@/layouts/AppShellLayout';

export function PdfToolsLayout({ children }: { children: React.ReactNode }) {
    return <AppShellLayout activeAppKey="pdf-tools">{children}</AppShellLayout>;
}
