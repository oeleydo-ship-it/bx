<?php

namespace App\Modules\Documents\Models;

use App\Core\Models\Organization;
use App\Models\User;
use App\Modules\ClientPortal\Models\Client;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ExpiryReminder extends Model
{
    use HasUuids;

    public const TYPE_DOCUMENT = 'document';

    public const TYPE_SAAS = 'saas_subscription';

    public const VALID_STATUSES = [
        'active',
        'in_progress',
        'pending_approval',
        'on_hold',
        'renewed',
        'dismissed',
    ];

    public const OPEN_STATUSES = [
        'active',
        'in_progress',
        'pending_approval',
        'on_hold',
    ];

    public const VALID_PRIORITIES = [
        'low',
        'medium',
        'high',
        'critical',
    ];

    protected $fillable = [
        'organization_id',
        'document_id',
        'client_id',
        'created_by',
        'assigned_to',
        'title',
        'category',
        'reminder_type',
        'vendor_name',
        'vendor_url',
        'expires_on',
        'started_on',
        'notify_days_before',
        'recipient_email',
        'status',
        'priority',
        'amount_cents',
        'currency',
        'billing_cycle',
        'auto_renew',
        'seats_count',
        'cost_per_seat_cents',
        'department',
        'reference_number',
        'notice_period_days',
        'notes',
        'checklist',
        'last_notified_at',
        'renewed_at',
    ];

    protected function casts(): array
    {
        return [
            'expires_on' => 'date',
            'started_on' => 'date',
            'notify_days_before' => 'array',
            'amount_cents' => 'integer',
            'auto_renew' => 'boolean',
            'seats_count' => 'integer',
            'cost_per_seat_cents' => 'integer',
            'notice_period_days' => 'integer',
            'checklist' => 'array',
            'last_notified_at' => 'datetime',
            'renewed_at' => 'datetime',
        ];
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function document(): BelongsTo
    {
        return $this->belongsTo(Document::class);
    }

    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function assignee(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_to');
    }

    public function logs(): HasMany
    {
        return $this->hasMany(ExpiryReminderLog::class);
    }

    public function noteEntries(): HasMany
    {
        return $this->hasMany(ExpiryReminderNote::class, 'expiry_reminder_id');
    }

    public function attachments(): HasMany
    {
        return $this->hasMany(ExpiryReminderAttachment::class, 'expiry_reminder_id');
    }

    public function isOpen(): bool
    {
        return in_array($this->status, self::OPEN_STATUSES, true);
    }

    public function urgencyState(): string
    {
        if (! $this->isOpen()) {
            return 'closed';
        }

        $days = $this->daysRemaining();

        if ($days < 0) {
            return 'expired';
        }

        if ($days <= 30) {
            return 'expiring_soon';
        }

        return 'on_track';
    }

    public function daysRemaining(): int
    {
        return (int) now()->startOfDay()->diffInDays($this->expires_on->startOfDay(), false);
    }

    public function computedStatus(): string
    {
        if ($this->status !== 'active') {
            return $this->status;
        }

        $days = $this->daysRemaining();

        if ($days < 0) {
            return 'expired';
        }

        if ($days <= 30) {
            return 'expiring_soon';
        }

        return 'active';
    }

    public function isSaasSubscription(): bool
    {
        return $this->reminder_type === self::TYPE_SAAS || $this->category === 'subscription_renewal';
    }

    /**
     * Normalized monthly recurring cost in cents (one_time returns 0).
     */
    public function monthlyCostCents(): int
    {
        if ($this->amount_cents === null || $this->amount_cents <= 0) {
            return 0;
        }

        return match ($this->billing_cycle) {
            'monthly' => $this->amount_cents,
            'quarterly' => (int) round($this->amount_cents / 3),
            'annual' => (int) round($this->amount_cents / 12),
            default => 0,
        };
    }

    /**
     * Normalized annualized cost in cents (one_time counts its full single cost).
     */
    public function annualCostCents(): int
    {
        if ($this->amount_cents === null || $this->amount_cents <= 0) {
            return 0;
        }

        return match ($this->billing_cycle) {
            'monthly' => $this->amount_cents * 12,
            'quarterly' => $this->amount_cents * 4,
            'annual', 'one_time' => $this->amount_cents,
            default => $this->amount_cents,
        };
    }

    public function suggestedNextExpiryDate(): ?string
    {
        $base = $this->expires_on && $this->expires_on->isFuture()
            ? $this->expires_on->copy()
            : now()->startOfDay();

        return match ($this->billing_cycle) {
            'monthly' => $base->addMonth()->toDateString(),
            'quarterly' => $base->addMonths(3)->toDateString(),
            'annual' => $base->addYear()->toDateString(),
            default => null,
        };
    }
}
