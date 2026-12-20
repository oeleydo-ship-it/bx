<?php

namespace App\Shared\Billing;

use Illuminate\Support\Carbon;
use Illuminate\Support\Number;

/**
 * What a payment receipt shows, read from a paid Stripe invoice and branded with the app's own name.
 */
final readonly class SubscriptionReceipt
{
    public function __construct(
        public string $businessName,
        public string $supportEmail,
        public string $invoiceNumber,
        public string $amountLabel,
        public string $paidOn,
        public string $description,
        public ?string $periodLabel,
        public ?string $workspaceName,
        public ?string $cardLabel,
        public ?string $invoiceUrl,
        public ?string $pdfUrl,
    ) {}

    /**
     * @param  array<string, mixed>  $invoice
     * @param  array{enabled: bool, business_name: string, support_email: string}  $branding
     */
    public static function fromStripeInvoice(array $invoice, array $branding, ?string $planName, ?string $workspaceName): self
    {
        $currency = strtoupper((string) ($invoice['currency'] ?? 'usd'));
        $amount = ((int) ($invoice['amount_paid'] ?? 0)) / 100;
        $paidAt = $invoice['status_transitions']['paid_at'] ?? $invoice['created'] ?? null;
        $line = $invoice['lines']['data'][0] ?? [];
        $periodStart = $line['period']['start'] ?? $invoice['period_start'] ?? null;
        $periodEnd = $line['period']['end'] ?? $invoice['period_end'] ?? null;
        $card = $invoice['charge']['payment_method_details']['card'] ?? null;

        return new self(
            businessName: $branding['business_name'],
            supportEmail: $branding['support_email'],
            invoiceNumber: (string) ($invoice['number'] ?? $invoice['id'] ?? ''),
            amountLabel: (string) Number::currency($amount, $currency),
            paidOn: self::date($paidAt) ?? now()->toFormattedDateString(),
            description: $planName ? "{$branding['business_name']} {$planName} plan" : (string) ($line['description'] ?? "{$branding['business_name']} subscription"),
            periodLabel: $periodStart && $periodEnd ? self::date($periodStart).' – '.self::date($periodEnd) : null,
            workspaceName: $workspaceName,
            cardLabel: is_array($card) ? ucfirst((string) ($card['brand'] ?? 'Card')).' ending '.($card['last4'] ?? '••••') : null,
            invoiceUrl: $invoice['hosted_invoice_url'] ?? null,
            pdfUrl: $invoice['invoice_pdf'] ?? null,
        );
    }

    private static function date(mixed $timestamp): ?string
    {
        return is_numeric($timestamp) ? Carbon::createFromTimestamp((int) $timestamp)->toFormattedDateString() : null;
    }
}
