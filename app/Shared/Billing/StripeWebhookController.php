<?php

namespace App\Shared\Billing;

use App\Core\Models\Organization;
use App\Core\Models\Plan;
use App\Core\Models\Subscription;
use App\Core\Services\AuditLogger;
use App\Core\Services\PlatformSettingsService;
use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Stripe\Webhook;

class StripeWebhookController extends Controller
{
    public function __construct(private readonly PlatformSettingsService $settings) {}

    public function handle(Request $request, AuditLogger $auditLogger): JsonResponse
    {
        $payload = $request->getContent();
        $sigHeader = (string) $request->header('Stripe-Signature');
        $webhookSecret = $this->settings->stripeWebhookSecret();

        // Without a signing secret anyone could post a fake "paid" event, so unsigned events are never trusted.
        if ($webhookSecret === '') {
            return response()->json(['error' => 'Stripe webhook signing secret is not configured.'], 503);
        }

        try {
            $eventArray = Webhook::constructEvent($payload, $sigHeader, $webhookSecret)->toArray();
        } catch (\Throwable) {
            return response()->json(['error' => 'Invalid webhook signature.'], 400);
        }

        $eventId = $eventArray['id'] ?? null;
        if (! $eventId) {
            return response()->json(['error' => 'Missing event ID.'], 400);
        }

        // Idempotency guard
        $cacheKey = "stripe_webhook_{$eventId}";
        if (! Cache::add($cacheKey, true, now()->addDays(7))) {
            return response()->json(['status' => 'already_processed']);
        }

        $type = $eventArray['type'] ?? '';
        $object = $eventArray['data']['object'] ?? [];

        match ($type) {
            'checkout.session.completed' => $this->handleCheckoutCompleted($object, $auditLogger),
            'customer.subscription.updated' => $this->handleSubscriptionUpdated($object, $auditLogger),
            'customer.subscription.deleted' => $this->handleSubscriptionDeleted($object, $auditLogger),
            'invoice.payment_failed' => $this->handlePaymentFailed($object, $auditLogger),
            'invoice.paid' => $this->sendReceipt($object, $auditLogger),
            default => null,
        };

        return response()->json(['status' => 'ok']);
    }

    private function handleCheckoutCompleted(array $session, AuditLogger $auditLogger): void
    {
        $orgId = $session['metadata']['organization_id'] ?? $session['client_reference_id'] ?? null;
        $planId = $session['metadata']['plan_id'] ?? null;
        if (! $orgId || ! $planId) {
            return;
        }

        $org = Organization::find($orgId);
        $plan = Plan::find($planId);
        if (! $org || ! $plan) {
            return;
        }

        $org->subscriptions()->whereIn('status', ['active', 'trialing'])->update(['status' => 'cancelled']);

        $sub = Subscription::updateOrCreate(
            ['stripe_subscription_id' => $session['subscription'] ?? null],
            [
                'organization_id' => $org->id,
                'plan_id' => $plan->id,
                'stripe_customer_id' => $session['customer'] ?? null,
                'status' => 'active',
                'billing_cycle' => $session['metadata']['billing_cycle'] ?? 'monthly',
                'current_period_start' => now(),
                'current_period_end' => now()->addMonth(),
            ]
        );

        $auditLogger->log('billing.stripe_checkout_completed', $org, null, $sub);
    }

    private function handleSubscriptionUpdated(array $stripeSub, AuditLogger $auditLogger): void
    {
        $sub = Subscription::where('stripe_subscription_id', $stripeSub['id'] ?? '')->first();
        if (! $sub) {
            return;
        }

        $sub->update([
            'status' => $stripeSub['status'] ?? $sub->status,
            'current_period_end' => isset($stripeSub['current_period_end'])
                ? now()->setTimestamp((int) $stripeSub['current_period_end'])
                : $sub->current_period_end,
        ]);

        $auditLogger->log('billing.stripe_subscription_updated', $sub->organization, null, $sub);
    }

    private function handleSubscriptionDeleted(array $stripeSub, AuditLogger $auditLogger): void
    {
        $sub = Subscription::where('stripe_subscription_id', $stripeSub['id'] ?? '')->first();
        if (! $sub) {
            return;
        }

        $sub->update(['status' => 'cancelled', 'cancelled_at' => now()]);
        $auditLogger->log('billing.stripe_subscription_deleted', $sub->organization, null, $sub);
    }

    /**
     * Email the customer a receipt branded with the app's name rather than the Stripe account's company name.
     *
     * @param  array<string, mixed>  $invoice
     */
    private function sendReceipt(array $invoice, AuditLogger $auditLogger): void
    {
        $receipts = $this->settings->receiptSettings();
        if (! $receipts['enabled'] || (int) ($invoice['amount_paid'] ?? 0) <= 0) {
            return;
        }

        $subscriptionId = $invoice['subscription']
            ?? $invoice['parent']['subscription_details']['subscription']
            ?? null;
        $subscription = is_string($subscriptionId)
            ? Subscription::with(['organization', 'plan'])->where('stripe_subscription_id', $subscriptionId)->first()
            : null;
        $organization = $subscription?->organization;

        $recipient = $invoice['customer_email'] ?? null;
        if (! $recipient && $organization) {
            $recipient = $organization->members()->whereHas('role', fn ($q) => $q->where('slug', 'owner'))->first()?->user?->email;
        }
        if (! $recipient) {
            return;
        }

        $receipt = SubscriptionReceipt::fromStripeInvoice($invoice, $receipts, $subscription?->plan?->name, $organization?->name);

        try {
            $this->settings->applyMailSettings();
            Mail::to($recipient)->send(new SubscriptionReceiptMail($receipt));
        } catch (\Throwable $exception) {
            Log::warning('Payment receipt email failed', ['invoice' => $invoice['id'] ?? null, 'error' => $exception->getMessage()]);

            return;
        }

        if ($organization) {
            $auditLogger->log('billing.receipt_sent', $organization, null, $subscription, [
                'invoice' => $receipt->invoiceNumber,
                'amount' => $receipt->amountLabel,
            ]);
        }
    }

    private function handlePaymentFailed(array $invoice, AuditLogger $auditLogger): void
    {
        $sub = Subscription::where('stripe_subscription_id', $invoice['subscription'] ?? '')->first();
        if (! $sub) {
            return;
        }

        $sub->update(['status' => 'past_due']);
        $auditLogger->log('billing.payment_failed', $sub->organization, null, $sub);
    }
}
