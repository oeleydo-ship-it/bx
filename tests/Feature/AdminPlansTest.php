<?php

namespace Tests\Feature;

use App\Core\Models\AuditLog;
use App\Core\Models\Organization;
use App\Core\Models\OrganizationMember;
use App\Core\Models\Plan;
use App\Core\Models\PlanEntitlement;
use App\Core\Models\Role;
use App\Core\Services\EntitlementService;
use App\Core\Services\OrganizationService;
use App\Models\User;
use App\Modules\DigitalSignatures\Models\SignatureRequest;
use App\Modules\Documents\Models\Document;
use Database\Seeders\ApplicationsSeeder;
use Database\Seeders\PlansSeeder;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class AdminPlansTest extends TestCase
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

    public function test_super_admin_can_create_a_priced_plan_that_workspaces_can_subscribe_to(): void
    {
        $this->actingAs($this->superAdmin())
            ->post('/admin/plans', $this->planPayload([
                'slug' => 'enterprise',
                'name' => 'Enterprise',
                'monthly_price_cents' => 19900,
                'annual_price_cents' => 199000,
                'stripe_monthly_price_id' => 'price_enterprise_monthly',
                'entitlements' => ['app.documents' => true, 'app.digital-signatures' => true],
            ]))
            ->assertSessionHasNoErrors()
            ->assertSessionHas('success');

        $plan = Plan::where('slug', 'enterprise')->firstOrFail();
        $this->assertSame(19900, $plan->monthly_price_cents);
        $this->assertSame(199000, $plan->annual_price_cents);
        $this->assertSame('price_enterprise_monthly', $plan->stripe_monthly_price_id);
        $this->assertTrue($plan->hasEntitlement('app.digital-signatures'));
        $this->assertFalse($plan->hasEntitlement('app.client-portal'));

        $owner = User::factory()->create();
        app(OrganizationService::class)->create($owner, ['name' => 'Big Co'], 'free');

        $this->actingAs($owner)
            ->post('/settings/organization/billing/subscribe', ['plan_slug' => 'enterprise', 'billing_cycle' => 'monthly'])
            ->assertSessionHas('success');

        $this->actingAs($owner)->get('/app/digital-signatures')->assertOk();
        $this->actingAs($owner)->get('/app/client-portal')->assertStatus(403);
    }

    public function test_disabling_an_entitlement_immediately_gates_existing_subscribers(): void
    {
        $owner = User::factory()->create();
        app(OrganizationService::class)->create($owner, ['name' => 'Sign Co'], 'professional');
        $this->actingAs($owner)->get('/app/digital-signatures')->assertOk();

        $professional = Plan::where('slug', 'professional')->firstOrFail();
        $this->actingAs($this->superAdmin())
            ->put("/admin/plans/{$professional->id}", $this->planPayload([
                'monthly_price_cents' => 3900,
                'entitlements' => ['app.digital-signatures' => false],
            ]))
            ->assertSessionHasNoErrors();

        $this->assertSame(3900, $professional->fresh()->monthly_price_cents);
        $this->actingAs($owner)
            ->get('/app/digital-signatures')
            ->assertStatus(403)
            ->assertInertia(fn (AssertableInertia $page) => $page->component('Dashboard/UpgradeRequired'));
        $this->actingAs($owner)->get('/app/documents')->assertOk();
    }

    public function test_plan_changes_are_validated(): void
    {
        $admin = $this->superAdmin();
        $free = Plan::where('slug', 'free')->firstOrFail();

        $this->actingAs($admin)
            ->put("/admin/plans/{$free->id}", $this->planPayload(['is_active' => false]))
            ->assertSessionHasErrors(['is_active' => 'The Free plan is the fallback for workspaces without a subscription and cannot be deactivated.']);

        $this->actingAs($admin)
            ->put("/admin/plans/{$free->id}", $this->planPayload(['entitlements' => ['app.made-up' => true]]))
            ->assertSessionHasErrors(['entitlements' => 'Unknown entitlement: app.made-up.']);

        $this->actingAs($admin)
            ->put("/admin/plans/{$free->id}", $this->planPayload(['slug' => 'renamed']))
            ->assertSessionHasErrors('slug');

        $this->actingAs($admin)
            ->post('/admin/plans', $this->planPayload(['slug' => 'starter', 'name' => 'Copy']))
            ->assertSessionHasErrors('slug');

        $this->actingAs($admin)
            ->post('/admin/plans', $this->planPayload(['slug' => 'cheap', 'name' => 'Cheap', 'stripe_annual_price_id' => 'prod_123']))
            ->assertSessionHasErrors('stripe_annual_price_id');

        $this->assertTrue($free->fresh()->is_active);
        $this->assertSame('free', $free->fresh()->slug);
        $this->assertNull(Plan::where('slug', 'cheap')->first());
    }

    public function test_only_super_admins_can_manage_plans(): void
    {
        $owner = User::factory()->create();
        app(OrganizationService::class)->create($owner, ['name' => 'Owner Co'], 'starter');
        $starter = Plan::where('slug', 'starter')->firstOrFail();

        $this->actingAs($owner)->post('/admin/plans', $this->planPayload(['slug' => 'sneaky', 'name' => 'Sneaky']))->assertForbidden();
        $this->actingAs($owner)->put("/admin/plans/{$starter->id}", $this->planPayload(['monthly_price_cents' => 0]))->assertForbidden();

        $this->assertNull(Plan::where('slug', 'sneaky')->first());
        $this->assertSame(1200, $starter->fresh()->monthly_price_cents);
    }

    public function test_member_limit_is_enforced_when_an_invitation_is_accepted(): void
    {
        $owner = User::factory()->create();
        $organization = app(OrganizationService::class)->create($owner, ['name' => 'Small Co'], 'starter');
        $role = Role::where('slug', 'member')->firstOrFail();
        $invite = fn (string $email) => app(OrganizationService::class)->inviteMember($organization, $owner, $email, $role)['token'];

        $firstToken = $invite('first@smallco.test');
        $secondToken = $invite('second@smallco.test');

        $starter = Plan::where('slug', 'starter')->firstOrFail();
        $this->actingAs($this->superAdmin())
            ->put("/admin/plans/{$starter->id}", $this->planPayload(['member_limit' => 2]))
            ->assertSessionHasNoErrors();

        $first = User::factory()->create(['email' => 'first@smallco.test']);
        $this->actingAs($first)->get("/invitations/{$firstToken}")->assertSessionHas('success');

        $second = User::factory()->create(['email' => 'second@smallco.test']);
        $this->actingAs($second)
            ->get("/invitations/{$secondToken}")
            ->assertSessionHas('error', "This workspace has reached its plan's member limit. Ask an administrator to upgrade the plan.");

        $this->assertSame(2, OrganizationMember::where('organization_id', $organization->id)->count());
    }

    public function test_super_admin_sets_per_app_limits_and_client_portal_follows_the_request_limit(): void
    {
        $starter = Plan::where('slug', 'starter')->firstOrFail();

        $this->actingAs($this->superAdmin())
            ->put("/admin/plans/{$starter->id}", $this->planPayload([
                'active_request_limit' => 40,
                'entitlements' => ['app.digital-signatures' => true, 'app.forms' => true],
                'entitlement_limits' => ['app.digital-signatures' => 7, 'app.forms' => null],
            ]))
            ->assertSessionHasNoErrors();

        $starter->refresh()->load('entitlements');
        $this->assertSame(7, $starter->entitlementLimit('app.digital-signatures'));
        $this->assertNull($starter->entitlementLimit('app.forms'));
        $this->assertSame(40, $starter->entitlementLimit('app.client-portal'));

        $this->actingAs($this->superAdmin())
            ->put("/admin/plans/{$starter->id}", $this->planPayload([
                'entitlements' => ['app.documents' => true],
                'entitlement_limits' => ['app.documents' => 5],
            ]))
            ->assertSessionHasErrors('entitlement_limits');
    }

    public function test_external_share_links_stop_at_the_plan_limit_and_when_the_feature_is_off(): void
    {
        Storage::fake('documents_local');
        Storage::fake('quarantine');
        [$owner, $organization] = $this->workspaceOn('starter');
        $this->setEntitlement('starter', 'sharing.external', true, 1);

        $this->actingAs($owner)->post('/app/documents/upload', [
            'files' => [UploadedFile::fake()->createWithContent('contract.txt', 'Contract')],
        ]);
        $document = Document::where('organization_id', $organization->id)->firstOrFail();

        $this->actingAs($owner)->post("/app/documents/items/{$document->id}/shares", [])->assertSessionHas('success');
        $this->actingAs($owner)
            ->post("/app/documents/items/{$document->id}/shares", [])
            ->assertSessionHas('error', "Active external share links: your Starter plan's limit of 1 has been reached. Upgrade in Plan and Billing for more.");
        $this->assertSame(1, $document->shares()->count());

        $document->shares()->update(['revoked_at' => now()]);
        $this->setEntitlement('starter', 'sharing.external', false, 1);
        $this->actingAs($owner)
            ->post("/app/documents/items/{$document->id}/shares", [])
            ->assertSessionHas('error', 'Active external share links are not included in the Starter plan. Upgrade in Plan and Billing to use them.');
        $this->assertSame(1, $document->shares()->count());
    }

    public function test_monthly_signature_allowance_counts_deleted_requests_and_resets_next_month(): void
    {
        Storage::fake('documents_local');
        Storage::fake('quarantine');
        [$owner, $organization] = $this->workspaceOn('starter');
        $this->setEntitlement('starter', 'app.digital-signatures', true, 1);

        $this->actingAs($owner)->post('/app/documents/upload', [
            'files' => [UploadedFile::fake()->createWithContent('nda.txt', 'NDA')],
        ]);
        $document = Document::where('organization_id', $organization->id)->firstOrFail();
        SignatureRequest::create([
            'organization_id' => $organization->id,
            'document_id' => $document->id,
            'created_by' => $owner->id,
            'title' => 'Earlier this month',
        ])->delete();

        $this->actingAs($owner)
            ->post('/app/digital-signatures', [
                'document_id' => $document->id,
                'title' => 'Second request',
                'signers' => [['name' => 'Dana', 'email' => 'dana@example.test']],
            ])
            ->assertSessionHas('error', "Signature requests: your Starter plan's limit of 1 this month has been reached. Upgrade in Plan and Billing for more.");
        $this->assertSame(0, SignatureRequest::where('organization_id', $organization->id)->count());

        $this->travelTo(now()->addMonthNoOverflow()->startOfMonth());
        $this->assertNull(app(EntitlementService::class)->quotaBlockReason($organization->fresh(), 'app.digital-signatures'));
    }

    public function test_workspace_audit_log_only_reaches_back_as_far_as_the_plan_allows(): void
    {
        [$owner, $organization] = $this->workspaceOn('starter');
        AuditLog::create(['organization_id' => $organization->id, 'action' => 'old.event', 'created_at' => now()->subDays(45)]);
        AuditLog::create(['organization_id' => $organization->id, 'action' => 'recent.event', 'created_at' => now()->subDays(2)]);

        $actions = fn () => collect($this->actingAs($owner)->get('/settings/organization/audit-logs')
            ->assertOk()
            ->viewData('page')['props']['logs']['data'])->pluck('action');

        $this->assertContains('recent.event', $actions());
        $this->assertNotContains('old.event', $actions());

        $this->setEntitlement('starter', 'audit.extended', true, 60);
        $this->assertContains('old.event', $actions());
    }

    /**
     * @return array{0: User, 1: Organization}
     */
    private function workspaceOn(string $planSlug): array
    {
        $owner = User::factory()->create();
        $organization = app(OrganizationService::class)->create($owner, ['name' => 'Limits Co'], $planSlug);

        return [$owner, $organization];
    }

    private function setEntitlement(string $planSlug, string $key, bool $enabled, ?int $limit): void
    {
        PlanEntitlement::updateOrCreate(
            ['plan_id' => Plan::where('slug', $planSlug)->value('id'), 'entitlement_key' => $key],
            ['is_enabled' => $enabled, 'limit_value' => $limit]
        );
    }

    private function superAdmin(): User
    {
        return User::factory()->create(['is_super_admin' => true]);
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function planPayload(array $overrides = []): array
    {
        return [
            'name' => 'Plan',
            'monthly_price_cents' => 1200,
            'annual_price_cents' => 12000,
            'storage_limit_gb' => 20,
            'member_limit' => 3,
            'active_request_limit' => 25,
            ...$overrides,
        ];
    }
}
