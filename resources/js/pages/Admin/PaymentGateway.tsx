import { Head, useForm } from '@inertiajs/react';
import { Mail, Save, Wallet } from 'lucide-react';
import React from 'react';
import { Badge, Button, Card, CardContent, Input, Label, Select } from '@/components/ui/primitives';
import { AdminLayout } from '@/layouts/AdminLayout';

interface PaymentGatewayProps {
    gateway: {
        provider: string;
        mode: string;
        currency: string;
        public_key: string;
        has_secret_key: boolean;
        has_webhook_secret: boolean;
        enabled: boolean;
        receipts_enabled: boolean;
        receipt_name: string;
        receipt_support_email: string;
        app_name: string;
    };
}

export default function PaymentGateway({ gateway }: PaymentGatewayProps) {
    const form = useForm({
        provider: gateway.provider || 'stripe',
        mode: gateway.mode || 'sandbox',
        currency: gateway.currency || 'USD',
        public_key: gateway.public_key || '',
        secret_key: '',
        webhook_secret: '',
        enabled: gateway.enabled,
        receipts_enabled: gateway.receipts_enabled,
        receipt_name: gateway.receipt_name || '',
        receipt_support_email: gateway.receipt_support_email || '',
    });

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        form.put('/admin/settings/payment-gateway');
    };

    return (
        <AdminLayout>
            <Head title="Payment Gateway — Control Panel" />
            <div className="space-y-6">
                <div className="flex items-center justify-between">
                    <div>
                        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                            Payment Gateway Configuration
                        </h1>
                        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                            Manage subscription billing provider keys, environment mode, and default currency.
                        </p>
                    </div>
                    <Badge variant={form.data.enabled ? 'success' : 'default'}>
                        {form.data.enabled ? 'Enabled' : 'Disabled'}
                    </Badge>
                </div>

                <form onSubmit={handleSubmit}>
                    <Card>
                        <CardContent className="space-y-4 p-6">
                            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                                <div className="flex items-center gap-2.5">
                                    <Wallet className="h-4 w-4 text-slate-500" />
                                    <div>
                                        <div className="text-sm font-medium text-slate-900 dark:text-white">
                                            Enable Online Billing Gateway
                                        </div>
                                        <div className="text-xs text-slate-500">
                                            Process organization plan upgrades through the configured gateway.
                                        </div>
                                    </div>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={form.data.enabled}
                                    onChange={(e) => form.setData('enabled', e.target.checked)}
                                    className="h-4 w-4 accent-slate-900"
                                />
                            </label>

                            <div className="grid gap-4 sm:grid-cols-3">
                                <div>
                                    <Label>Gateway Provider</Label>
                                    <Select
                                        value={form.data.provider}
                                        onChange={(e) => form.setData('provider', e.target.value)}
                                    >
                                        <option value="stripe">Stripe</option>
                                        <option value="paddle">Paddle</option>
                                        <option value="manual">Manual / Invoice</option>
                                        <option value="none">None</option>
                                    </Select>
                                </div>
                                <div>
                                    <Label>Environment Mode</Label>
                                    <Select
                                        value={form.data.mode}
                                        onChange={(e) => form.setData('mode', e.target.value)}
                                    >
                                        <option value="sandbox">Sandbox / Test</option>
                                        <option value="live">Live / Production</option>
                                    </Select>
                                </div>
                                <div>
                                    <Label>Default Currency</Label>
                                    <Input
                                        maxLength={3}
                                        value={form.data.currency}
                                        onChange={(e) =>
                                            form.setData('currency', e.target.value.toUpperCase())
                                        }
                                    />
                                </div>
                            </div>

                            <div>
                                <Label>Publishable / Public Key</Label>
                                <Input
                                    value={form.data.public_key}
                                    onChange={(e) => form.setData('public_key', e.target.value)}
                                    placeholder="pk_test_..."
                                />
                            </div>

                            <div className="grid gap-4 sm:grid-cols-2">
                                <div>
                                    <div className="flex items-center justify-between">
                                        <Label>Secret Key</Label>
                                        {gateway.has_secret_key && <Badge variant="success">Encrypted</Badge>}
                                    </div>
                                    <Input
                                        type="password"
                                        value={form.data.secret_key}
                                        onChange={(e) => form.setData('secret_key', e.target.value)}
                                        placeholder={
                                            gateway.has_secret_key
                                                ? 'Leave blank to keep existing'
                                                : 'sk_test_...'
                                        }
                                    />
                                </div>
                                <div>
                                    <div className="flex items-center justify-between">
                                        <Label>Webhook Signing Secret</Label>
                                        {gateway.has_webhook_secret && <Badge variant="success">Encrypted</Badge>}
                                    </div>
                                    <Input
                                        type="password"
                                        value={form.data.webhook_secret}
                                        onChange={(e) => form.setData('webhook_secret', e.target.value)}
                                        placeholder={
                                            gateway.has_webhook_secret
                                                ? 'Leave blank to keep existing'
                                                : 'whsec_...'
                                        }
                                    />
                                </div>
                            </div>

                            <div className="space-y-4 border-t border-slate-200 pt-5 dark:border-slate-800">
                                <div>
                                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                                        Payment receipts
                                    </h2>
                                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                        Each time a subscription payment succeeds, customers get a receipt email under
                                        your app&apos;s name instead of the company name on your Stripe account.
                                    </p>
                                </div>

                                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                                    <div className="flex items-center gap-2.5">
                                        <Mail className="h-4 w-4 text-slate-500" />
                                        <div>
                                            <div className="text-sm font-medium text-slate-900 dark:text-white">
                                                Email branded receipts
                                            </div>
                                            <div className="text-xs text-slate-500">
                                                Sent through the SMTP / Email settings when Stripe reports an invoice as
                                                paid.
                                            </div>
                                        </div>
                                    </div>
                                    <input
                                        type="checkbox"
                                        checked={form.data.receipts_enabled}
                                        onChange={(e) => form.setData('receipts_enabled', e.target.checked)}
                                        className="h-4 w-4 accent-slate-900"
                                    />
                                </label>

                                <div className="grid gap-4 sm:grid-cols-2">
                                    <div>
                                        <Label htmlFor="receipt-name">Name shown on receipts</Label>
                                        <Input
                                            id="receipt-name"
                                            value={form.data.receipt_name}
                                            onChange={(e) => form.setData('receipt_name', e.target.value)}
                                            placeholder={gateway.app_name}
                                            maxLength={120}
                                        />
                                        <p className="mt-1 text-xs text-slate-500">
                                            Leave blank to use the app name, {gateway.app_name}. Also used on the
                                            Stripe checkout page text.
                                        </p>
                                        {form.errors.receipt_name && (
                                            <p className="mt-1 text-xs text-red-600">{form.errors.receipt_name}</p>
                                        )}
                                    </div>
                                    <div>
                                        <Label htmlFor="receipt-support-email">Billing support email</Label>
                                        <Input
                                            id="receipt-support-email"
                                            type="email"
                                            value={form.data.receipt_support_email}
                                            onChange={(e) => form.setData('receipt_support_email', e.target.value)}
                                            placeholder="billing@yourcompany.com"
                                        />
                                        <p className="mt-1 text-xs text-slate-500">
                                            Replies go here. Blank uses the SMTP from address.
                                        </p>
                                        {form.errors.receipt_support_email && (
                                            <p className="mt-1 text-xs text-red-600">
                                                {form.errors.receipt_support_email}
                                            </p>
                                        )}
                                    </div>
                                </div>

                                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
                                    To avoid customers getting two receipts, turn off Stripe&apos;s own emails in the
                                    Stripe Dashboard under Settings, then Customer emails, then Successful payments.
                                    Stripe always prints your Stripe account&apos;s public business name at the top of
                                    its hosted checkout page and on card statements; change those in Stripe under
                                    Settings, then Public details.
                                </div>

                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Webhook endpoint for Stripe: <code>{`${window.location.origin}/webhooks/stripe`}</code>.
                                    Subscribe it to checkout.session.completed, invoice.paid, invoice.payment_failed,
                                    customer.subscription.updated and customer.subscription.deleted. A signing secret is
                                    required; unsigned events are refused.
                                </p>
                            </div>

                            <div className="flex justify-end pt-2">
                                <Button type="submit" variant="primary" disabled={form.processing}>
                                    <Save className="h-4 w-4" />
                                    {form.processing ? 'Saving...' : 'Save Payment Gateway'}
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                </form>
            </div>
        </AdminLayout>
    );
}
