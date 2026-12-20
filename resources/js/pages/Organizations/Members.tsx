import React from 'react';
import { Head, Link, router, useForm } from '@inertiajs/react';
import { Trash2, UserPlus } from 'lucide-react';
import { AppShellLayout } from '@/layouts/AppShellLayout';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select } from '@/components/ui/primitives';
import { formatDate } from '@/lib/utils';

interface RoleRow {
    id: number;
    slug: string;
    name: string;
    description: string;
}

interface MemberRow {
    id: number;
    joined_at: string;
    user: { id: number; name: string; email: string };
    role: RoleRow;
}

interface InvitationRow {
    id: string;
    email: string;
    expires_at: string;
    role: RoleRow;
    inviter: { name: string };
}

export default function Members({
    members,
    invitations,
    roles,
}: {
    members: MemberRow[];
    invitations: InvitationRow[];
    roles: RoleRow[];
}) {
    const inviteForm = useForm({
        email: '',
        role_id: roles.find((r) => r.slug === 'member')?.id ?? roles[0]?.id ?? 1,
    });

    const sendInvite = (e: React.FormEvent) => {
        e.preventDefault();
        inviteForm.post('/settings/organization/invitations', {
            onSuccess: () => inviteForm.reset('email'),
        });
    };

    const changeRole = (memberId: number, roleId: number) => {
        router.put(`/settings/organization/members/${memberId}`, { role_id: roleId });
    };

    const removeMember = (memberId: number) => {
        if (!confirm('Remove this team member from the workspace?')) return;
        router.delete(`/settings/organization/members/${memberId}`);
    };

    return (
        <AppShellLayout>
            <Head title="Team Members" />

            <div className="page-body space-y-4">
                <div>
                    <h1 className="text-xl font-bold text-slate-900 dark:text-white">Team Members & Roles</h1>
                    <p className="text-xs text-slate-500">
                        Invite colleagues and manage workspace permissions.{' '}
                        <Link href="/settings/organization/roles" className="text-blue-600 underline dark:text-blue-300">
                            See what each role can do
                        </Link>
                    </p>
                </div>

                <Card>
                    <CardHeader>
                        <CardTitle>Invite Team Member</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <form onSubmit={sendInvite} className="flex flex-col gap-3 sm:flex-row sm:items-end">
                            <div className="flex-1">
                                <Label htmlFor="invite-email">Email Address</Label>
                                <Input
                                    id="invite-email"
                                    type="email"
                                    value={inviteForm.data.email}
                                    onChange={(e) => inviteForm.setData('email', e.target.value)}
                                    placeholder="colleague@company.com"
                                    required
                                    className="mt-1"
                                />
                            </div>
                            <div className="w-full sm:w-48">
                                <Label htmlFor="invite-role">Role</Label>
                                <Select
                                    id="invite-role"
                                    value={inviteForm.data.role_id}
                                    onChange={(e) => inviteForm.setData('role_id', Number(e.target.value))}
                                    className="mt-1"
                                >
                                    {roles.map((r) => (
                                        <option key={r.id} value={r.id}>
                                            {r.name}
                                        </option>
                                    ))}
                                </Select>
                            </div>
                            <Button type="submit" disabled={inviteForm.processing}>
                                <UserPlus className="h-4 w-4" />
                                Send Invite
                            </Button>
                        </form>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Active Members ({members.length})</CardTitle>
                    </CardHeader>
                    <CardContent className="p-0">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                                <thead className="border-y border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                                    <tr>
                                        <th className="px-5 py-3 font-medium">Member</th>
                                        <th className="px-5 py-3 font-medium">Role</th>
                                        <th className="px-5 py-3 font-medium">Joined</th>
                                        <th className="px-5 py-3 text-right font-medium">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                    {members.map((m) => (
                                        <tr key={m.id}>
                                            <td className="px-5 py-3">
                                                <div className="font-medium text-slate-900 dark:text-white">
                                                    {m.user.name}
                                                </div>
                                                <div className="text-slate-500">{m.user.email}</div>
                                            </td>
                                            <td className="px-5 py-3">
                                                <Select
                                                    value={m.role.id}
                                                    onChange={(e) => changeRole(m.id, Number(e.target.value))}
                                                    className="w-48"
                                                >
                                                    {roles.map((r) => (
                                                        <option key={r.id} value={r.id}>
                                                            {r.name}
                                                        </option>
                                                    ))}
                                                </Select>
                                            </td>
                                            <td className="px-5 py-3 text-slate-500">{formatDate(m.joined_at)}</td>
                                            <td className="px-5 py-3 text-right">
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    onClick={() => removeMember(m.id)}
                                                    title="Remove member"
                                                >
                                                    <Trash2 className="h-4 w-4 text-slate-400 hover:text-red-600" />
                                                </Button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </CardContent>
                </Card>

                {invitations.length > 0 && (
                    <Card>
                        <CardHeader>
                            <CardTitle>Pending Invitations ({invitations.length})</CardTitle>
                        </CardHeader>
                        <CardContent className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
                            {invitations.map((inv) => (
                                <div key={inv.id} className="flex items-center justify-between px-5 py-3 text-xs">
                                    <div>
                                        <span className="font-medium text-slate-900 dark:text-white">{inv.email}</span>
                                        <span className="ml-2 text-slate-500">
                                            Invited by {inv.inviter.name} · Expires {formatDate(inv.expires_at)}
                                        </span>
                                    </div>
                                    <Badge variant="blue">{inv.role.name}</Badge>
                                </div>
                            ))}
                        </CardContent>
                    </Card>
                )}
            </div>
        </AppShellLayout>
    );
}
