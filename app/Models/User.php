<?php

namespace App\Models;

use App\Core\Models\Organization;
use App\Core\Models\OrganizationMember;
use App\Core\Models\Role;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable implements MustVerifyEmail
{
    use HasApiTokens, HasFactory, Notifiable, SoftDeletes;

    protected $fillable = [
        'name',
        'email',
        'password',
        'avatar_path',
        'is_super_admin',
        'current_organization_id',
        'two_factor_secret',
        'two_factor_confirmed_at',
        'notification_preferences',
        'appearance',
    ];

    protected $hidden = [
        'password',
        'remember_token',
        'two_factor_secret',
    ];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'is_super_admin' => 'boolean',
            'two_factor_confirmed_at' => 'datetime',
            'notification_preferences' => 'array',
        ];
    }

    public function organizations(): BelongsToMany
    {
        return $this->belongsToMany(Organization::class, 'organization_members')
            ->withPivot(['role_id', 'joined_at'])
            ->withTimestamps();
    }

    public function memberships(): HasMany
    {
        return $this->hasMany(OrganizationMember::class);
    }

    public function currentOrganization(): BelongsTo
    {
        return $this->belongsTo(Organization::class, 'current_organization_id');
    }

    public function membershipIn(Organization $organization): ?OrganizationMember
    {
        return $this->memberships()
            ->with('role.permissions')
            ->where('organization_id', $organization->id)
            ->first();
    }

    public function roleIn(Organization $organization): ?Role
    {
        return $this->membershipIn($organization)?->role;
    }

    public function hasPermissionIn(Organization $organization, string $permission): bool
    {
        if ($this->is_super_admin) {
            return true;
        }

        return $this->roleGrantsPermission($this->roleIn($organization), $permission);
    }

    /**
     * Decide a permission from an already-loaded role, so callers checking many permissions load the role once.
     */
    public function roleGrantsPermission(?Role $role, string $permission): bool
    {
        if ($this->is_super_admin) {
            return true;
        }

        if (! $role) {
            return false;
        }

        if ($role->slug === 'owner') {
            return true;
        }

        return $role->permissions->contains('slug', $permission);
    }

    public function permissionsIn(Organization $organization): array
    {
        $role = $this->roleIn($organization);
        if (! $role) {
            return [];
        }

        return $role->permissions->pluck('slug')->all();
    }

    public function belongsToOrganization(Organization $organization): bool
    {
        return $this->memberships()->where('organization_id', $organization->id)->exists();
    }
}
