<?php

namespace Tests\Feature;

use App\Core\Models\Organization;
use App\Core\Models\OrganizationMember;
use App\Core\Models\Permission;
use App\Core\Models\Role;
use App\Core\Services\OrganizationService;
use App\Models\User;
use App\Modules\Documents\Models\ExpiryReminder;
use Database\Seeders\ApplicationsSeeder;
use Database\Seeders\PlansSeeder;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CustomRolesTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed([
            RolesAndPermissionsSeeder::class,
            ApplicationsSeeder::class,
            PlansSeeder::class,
        ]);
    }

    public function test_business_workspace_creates_a_custom_role_that_grants_exactly_its_permissions(): void
    {
        [$owner, $organization] = $this->workspace('business');
        $reviewer = $this->addMember($organization, 'viewer');

        $this->actingAs($owner)
            ->post('/settings/organization/roles', [
                'name' => 'Reviewer',
                'permissions' => ['documents.view', 'requests.view', 'requests.review'],
            ])
            ->assertSessionHasNoErrors();

        $role = Role::where('organization_id', $organization->id)->where('name', 'Reviewer')->firstOrFail();
        $membership = OrganizationMember::where('organization_id', $organization->id)->where('user_id', $reviewer->id)->firstOrFail();

        $this->actingAs($owner)
            ->put("/settings/organization/members/{$membership->id}", ['role_id' => $role->id])
            ->assertSessionHasNoErrors();

        $this->assertTrue($reviewer->fresh()->hasPermissionIn($organization, 'requests.review'));
        $this->assertFalse($reviewer->fresh()->hasPermissionIn($organization, 'documents.delete'));

        $this->actingAs($owner)
            ->put("/settings/organization/roles/{$role->id}", [
                'name' => 'Reviewer',
                'permissions' => ['documents.view'],
            ])
            ->assertSessionHasNoErrors();
        $this->assertFalse($reviewer->fresh()->hasPermissionIn($organization, 'requests.review'));

        $this->actingAs($owner)
            ->delete("/settings/organization/roles/{$role->id}")
            ->assertSessionHas('error');
        $this->assertNotNull($role->fresh());
    }

    public function test_custom_roles_need_the_business_plan_but_existing_ones_keep_working(): void
    {
        [$owner, $organization] = $this->workspace('professional');

        $this->actingAs($owner)
            ->post('/settings/organization/roles', ['name' => 'Reviewer', 'permissions' => ['documents.view']])
            ->assertForbidden();

        $role = Role::create(['organization_id' => $organization->id, 'slug' => 'custom-legacy', 'name' => 'Legacy', 'is_system' => false]);
        $role->permissions()->sync(Permission::where('slug', 'documents.view')->pluck('id'));
        $member = $this->addMember($organization, 'viewer');
        OrganizationMember::where('user_id', $member->id)->update(['role_id' => $role->id]);

        $this->assertTrue($member->fresh()->hasPermissionIn($organization, 'documents.view'));
        $this->actingAs($owner)
            ->put("/settings/organization/roles/{$role->id}", ['name' => 'Legacy', 'permissions' => ['documents.delete']])
            ->assertForbidden();
    }

    public function test_workspaces_cannot_see_assign_or_edit_another_workspaces_custom_roles(): void
    {
        [$ownerA, $organizationA] = $this->workspace('business');
        [$ownerB, $organizationB] = $this->workspace('business');

        $this->actingAs($ownerA)->post('/settings/organization/roles', ['name' => 'Secret', 'permissions' => ['documents.view']]);
        $foreignRole = Role::where('organization_id', $organizationA->id)->firstOrFail();

        $this->actingAs($ownerB)
            ->get('/settings/organization/roles')
            ->assertOk()
            ->assertInertia(fn ($page) => $page->where('roles', fn ($roles) => collect($roles)->doesntContain('name', 'Secret')));

        $this->actingAs($ownerB)
            ->post('/settings/organization/invitations', ['email' => 'new@b.test', 'role_id' => $foreignRole->id])
            ->assertSessionHasErrors('role_id');

        $this->actingAs($ownerB)
            ->put("/settings/organization/roles/{$foreignRole->id}", ['name' => 'Hijacked', 'permissions' => ['billing.manage']])
            ->assertNotFound();
        $this->actingAs($ownerB)->delete("/settings/organization/roles/{$foreignRole->id}")->assertNotFound();
        $this->assertSame('Secret', $foreignRole->fresh()->name);
    }

    public function test_only_members_who_manage_the_organization_can_change_roles(): void
    {
        [, $organization] = $this->workspace('business');
        $viewer = $this->addMember($organization, 'viewer');

        $this->actingAs($viewer)
            ->post('/settings/organization/roles', ['name' => 'Escalated', 'permissions' => ['billing.manage']])
            ->assertForbidden();
        $this->assertSame(0, Role::where('organization_id', $organization->id)->count());
    }

    public function test_viewers_can_open_signatures_and_renewals_but_not_change_them(): void
    {
        [$owner, $organization] = $this->workspace('business');
        $viewer = $this->addMember($organization, 'viewer');
        $this->actingAs($owner)->post('/app/renewals', $this->renewalPayload())->assertSessionHasNoErrors();
        $reminderId = ExpiryReminder::where('organization_id', $organization->id)->value('id');

        $this->actingAs($viewer)->get('/app/digital-signatures')->assertOk();
        $this->actingAs($viewer)->get('/app/renewals')->assertOk();
        $this->actingAs($viewer)->get("/app/renewals/{$reminderId}")->assertOk();

        $this->actingAs($viewer)->get('/app/digital-signatures/create')->assertForbidden();
        $this->actingAs($viewer)->post('/app/digital-signatures', [])->assertForbidden();
        $this->actingAs($viewer)->post('/app/renewals', $this->renewalPayload())->assertForbidden();
        $this->actingAs($viewer)->put("/app/renewals/{$reminderId}", $this->renewalPayload())->assertForbidden();
        $this->actingAs($viewer)->delete("/app/renewals/{$reminderId}")->assertForbidden();
    }

    public function test_members_can_edit_renewals_but_only_managers_can_delete_them(): void
    {
        [$owner, $organization] = $this->workspace('business');
        $member = $this->addMember($organization, 'member');
        $manager = $this->addMember($organization, 'manager');
        $this->actingAs($member)->post('/app/renewals', $this->renewalPayload())->assertSessionHasNoErrors();
        $reminderId = ExpiryReminder::where('organization_id', $organization->id)->value('id');

        $this->actingAs($member)->delete("/app/renewals/{$reminderId}")->assertForbidden();
        $this->actingAs($manager)->delete("/app/renewals/{$reminderId}")->assertRedirect();
        $this->assertDatabaseMissing('expiry_reminders', ['id' => $reminderId]);
    }

    public function test_a_custom_role_controls_signature_access(): void
    {
        [$owner, $organization] = $this->workspace('business');
        $sender = $this->addMember($organization, 'viewer');
        $outsider = $this->addMember($organization, 'viewer');

        $this->actingAs($owner)->post('/settings/organization/roles', [
            'name' => 'Sender',
            'permissions' => ['documents.view', 'signatures.view', 'signatures.send'],
        ])->assertSessionHasNoErrors();
        $this->actingAs($owner)->post('/settings/organization/roles', [
            'name' => 'Documents only',
            'permissions' => ['documents.view'],
        ])->assertSessionHasNoErrors();
        OrganizationMember::where('user_id', $sender->id)->update(['role_id' => Role::where('name', 'Sender')->value('id')]);
        OrganizationMember::where('user_id', $outsider->id)->update(['role_id' => Role::where('name', 'Documents only')->value('id')]);

        $this->actingAs($sender)->get('/app/digital-signatures/create')->assertOk();
        $this->actingAs($outsider)->get('/app/digital-signatures')->assertForbidden();
    }

    public function test_upgrade_keeps_the_access_existing_custom_roles_had(): void
    {
        [, $organization] = $this->workspace('business');
        $newSlugs = ['signatures.view', 'signatures.send', 'signatures.void', 'renewals.view', 'renewals.manage', 'renewals.delete'];
        $role = Role::create(['organization_id' => $organization->id, 'slug' => 'custom-old', 'name' => 'Old', 'is_system' => false]);
        $role->permissions()->sync(Permission::whereIn('slug', ['documents.view', 'documents.upload'])->pluck('id'));
        Role::where('slug', 'viewer')->firstOrFail()->permissions()->detach(Permission::whereIn('slug', $newSlugs)->pluck('id'));

        $migration = require database_path('migrations/2026_12_20_133557_add_signature_and_renewal_permissions.php');
        $migration->up();

        $this->assertEqualsCanonicalizing(
            ['documents.view', 'documents.upload', 'signatures.view', 'signatures.send', 'renewals.view', 'renewals.manage'],
            $role->fresh()->permissions->pluck('slug')->all()
        );
        $this->assertEqualsCanonicalizing(
            ['signatures.view', 'renewals.view'],
            Role::where('slug', 'viewer')->firstOrFail()->permissions->whereIn('slug', $newSlugs)->pluck('slug')->all()
        );
    }

    /**
     * @return array<string, mixed>
     */
    private function renewalPayload(): array
    {
        return [
            'title' => 'Trade License',
            'reminder_type' => 'document',
            'category' => 'license_renewal',
            'expires_on' => now()->addMonth()->toDateString(),
            'recipient_email' => 'legal@roles.test',
        ];
    }

    /**
     * @return array{0: User, 1: Organization}
     */
    private function workspace(string $planSlug): array
    {
        $owner = User::factory()->create();
        $organization = app(OrganizationService::class)->create($owner, ['name' => 'Roles Co '.$planSlug], $planSlug);
        $owner->update(['current_organization_id' => $organization->id]);

        return [$owner, $organization];
    }

    private function addMember(Organization $organization, string $roleSlug): User
    {
        $user = User::factory()->create(['current_organization_id' => $organization->id]);
        OrganizationMember::create([
            'organization_id' => $organization->id,
            'user_id' => $user->id,
            'role_id' => Role::where('slug', $roleSlug)->value('id'),
        ]);

        return $user;
    }
}
