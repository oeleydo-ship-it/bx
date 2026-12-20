import React from 'react';
import { Head, Link, useForm } from '@inertiajs/react';
import { AuthLayout } from '@/layouts/AuthLayout';
import { Button, Input, Label } from '@/components/ui/primitives';

export default function ForgotPassword({ status }: { status?: string }) {
    const { data, setData, post, processing, errors } = useForm({ email: '' });

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        post('/forgot-password');
    };

    return (
        <AuthLayout title="Reset your password" subtitle="We'll email you a secure password reset link.">
            <Head title="Forgot Password" />
            {status && (
                <div className="mb-4 rounded-lg bg-emerald-50 p-3 text-xs font-medium text-emerald-700">
                    {status}
                </div>
            )}
            <form onSubmit={submit} className="space-y-4">
                <div>
                    <Label htmlFor="email">Email Address</Label>
                    <Input
                        id="email"
                        type="email"
                        value={data.email}
                        onChange={(e) => setData('email', e.target.value)}
                        required
                        className="mt-1"
                    />
                    {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email}</p>}
                </div>
                <Button type="submit" disabled={processing} className="w-full">
                    Send Reset Link
                </Button>
            </form>
            <p className="mt-5 text-center text-xs text-slate-500">
                <Link href="/login" className="font-medium text-blue-600 underline">
                    Back to sign in
                </Link>
            </p>
        </AuthLayout>
    );
}
