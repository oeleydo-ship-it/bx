<?php

namespace App\Core\Services;

use App\Core\Models\Organization;
use App\Core\Models\OrganizationInvitation;
use App\Core\Models\OrganizationMember;
use App\Core\Models\Plan;
use App\Core\Models\Role;
use App\Core\Models\Subscription;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

class OrganizationService
{
    public function __construct(
        private readonly AuditLogger $auditLogger
    ) {}

    public function create(User $owner, array $data, string $planSlug = 'starter'): Organization
    {
        return DB::transaction(function () use ($owner, $data, $planSlug) {
            $baseSlug = Str::slug($data['name']);
            $slug = $baseSlug ?: 'workspace';
            $counter = 1;
            while (Organization::withTrashed()->where('slug', $slug)->exists()) {
                $slug = "{$baseSlug}-{$counter}";
                $counter++;
            }

            $organization = Organization::create([
                'name' => $data['name'],
                'slug' => $slug,
                'industry' => $data['industry'] ?? null,
                'website' => $data['website'] ?? null,
                'phone' => $data['phone'] ?? null,
                'country' => $data['country'] ?? null,
                'storage_used_bytes' => 0,
                'settings' => [
                    'portal_brand_color' => '#7C3AED',
                    'default_reminder_days' => [3, 0, -3],
                    'retention_days' => 30,
                ],
            ]);

            $ownerRole = Role::where('slug', 'owner')->firstOrFail();

            OrganizationMember::create([
                'organization_id' => $organization->id,
                'user_id' => $owner->id,
                'role_id' => $ownerRole->id,
                'joined_at' => now(),
            ]);

            $plan = Plan::where('slug', $planSlug)->first()
                ?? Plan::where('slug', 'free')->first();

            if ($plan) {
                Subscription::create([
                    'organization_id' => $organization->id,
                    'plan_id' => $plan->id,
                    'status' => $plan->monthly_price_cents > 0 ? 'trialing' : 'active',
                    'billing_cycle' => 'monthly',
                    'trial_ends_at' => $plan->monthly_price_cents > 0 ? now()->addDays(14) : null,
                    'current_period_start' => now(),
                    'current_period_end' => now()->addMonth(),
                ]);
            }

            $owner->update(['current_organization_id' => $organization->id]);

            $this->auditLogger->log(
                action: 'organization.created',
                organization: $organization,
                user: $owner,
                auditable: $organization,
                metadata: ['plan' => $plan?->slug]
            );

            return $organization;
        });
    }

    public function switchOrganization(User $user, Organization $organization): void
    {
        if (! $user->belongsToOrganization($organization) && ! $user->is_super_admin) {
            abort(403, 'You do not belong to this organization.');
        }

        $user->update(['current_organization_id' => $organization->id]);
        session(['current_organization_id' => $organization->id]);
    }

    public function inviteMember(Organization $organization, User $inviter, string $email, Role $role): array
    {
        $plainToken = Str::random(48);

        $invitation = OrganizationInvitation::create([
            'organization_id' => $organization->id,
            'email' => strtolower(trim($email)),
            'role_id' => $role->id,
            'invited_by' => $inviter->id,
            'token_hash' => hash('sha256', $plainToken),
            'expires_at' => now()->addDays(7),
        ]);

        $this->auditLogger->log(
            action: 'organization.member_invited',
            organization: $organization,
            user: $inviter,
            auditable: $invitation,
            metadata: ['email' => $invitation->email, 'role' => $role->slug]
        );

        return ['invitation' => $invitation, 'token' => $plainToken];
    }

    public function acceptInvitation(OrganizationInvitation $invitation, User $user): OrganizationMember
    {
        return DB::transaction(function () use ($invitation, $user) {
            $organization = Organization::query()->lockForUpdate()->findOrFail($invitation->organization_id);
            $alreadyMember = OrganizationMember::where('organization_id', $organization->id)
                ->where('user_id', $user->id)
                ->exists();

            if (! $alreadyMember && ! app(EntitlementService::class)->canAddMember($organization)) {
                throw new RuntimeException('This workspace has reached its plan\'s member limit. Ask an administrator to upgrade the plan.');
            }

            $member = OrganizationMember::updateOrCreate(
                [
                    'organization_id' => $invitation->organization_id,
                    'user_id' => $user->id,
                ],
                [
                    'role_id' => $invitation->role_id,
                    'joined_at' => now(),
                ]
            );

            $invitation->update(['accepted_at' => now()]);
            $user->update(['current_organization_id' => $invitation->organization_id]);

            $this->auditLogger->log(
                action: 'organization.invitation_accepted',
                organization: $invitation->organization,
                user: $user,
                auditable: $member
            );

            return $member;
        });
    }
}
