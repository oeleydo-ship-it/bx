<?php

namespace App\Modules\Documents\Services;

use App\Modules\ClientPortal\Notifications\PortalEventNotification;
use App\Modules\Documents\Models\ExpiryReminder;
use App\Modules\Documents\Models\ExpiryReminderLog;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;

class ExpiryReminderService
{
    /**
     * Process due document expiry and subscription renewal reminders with idempotency controls.
     */
    public function processDueReminders(): int
    {
        $sent = 0;

        $reminders = ExpiryReminder::with(['organization', 'creator', 'document'])
            ->where('status', 'active')
            ->get();

        foreach ($reminders as $reminder) {
            $daysRemaining = $reminder->daysRemaining();
            $thresholds = $reminder->notify_days_before ?: [30, 14, 7, 1, 0];

            if (! in_array($daysRemaining, $thresholds, true)) {
                continue;
            }

            $key = sprintf('expiry:%s:days:%d:date:%s', $reminder->id, $daysRemaining, now()->toDateString());
            if (ExpiryReminderLog::where('idempotency_key', $key)->exists()) {
                continue;
            }

            $whenText = $daysRemaining === 0
                ? 'expires TODAY'
                : ($daysRemaining > 0 ? "expires in {$daysRemaining} day(s)" : 'has EXPIRED');

            $notification = $this->buildNotification($reminder, $whenText);

            Notification::route('mail', $reminder->recipient_email)->notify($notification);
            if ($reminder->creator) {
                $reminder->creator->notify($notification);
            }

            ExpiryReminderLog::create([
                'expiry_reminder_id' => $reminder->id,
                'idempotency_key' => $key,
                'days_before' => $daysRemaining,
                'recipient_email' => $reminder->recipient_email,
                'sent_at' => now(),
                'created_at' => now(),
            ]);

            $reminder->update(['last_notified_at' => now()]);
            $sent++;
        }

        return $sent;
    }

    /**
     * Trigger an immediate manual renewal reminder notification.
     */
    public function sendImmediateReminder(ExpiryReminder $reminder): void
    {
        $daysRemaining = $reminder->daysRemaining();
        $whenText = $daysRemaining === 0
            ? 'expires TODAY'
            : ($daysRemaining > 0 ? "expires in {$daysRemaining} day(s)" : 'is OVERDUE by '.abs($daysRemaining).' day(s)');

        $notification = $this->buildNotification($reminder, $whenText);

        Notification::route('mail', $reminder->recipient_email)->notify($notification);
        if ($reminder->creator) {
            $reminder->creator->notify($notification);
        }

        ExpiryReminderLog::create([
            'expiry_reminder_id' => $reminder->id,
            'idempotency_key' => sprintf('manual:%s:%s', $reminder->id, (string) Str::uuid()),
            'days_before' => $daysRemaining,
            'recipient_email' => $reminder->recipient_email,
            'sent_at' => now(),
            'created_at' => now(),
        ]);

        $reminder->update(['last_notified_at' => now()]);
    }

    private function buildNotification(ExpiryReminder $reminder, string $whenText): PortalEventNotification
    {
        $typeLabel = $reminder->isSaasSubscription() ? 'SaaS Subscription Renewal' : 'Document Expiry / Renewal';
        $costPart = '';
        if ($reminder->amount_cents !== null && $reminder->amount_cents > 0) {
            $currency = $reminder->currency ?: 'USD';
            $amount = number_format($reminder->amount_cents / 100, 2);
            $cycle = $reminder->billing_cycle ? "/{$reminder->billing_cycle}" : '';
            $costPart = " Estimated renewal cost: {$currency} {$amount}{$cycle}.";
        }
        $vendorPart = $reminder->vendor_name ? " Vendor: {$reminder->vendor_name}." : '';

        return new PortalEventNotification(
            eventType: 'documents.expiry_reminder',
            title: "{$typeLabel} Alert: {$reminder->title} {$whenText}",
            body: "{$reminder->title} ({$reminder->category}) is scheduled for {$reminder->expires_on->toFormattedDateString()}.{$vendorPart}{$costPart} Please review or mark as renewed in BoxDocuments.",
            actionUrl: url("/app/renewals/{$reminder->id}"),
            actionText: 'View Renewal Details'
        );
    }
}
