<?php

namespace App\Shared\Billing;

use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

/**
 * Payment receipt sent from the app under its own name, so customers never see the Stripe account's company name.
 */
class SubscriptionReceiptMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(public SubscriptionReceipt $receipt) {}

    public function envelope(): Envelope
    {
        $fromAddress = (string) config('mail.from.address');

        return new Envelope(
            from: $fromAddress !== '' ? new Address($fromAddress, $this->receipt->businessName) : null,
            replyTo: $this->receipt->supportEmail !== '' ? [new Address($this->receipt->supportEmail, $this->receipt->businessName)] : [],
            subject: "Your {$this->receipt->businessName} receipt [#{$this->receipt->invoiceNumber}]",
        );
    }

    public function content(): Content
    {
        return new Content(
            view: 'mail.billing.receipt',
            text: 'mail.billing.receipt-text',
        );
    }
}
