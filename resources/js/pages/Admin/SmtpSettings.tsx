import { Head, router, useForm } from '@inertiajs/react';
import { Mail, Save, Send } from 'lucide-react';
import React, { useState } from 'react';
import { Badge, Button, Card, CardContent, Input, Label, Select } from '@/components/ui/primitives';
import { AdminLayout } from '@/layouts/AdminLayout';

interface SmtpProps {
    smtp: {
        mailer: string;
        host: string;
        port: string;
        username: string;
        has_password: boolean;
        encryption: string;
        from_address: string;
        from_name: string;
    };
}

export default function SmtpSettings({ smtp }: SmtpProps) {
    const form = useForm({
        mailer: smtp.mailer || 'smtp',
        host: smtp.host || '',
        port: smtp.port || '587',
        username: smtp.username || '',
        password: '',
        encryption: smtp.encryption || 'tls',
        from_address: smtp.from_address || '',
        from_name: smtp.from_name || 'BoxDocuments',
    });

    const [testEmail, setTestEmail] = useState('');
    const [testing, setTesting] = useState(false);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        form.put('/admin/settings/smtp');
    };

    const handleTest = (e: React.FormEvent) => {
        e.preventDefault();
        if (!testEmail) return;
        setTesting(true);
        router.post(
            '/admin/settings/smtp/test',
            { test_email: testEmail },
            { onFinish: () => setTesting(false) }
        );
    };

    return (
        <AdminLayout>
            <Head title="SMTP & Email Settings — Control Panel" />
            <div className="space-y-6">
                <div>
                    <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                        SMTP &amp; Outbound Email
                    </h1>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                        Configure platform-wide mail transport for OTP codes, document requests, reminders, and notifications.
                    </p>
                </div>

                <form onSubmit={handleSubmit}>
                    <Card>
                        <CardContent className="space-y-4 p-6">
                            <div className="grid gap-4 sm:grid-cols-2">
                                <div>
                                    <Label>Mail Driver</Label>
                                    <Select
                                        value={form.data.mailer}
                                        onChange={(e) => form.setData('mailer', e.target.value)}
                                    >
                                        <option value="smtp">SMTP Server</option>
                                        <option value="sendmail">Sendmail</option>
                                        <option value="log">Log (Local Development)</option>
                                    </Select>
                                </div>
                                <div>
                                    <Label>Encryption</Label>
                                    <Select
                                        value={form.data.encryption}
                                        onChange={(e) => form.setData('encryption', e.target.value)}
                                    >
                                        <option value="tls">TLS (STARTTLS)</option>
                                        <option value="ssl">SSL</option>
                                        <option value="none">None</option>
                                    </Select>
                                </div>
                            </div>

                            <div className="grid gap-4 sm:grid-cols-3">
                                <div className="sm:col-span-2">
                                    <Label>SMTP Host</Label>
                                    <Input
                                        value={form.data.host}
                                        onChange={(e) => form.setData('host', e.target.value)}
                                        placeholder="smtp.mailgun.org"
                                    />
                                </div>
                                <div>
                                    <Label>Port</Label>
                                    <Input
                                        type="number"
                                        value={form.data.port}
                                        onChange={(e) => form.setData('port', e.target.value)}
                                    />
                                </div>
                            </div>

                            <div className="grid gap-4 sm:grid-cols-2">
                                <div>
                                    <Label>SMTP Username</Label>
                                    <Input
                                        value={form.data.username}
                                        onChange={(e) => form.setData('username', e.target.value)}
                                    />
                                </div>
                                <div>
                                    <div className="flex items-center justify-between">
                                        <Label>SMTP Password</Label>
                                        {smtp.has_password && <Badge variant="success">Configured</Badge>}
                                    </div>
                                    <Input
                                        type="password"
                                        value={form.data.password}
                                        onChange={(e) => form.setData('password', e.target.value)}
                                        placeholder={smtp.has_password ? 'Leave blank to keep existing' : 'Enter password'}
                                    />
                                </div>
                            </div>

                            <div className="grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2 dark:border-slate-800">
                                <div>
                                    <Label>From Address</Label>
                                    <Input
                                        type="email"
                                        required
                                        value={form.data.from_address}
                                        onChange={(e) => form.setData('from_address', e.target.value)}
                                        placeholder="noreply@boxdocuments.com"
                                    />
                                </div>
                                <div>
                                    <Label>From Name</Label>
                                    <Input
                                        required
                                        value={form.data.from_name}
                                        onChange={(e) => form.setData('from_name', e.target.value)}
                                    />
                                </div>
                            </div>

                            <div className="flex justify-end pt-2">
                                <Button type="submit" variant="primary" disabled={form.processing}>
                                    <Save className="h-4 w-4" />
                                    {form.processing ? 'Saving...' : 'Save SMTP Settings'}
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                </form>

                <Card>
                    <CardContent className="p-6">
                        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                            <Mail className="h-4 w-4 text-slate-400" />
                            Send Test Email
                        </h2>
                        <form onSubmit={handleTest} className="mt-3 flex flex-wrap gap-2">
                            <Input
                                type="email"
                                required
                                value={testEmail}
                                onChange={(e) => setTestEmail(e.target.value)}
                                placeholder="recipient@example.com"
                                className="max-w-sm flex-1"
                            />
                            <Button type="submit" variant="outline" disabled={testing}>
                                <Send className="h-3.5 w-3.5" />
                                {testing ? 'Sending...' : 'Send Test'}
                            </Button>
                        </form>
                    </CardContent>
                </Card>
            </div>
        </AdminLayout>
    );
}
