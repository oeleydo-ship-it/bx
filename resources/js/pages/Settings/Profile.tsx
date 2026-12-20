import React, { useState } from 'react';
import { Head, router, useForm } from '@inertiajs/react';
import { Monitor, ShieldCheck, Trash2 } from 'lucide-react';
import { AppShellLayout } from '@/layouts/AppShellLayout';
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label, Select } from '@/components/ui/primitives';

export default function Profile({
    user,
    twoFactorSetup,
    sessions,
}: {
    user: {
        id: number;
        name: string;
        email: string;
        appearance: string;
        two_factor_enabled: boolean;
        notification_preferences: Record<string, boolean>;
    };
    twoFactorSetup: { secret: string; uri: string } | null;
    sessions: { id: string; ip_address: string | null; user_agent: string | null; last_active: string; is_current: boolean }[];
}) {
    const profileForm = useForm({
        name: user.name,
        appearance: user.appearance || 'system',
        notification_preferences: user.notification_preferences || {
            email_submissions: true,
            email_shares: true,
            email_reminders: true,
        },
    });

    const passwordForm = useForm({
        current_password: '',
        password: '',
        password_confirmation: '',
    });

    const confirm2faForm = useForm({ code: '' });
    const disable2faForm = useForm({ password: '' });
    const [showDisable2fa, setShowDisable2fa] = useState(false);

    return (
        <AppShellLayout>
            <Head title="Profile & Security" />

            <div className="page-body space-y-4">
                <div>
                    <h1 className="text-xl font-bold text-slate-900 dark:text-white">Profile & Security</h1>
                    <p className="text-xs text-slate-500">
                        Manage your personal details, notification preferences, two-factor authentication, and active sessions.
                    </p>
                </div>

                {/* Personal Details & Preferences */}
                <Card>
                    <CardHeader>
                        <CardTitle>Personal Details & Notifications</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                profileForm.put('/settings/profile');
                            }}
                            className="space-y-4"
                        >
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <Label htmlFor="name">Full Name</Label>
                                    <Input
                                        id="name"
                                        value={profileForm.data.name}
                                        onChange={(e) => profileForm.setData('name', e.target.value)}
                                        required
                                        className="mt-1"
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="email">Email Address</Label>
                                    <Input id="email" value={user.email} disabled className="mt-1" />
                                </div>
                            </div>

                            <div>
                                <Label htmlFor="appearance">Theme Preference</Label>
                                <Select
                                    id="appearance"
                                    value={profileForm.data.appearance}
                                    onChange={(e) => profileForm.setData('appearance', e.target.value)}
                                    className="mt-1"
                                >
                                    <option value="system">System Default</option>
                                    <option value="light">Light</option>
                                    <option value="dark">Dark</option>
                                </Select>
                            </div>

                            <div className="space-y-2 pt-2">
                                <Label>Email Notification Preferences</Label>
                                {[
                                    ['email_submissions', 'Client document submissions & review updates'],
                                    ['email_shares', 'Documents shared with me'],
                                    ['email_reminders', 'Overdue request digests'],
                                ].map(([key, label]) => (
                                    <label
                                        key={key}
                                        className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400"
                                    >
                                        <input
                                            type="checkbox"
                                            checked={!!profileForm.data.notification_preferences[key]}
                                            onChange={(e) =>
                                                profileForm.setData('notification_preferences', {
                                                    ...profileForm.data.notification_preferences,
                                                    [key]: e.target.checked,
                                                })
                                            }
                                        />
                                        {label}
                                    </label>
                                ))}
                            </div>

                            <Button type="submit" disabled={profileForm.processing}>
                                Save Preferences
                            </Button>
                        </form>
                    </CardContent>
                </Card>

                {/* Two-Factor Authentication */}
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between">
                        <div>
                            <CardTitle className="flex items-center gap-2">
                                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                                Two-Factor Authentication (TOTP)
                            </CardTitle>
                            <CardDescription>
                                Protect your account with an authenticator app such as Google Authenticator or 1Password.
                            </CardDescription>
                        </div>
                        <Badge variant={user.two_factor_enabled ? 'green' : 'default'}>
                            {user.two_factor_enabled ? 'Enabled' : 'Disabled'}
                        </Badge>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {!user.two_factor_enabled && !twoFactorSetup && (
                            <Button
                                variant="outline"
                                onClick={() => router.post('/settings/two-factor/initiate')}
                            >
                                Set Up Two-Factor Authentication
                            </Button>
                        )}

                        {!user.two_factor_enabled && twoFactorSetup && (
                            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950">
                                <p className="font-medium text-slate-800 dark:text-slate-200">
                                    1. Add this setup key to your authenticator app:
                                </p>
                                <code className="block rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm tracking-wider text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-white">
                                    {twoFactorSetup.secret}
                                </code>
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        confirm2faForm.post('/settings/two-factor/confirm');
                                    }}
                                    className="flex flex-col gap-2 pt-2 sm:flex-row sm:items-end"
                                >
                                    <div className="flex-1">
                                        <Label htmlFor="totp-code">2. Enter 6-digit verification code</Label>
                                        <Input
                                            id="totp-code"
                                            value={confirm2faForm.data.code}
                                            onChange={(e) => confirm2faForm.setData('code', e.target.value)}
                                            placeholder="000000"
                                            maxLength={6}
                                            required
                                            className="mt-1 tracking-widest"
                                        />
                                        {confirm2faForm.errors.code && (
                                            <p className="mt-1 text-xs text-red-600">{confirm2faForm.errors.code}</p>
                                        )}
                                    </div>
                                    <Button type="submit" disabled={confirm2faForm.processing}>
                                        Confirm & Enable 2FA
                                    </Button>
                                </form>
                            </div>
                        )}

                        {user.two_factor_enabled && (
                            <div>
                                {!showDisable2fa ? (
                                    <Button variant="outline" size="sm" onClick={() => setShowDisable2fa(true)}>
                                        Disable Two-Factor Authentication
                                    </Button>
                                ) : (
                                    <form
                                        onSubmit={(e) => {
                                            e.preventDefault();
                                            disable2faForm.delete('/settings/two-factor', {
                                                onSuccess: () => setShowDisable2fa(false),
                                            });
                                        }}
                                        className="flex flex-col gap-2 sm:flex-row sm:items-end"
                                    >
                                        <div className="flex-1">
                                            <Label htmlFor="disable-2fa-pass">Confirm Password</Label>
                                            <Input
                                                id="disable-2fa-pass"
                                                type="password"
                                                value={disable2faForm.data.password}
                                                onChange={(e) => disable2faForm.setData('password', e.target.value)}
                                                required
                                                className="mt-1"
                                            />
                                        </div>
                                        <Button type="submit" variant="danger" size="sm">
                                            Disable 2FA
                                        </Button>
                                    </form>
                                )}
                            </div>
                        )}
                    </CardContent>
                </Card>

                {/* Change Password */}
                <Card>
                    <CardHeader>
                        <CardTitle>Change Password</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                passwordForm.put('/settings/password', {
                                    onSuccess: () => passwordForm.reset(),
                                });
                            }}
                            className="space-y-4"
                        >
                            <div>
                                <Label htmlFor="current_password">Current Password</Label>
                                <Input
                                    id="current_password"
                                    type="password"
                                    value={passwordForm.data.current_password}
                                    onChange={(e) => passwordForm.setData('current_password', e.target.value)}
                                    required
                                    className="mt-1"
                                />
                                {passwordForm.errors.current_password && (
                                    <p className="mt-1 text-xs text-red-600">{passwordForm.errors.current_password}</p>
                                )}
                            </div>
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <Label htmlFor="password">New Password</Label>
                                    <Input
                                        id="password"
                                        type="password"
                                        value={passwordForm.data.password}
                                        onChange={(e) => passwordForm.setData('password', e.target.value)}
                                        required
                                        className="mt-1"
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="password_confirmation">Confirm New Password</Label>
                                    <Input
                                        id="password_confirmation"
                                        type="password"
                                        value={passwordForm.data.password_confirmation}
                                        onChange={(e) => passwordForm.setData('password_confirmation', e.target.value)}
                                        required
                                        className="mt-1"
                                    />
                                </div>
                            </div>
                            <Button type="submit" disabled={passwordForm.processing}>
                                Update Password
                            </Button>
                        </form>
                    </CardContent>
                </Card>

                {/* Active Sessions */}
                <Card>
                    <CardHeader>
                        <CardTitle>Active Sessions</CardTitle>
                        <CardDescription>Devices currently signed in to your account.</CardDescription>
                    </CardHeader>
                    <CardContent className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
                        {sessions.length === 0 ? (
                            <p className="p-5 text-xs text-slate-500">No tracked database sessions.</p>
                        ) : (
                            sessions.map((s) => (
                                <div key={s.id} className="flex items-center justify-between px-5 py-3 text-xs">
                                    <div className="flex items-center gap-3 min-w-0 pr-3">
                                        <Monitor className="h-4 w-4 shrink-0 text-slate-400" />
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
                                                <span>{s.ip_address || 'Unknown IP'}</span>
                                                {s.is_current && <Badge variant="green">This Device</Badge>}
                                            </div>
                                            <div className="truncate text-2xs text-slate-500">
                                                {s.user_agent || 'Browser session'} · Last active {s.last_active}
                                            </div>
                                        </div>
                                    </div>
                                    {!s.is_current && (
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            onClick={() => router.delete(`/settings/sessions/${s.id}`)}
                                            title="Revoke session"
                                        >
                                            <Trash2 className="h-3.5 w-3.5 text-slate-400 hover:text-red-600" />
                                        </Button>
                                    )}
                                </div>
                            ))
                        )}
                    </CardContent>
                </Card>
            </div>
        </AppShellLayout>
    );
}
