<?php

namespace App\Core\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Plan extends Model
{
    protected $fillable = [
        'slug',
        'name',
        'description',
        'monthly_price_cents',
        'annual_price_cents',
        'stripe_monthly_price_id',
        'stripe_annual_price_id',
        'storage_limit_bytes',
        'member_limit',
        'active_request_limit',
        'is_active',
        'is_featured',
        'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'monthly_price_cents' => 'integer',
            'annual_price_cents' => 'integer',
            'storage_limit_bytes' => 'integer',
            'member_limit' => 'integer',
            'active_request_limit' => 'integer',
            'is_active' => 'boolean',
            'is_featured' => 'boolean',
            'sort_order' => 'integer',
        ];
    }

    public function entitlements(): HasMany
    {
        return $this->hasMany(PlanEntitlement::class);
    }

    public function subscriptions(): HasMany
    {
        return $this->hasMany(Subscription::class);
    }

    public function hasEntitlement(string $key): bool
    {
        $entitlement = $this->entitlements->firstWhere('entitlement_key', $key);

        return $entitlement !== null && $entitlement->is_enabled;
    }

    public function entitlementLimit(string $key): ?int
    {
        $entitlement = $this->entitlements->firstWhere('entitlement_key', $key);

        return $entitlement?->limit_value;
    }
}
