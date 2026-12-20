<?php

namespace App\Core\Http\Controllers;

use App\Core\Models\Organization;
use App\Core\Models\Plan;
use App\Core\Models\Subscription;
use App\Core\Services\AuditLogger;
use App\Core\Services\EntitlementService;
use App\Core\Services\PlatformSettingsService;
use App\Http\Controllers\Controller;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;
use Stripe\Checkout\Session as StripeCheckoutSession;
use Stripe\Stripe;
use Symfony\Component\HttpFoundation\Response as HttpResponse;

class BillingController extends Controller
{
    public function index(Request $request, EntitlementService $entitlements, PlatformSettingsService $settings): Response
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $request->user()->hasPermissionIn($organization, 'billing.manage')) {
            abort(403);
        }

        return Inertia::render('Organizations/Billing', [
            'subscription' => $organization->activeSubscription()->with('plan')->first(),
            'plans' => Plan::with('entitlements')
                ->where('is_active', true)
                ->orderBy('sort_order')
                ->get(),
            'usage' => $entitlements->usageSummary($organization),
            'quotas' => $entitlements->quotaSummary($organization),
            'featureCatalog' => $entitlements->catalog(),
            'stripeConfigured' => $settings->stripeSecretKey() !== '',
        ]);
    }

    public function subscribe(Request $request, AuditLogger $auditLogger, PlatformSettingsService $settings): HttpResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $request->user()->hasPermissionIn($organization, 'billing.manage')) {
            abort(403);
        }

        $validated = $request->validate([
            'plan_slug' => ['required', 'exists:plans,slug'],
            'billing_cycle' => ['required', 'in:monthly,annual'],
        ]);

        $plan = Plan::where('slug', $validated['plan_slug'])->where('is_active', true)->firstOrFail();
        $priceId = $validated['billing_cycle'] === 'annual'
            ? $plan->stripe_annual_price_id
            : $plan->stripe_monthly_price_id;

        // Use Stripe Checkout when Stripe secret and price ID are configured
        $stripeSecret = $settings->stripeSecretKey();
        if ($stripeSecret !== '' && ! empty($priceId)) {
            Stripe::setApiKey($stripeSecret);
            $businessName = $settings->receiptSettings()['business_name'];

            $session = StripeCheckoutSession::create([
                'mode' => 'subscription',
                'line_items' => [[
                    'price' => $priceId,
                    'quantity' => 1,
                ]],
                'success_url' => route('organization.billing').'?checkout=success',
                'cancel_url' => route('organization.billing').'?checkout=cancelled',
                'client_reference_id' => $organization->id,
                'customer_email' => $request->user()->email,
                'custom_text' => [
                    'submit' => ['message' => "You are subscribing {$organization->name} to the {$businessName} {$plan->name} plan. Your receipt will be emailed by {$businessName}."],
                ],
                'metadata' => [
                    'organization_id' => $organization->id,
                    'plan_id' => $plan->id,
                    'billing_cycle' => $validated['billing_cycle'],
                ],
            ]);

            return Inertia::location($session->url);
        }

        // Local / direct subscription switch (for dev, tests, and non-Stripe environments)
        $organization->subscriptions()
            ->whereIn('status', ['active', 'trialing'])
            ->update(['status' => 'cancelled', 'cancelled_at' => now()]);

        $subscription = Subscription::create([
            'organization_id' => $organization->id,
            'plan_id' => $plan->id,
            'status' => 'active',
            'billing_cycle' => $validated['billing_cycle'],
            'current_period_start' => now(),
            'current_period_end' => $validated['billing_cycle'] === 'annual' ? now()->addYear() : now()->addMonth(),
        ]);

        $auditLogger->log('billing.plan_changed', $organization, $request->user(), $subscription, [
            'plan' => $plan->slug,
            'billing_cycle' => $validated['billing_cycle'],
        ]);

        return back()->with('success', "Workspace subscription updated to {$plan->name} ({$validated['billing_cycle']}).");
    }

    public function cancel(Request $request, AuditLogger $auditLogger): RedirectResponse
    {
        /** @var Organization $organization */
        $organization = $request->attributes->get('currentOrganization');

        if (! $request->user()->hasPermissionIn($organization, 'billing.manage')) {
            abort(403);
        }

        $active = $organization->activeSubscription()->first();
        if ($active) {
            $active->update(['status' => 'cancelled', 'cancelled_at' => now()]);
        }

        $freePlan = Plan::where('slug', 'free')->first();
        if ($freePlan) {
            Subscription::create([
                'organization_id' => $organization->id,
                'plan_id' => $freePlan->id,
                'status' => 'active',
                'billing_cycle' => 'monthly',
                'current_period_start' => now(),
                'current_period_end' => now()->addMonth(),
            ]);
        }

        $auditLogger->log('billing.subscription_cancelled', $organization, $request->user(), $active);

        return back()->with('success', 'Subscription cancelled. Workspace reverted to Free plan.');
    }
}
