<?php

namespace Tests\Feature;

use App\Core\Models\Organization;
use App\Models\User;
use Database\Seeders\ApplicationsSeeder;
use Database\Seeders\PlansSeeder;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class FirstRunSetupTest extends TestCase
{
    use RefreshDatabase;

    private const VALID_PASSWORD = 'Install-Pass-2026';

    protected function setUp(): void
    {
        parent::setUp();
        config(['app.setup_wizard' => true]);
        $this->seed([RolesAndPermissionsSeeder::class, ApplicationsSeeder::class, PlansSeeder::class]);
    }

    public function test_fresh_installation_sends_every_page_to_setup(): void
    {
        $this->get('/login')->assertRedirect('/setup');
        $this->get('/dashboard')->assertRedirect('/setup');
        $this->getJson('/dashboard')->assertStatus(503);
        $this->get('/setup')->assertOk()->assertInertia(fn ($page) => $page->component('Setup/Welcome'));
    }

    public function test_setup_creates_the_super_admin_with_a_business_workspace_and_then_closes(): void
    {
        $this->post('/setup', [
            'name' => 'Ada Owner',
            'email' => 'Ada@Example.test',
            'password' => self::VALID_PASSWORD,
            'password_confirmation' => self::VALID_PASSWORD,
            'organization_name' => 'Ada Holdings',
        ])->assertRedirect(route('admin.overview'));

        $admin = User::where('email', 'ada@example.test')->firstOrFail();
        $this->assertTrue($admin->is_super_admin);
        $this->assertNotNull($admin->email_verified_at);
        $this->assertAuthenticatedAs($admin);
        $this->assertSame('business', Organization::where('name', 'Ada Holdings')->firstOrFail()->currentPlan()?->slug);

        auth()->logout();
        $this->get('/login')->assertOk();
        $this->get('/setup')->assertRedirect('/login');

        $this->post('/setup', [
            'name' => 'Intruder',
            'email' => 'intruder@example.test',
            'password' => self::VALID_PASSWORD,
            'password_confirmation' => self::VALID_PASSWORD,
        ])->assertRedirect('/login');
        $this->assertDatabaseMissing('users', ['email' => 'intruder@example.test']);
    }

    public function test_setup_rejects_weak_or_mismatched_passwords(): void
    {
        $this->post('/setup', [
            'name' => 'Ada Owner',
            'email' => 'ada@example.test',
            'password' => 'password',
            'password_confirmation' => 'different',
        ])->assertSessionHasErrors('password');

        $this->assertSame(0, User::count());
    }

    public function test_existing_installation_with_a_super_admin_skips_setup(): void
    {
        User::factory()->create(['is_super_admin' => true]);

        $this->get('/login')->assertOk();
        $this->get('/setup')->assertRedirect('/login');
    }
}
