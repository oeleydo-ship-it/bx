import React from 'react';
import { Head, router } from '@inertiajs/react';
import { AuthLayout } from '@/layouts/AuthLayout';
import { Button } from '@/components/ui/primitives';

export default function VerifyEmail({ status }: { status?: string }) {
    return (
        <AuthLayout
            title="Verify your email address"
            subtitle="Please click the verification link we sent to your inbox."
        >
            <Head title="Verify Email" />
            {status && (
                <div className="mb-4 rounded-lg bg-emerald-50 p-3 text-xs font-medium text-emerald-700">
                    {status}
                </div>
            )}
            <div className="flex flex-col gap-3">
                <Button onClick={() => router.post('/email/verification-notification')}>
                    Resend Verification Email
                </Button>
                <Button variant="ghost" onClick={() => router.post('/logout')}>
                    Sign Out
                </Button>
            </div>
        </AuthLayout>
    );
}
