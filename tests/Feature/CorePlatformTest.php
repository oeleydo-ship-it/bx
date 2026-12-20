<?php

namespace Tests\Feature;

use App\Core\Models\Application;
use App\Core\Services\OrganizationService;
use App\Core\Services\TotpService;
use App\Models\User;
use Database\Seeders\ApplicationsSeeder;
use Database\Seeders\PlansSeeder;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CorePlatformTest extends TestCase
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

    public function test_user_can_register_and_land_on_application_launcher_dashboard(): void
    {
        $response = $this->post('/register', [
            'name' => 'Sarah Connor',
            'email' => 'sarah@acme.test',
            'organization_name' => 'Acme Legal',
            'plan' => 'starter',
            'password' => 'Password123!',
            'password_confirmation' => 'Password123!',
        ]);

        $response->assertRedirect('/dashboard');
        $this->assertAuthenticated();

        $dashboard = $this->get('/dashboard');
        $dashboard->assertOk();
        $dashboard->assertInertia(fn ($page) => $page
            ->component('Dashboard/Launcher')
            ->has('activeApplications', 9)
            ->has('upcomingApplications', 0)
            ->where('activeApplications.0.key', 'documents')
            ->where('activeApplications.1.key', 'client-portal')
            ->where('activeApplications.2.key', 'forms')
        );
    }

    public function test_user_can_switch_between_multiple_organizations_safely(): void
    {
        $user = User::factory()->create();
        $orgService = app(OrganizationService::class);
        $orgA = $orgService->create($user, ['name' => 'Org Alpha'], 'starter');
        $orgB = $orgService->create($user, ['name' => 'Org Beta'], 'professional');

        $otherUser = User::factory()->create();
        $orgC = $orgService->create($otherUser, ['name' => 'Secret Org'], 'business');

        $this->actingAs($user)
            ->post("/organizations/{$orgA->id}/switch")
            ->assertRedirect('/dashboard');

        $this->assertEquals($orgA->id, $user->fresh()->current_organization_id);

        // Cannot switch to an org the user does not belong to
        $this->actingAs($user)
            ->post("/organizations/{$orgC->id}/switch")
            ->assertForbidden();
    }

    public function test_coming_soon_application_renders_info_page(): void
    {
        $user = User::factory()->create();
        app(OrganizationService::class)->create($user, ['name' => 'Test Firm'], 'professional');
        Application::where('key', 'workflow-automation')->update(['status' => Application::STATUS_COMING_SOON]);

        $this->actingAs($user)
            ->get('/app/workflow-automation')
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('Dashboard/ComingSoon')
                ->where('application.key', 'workflow-automation')
                ->where('application.status', 'coming_soon')
            );
    }

    public function test_user_can_enable_and_disable_totp_two_factor_authentication(): void
    {
        $user = User::factory()->create(['password' => bcrypt('Password123!')]);
        app(OrganizationService::class)->create($user, ['name' => 'Secure Firm'], 'professional');

        $this->actingAs($user)->post('/settings/two-factor/initiate')->assertRedirect();
        $secret = session('two_factor_pending_secret');
        $this->assertNotEmpty($secret);

        $validCode = app(TotpService::class)->getCode($secret);

        $this->actingAs($user)
            ->post('/settings/two-factor/confirm', ['code' => $validCode])
            ->assertRedirect();

        $this->assertNotNull($user->fresh()->two_factor_confirmed_at);

        $this->actingAs($user)
            ->delete('/settings/two-factor', ['password' => 'Password123!'])
            ->assertRedirect();

        $this->assertNull($user->fresh()->two_factor_confirmed_at);
    }

    public function test_client_portal_settings_and_notifications_endpoint(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Portal Settings Org'], 'professional');

        $this->actingAs($user)
            ->put('/app/client-portal/collection-settings', [
                'default_due_days' => 14,
                'max_upload_mb' => 50,
                'require_otp_by_default' => true,
                'allowed_extensions' => ['pdf', 'png'],
            ])
            ->assertRedirect();

        $this->assertEquals(14, $org->fresh()->settings['client_portal']['default_due_days']);

        $this->actingAs($user)
            ->getJson('/notifications')
            ->assertOk()
            ->assertJsonStructure(['notifications']);
    }
}
