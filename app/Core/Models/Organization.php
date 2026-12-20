<?php

namespace App\Core\Models;

use App\Models\User;
use App\Modules\ClientPortal\Models\Client;
use App\Modules\ClientPortal\Models\DocumentRequest;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Models\Folder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;

class Organization extends Model
{
    use HasFactory, HasUuids, SoftDeletes;

    protected $fillable = [
        'name',
        'slug',
        'logo_path',
        'industry',
        'website',
        'phone',
        'address',
        'country',
        'storage_used_bytes',
        'settings',
    ];

    protected function casts(): array
    {
        return [
            'storage_used_bytes' => 'integer',
            'settings' => 'array',
        ];
    }

    public function users(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'organization_members')
            ->withPivot(['role_id', 'joined_at'])
            ->withTimestamps();
    }

    public function members(): HasMany
    {
        return $this->hasMany(OrganizationMember::class);
    }

    public function invitations(): HasMany
    {
        return $this->hasMany(OrganizationInvitation::class);
    }

    public function subscriptions(): HasMany
    {
        return $this->hasMany(Subscription::class);
    }

    public function activeSubscription(): HasOne
    {
        return $this->hasOne(Subscription::class)
            ->whereIn('status', ['active', 'trialing'])
            ->latest('created_at');
    }

    public function organizationApplications(): HasMany
    {
        return $this->hasMany(OrganizationApplication::class);
    }

    public function auditLogs(): HasMany
    {
        return $this->hasMany(AuditLog::class);
    }

    public function usageRecords(): HasMany
    {
        return $this->hasMany(UsageRecord::class);
    }

    public function documents(): HasMany
    {
        return $this->hasMany(Document::class);
    }

    public function folders(): HasMany
    {
        return $this->hasMany(Folder::class);
    }

    public function clients(): HasMany
    {
        return $this->hasMany(Client::class);
    }

    public function documentRequests(): HasMany
    {
        return $this->hasMany(DocumentRequest::class);
    }

    public function currentPlan(): ?Plan
    {
        return $this->activeSubscription()->with('plan.entitlements')->first()?->plan
            ?? Plan::with('entitlements')->where('slug', 'free')->first();
    }

    public function storageLimitBytes(): int
    {
        return $this->currentPlan()?->storage_limit_bytes ?? 1073741824;
    }

    public function hasStorageFor(int $additionalBytes): bool
    {
        return ($this->storage_used_bytes + $additionalBytes) <= $this->storageLimitBytes();
    }
}
