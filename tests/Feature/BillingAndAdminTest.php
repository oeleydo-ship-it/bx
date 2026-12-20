<?php

namespace Tests\Feature;

use App\Core\Models\Application;
use App\Core\Models\Plan;
use App\Core\Models\PlatformSetting;
use App\Core\Services\AiProviderClient;
use App\Core\Services\OrganizationService;
use App\Core\Services\PlatformSettingsService;
use App\Models\User;
use Database\Seeders\ApplicationsSeeder;
use Database\Seeders\PlansSeeder;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class BillingAndAdminTest extends TestCase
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

    public function test_organization_can_upgrade_from_free_to_professional_and_unlock_client_portal(): void
    {
        $user = User::factory()->create();
        app(OrganizationService::class)->create($user, ['name' => 'Growth Firm'], 'free');

        // Initially blocked on Free plan
        $this->actingAs($user)->get('/app/client-portal')->assertStatus(403);

        // Upgrade to Professional
        $this->actingAs($user)->post('/settings/organization/billing/subscribe', [
            'plan_slug' => 'professional',
            'billing_cycle' => 'monthly',
        ])->assertRedirect();

        // Client Portal is now unlocked!
        $this->actingAs($user)->get('/app/client-portal')->assertOk();

        // Cancel reverts to Free plan and blocks Client Portal again
        $this->actingAs($user)->post('/settings/organization/billing/cancel')->assertRedirect();
        $this->actingAs($user)->get('/app/client-portal')->assertStatus(403);
    }

    public function test_stripe_webhook_processing_is_idempotent(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Stripe Org'], 'free');
        $proPlan = Plan::where('slug', 'professional')->firstOrFail();

        $payload = [
            'id' => 'evt_test_idempotent_001',
            'type' => 'checkout.session.completed',
            'data' => [
                'object' => [
                    'customer' => 'cus_test_123',
                    'subscription' => 'sub_test_123',
                    'client_reference_id' => $org->id,
                    'metadata' => [
                        'organization_id' => $org->id,
                        'plan_id' => $proPlan->id,
                        'billing_cycle' => 'monthly',
                    ],
                ],
            ],
        ];

        $this->postJson('/webhooks/stripe', $payload)
            ->assertOk()
            ->assertJson(['status' => 'ok']);

        $this->assertEquals('professional', $org->fresh()->currentPlan()?->slug);

        // Second delivery of the same event ID is safely ignored
        $this->postJson('/webhooks/stripe', $payload)
            ->assertOk()
            ->assertJson(['status' => 'already_processed']);
    }

    public function test_super_admin_panel_is_restricted_and_can_manage_applications(): void
    {
        $regularUser = User::factory()->create(['is_super_admin' => false]);
        app(OrganizationService::class)->create($regularUser, ['name' => 'Regular Org'], 'starter');

        $this->actingAs($regularUser)->get('/admin')->assertForbidden();

        $admin = User::factory()->create(['is_super_admin' => true]);
        app(OrganizationService::class)->create($admin, ['name' => 'Admin Org'], 'business');

        $this->actingAs($admin)
            ->get('/admin')
            ->assertOk()
            ->assertInertia(fn ($p) => $p->component('Admin/Overview')->has('metrics'));

        $pdfTools = Application::where('key', 'pdf-tools')->firstOrFail();
        $this->actingAs($admin)
            ->put("/admin/applications/{$pdfTools->id}", [
                'status' => 'maintenance',
                'is_visible' => true,
                'sort_order' => 11,
            ])
            ->assertRedirect();

        $this->assertEquals('maintenance', $pdfTools->fresh()->status);
    }

    public function test_api_v1_health_and_authenticated_applications_endpoint(): void
    {
        $this->getJson('/api/v1/health')
            ->assertOk()
            ->assertJson(['status' => 'ok']);

        $user = User::factory()->create();
        app(OrganizationService::class)->create($user, ['name' => 'API Org'], 'professional');

        $token = $user->createToken('test-suite')->plainTextToken;

        $this->withToken($token)
            ->getJson('/api/v1/applications')
            ->assertOk()
            ->assertJsonCount(9, 'active')
            ->assertJsonCount(0, 'upcoming');
    }

    public function test_super_admin_can_configure_encrypted_ai_api_settings(): void
    {
        $regular = User::factory()->create(['is_super_admin' => false]);
        app(OrganizationService::class)->create($regular, ['name' => 'NonAdmin'], 'professional');
        $this->actingAs($regular)->get('/admin/ai-settings')->assertForbidden();

        $admin = User::factory()->create(['is_super_admin' => true]);
        app(OrganizationService::class)->create($admin, ['name' => 'SuperAdminOrg'], 'business');

        $this->actingAs($admin)
            ->put('/admin/ai-settings', [
                'provider' => 'openai',
                'model' => 'gpt-4o-mini',
                'temperature' => 0.3,
                'max_tokens' => 1000,
                'chat_enabled' => true,
                'processing_enabled' => true,
                'openai_api_key' => 'sk-test-supersecret-9876',
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        // Stored encrypted (not plaintext in DB), decrypted via service, masked in Admin UI
        $rawRow = PlatformSetting::where('key', 'ai.openai_api_key')->firstOrFail();
        $this->assertTrue($rawRow->is_encrypted);
        $this->assertNotEquals('sk-test-supersecret-9876', $rawRow->value);

        $settings = app(PlatformSettingsService::class);
        $this->assertEquals('sk-test-supersecret-9876', $settings->aiConfig()['openai_api_key']);
        $this->assertEquals('sk-t••••••••9876', $settings->aiConfigForAdmin()['openai_key_masked']);

        // Disabling AI chat globally stops workspace AI chat replies
        $this->actingAs($admin)->put('/admin/ai-settings', [
            'provider' => 'local',
            'model' => 'boxdocs-nlp-v1',
            'temperature' => 0.2,
            'max_tokens' => 800,
            'chat_enabled' => false,
            'processing_enabled' => true,
        ])->assertRedirect();

        $this->actingAs($admin)
            ->postJson('/ai-chat/message', ['message' => 'Full status'])
            ->assertOk()
            ->assertJsonPath('reply', 'The Workspace AI Assistant is currently disabled by the platform administrator.');
    }

    public function test_deepseek_is_the_default_provider_and_falls_back_to_local_until_a_key_is_saved(): void
    {
        Http::preventStrayRequests();

        $config = app(PlatformSettingsService::class)->aiConfig();
        $this->assertSame('deepseek', $config['provider']);
        $this->assertSame('deepseek-flash', $config['model']);

        $client = app(AiProviderClient::class);
        $this->assertFalse($client->isExternalConfigured());
        $this->assertNull($client->complete('System rules', 'Summarise this'));
        $this->assertSame('boxdocs-local', $client->activeProviderLabel());
    }

    public function test_deepseek_provider_stores_key_encrypted_and_sends_low_cost_requests(): void
    {
        Http::preventStrayRequests();
        Http::fake([
            'api.deepseek.com/*' => Http::response(['choices' => [['message' => ['content' => 'OK']]]]),
        ]);

        $admin = User::factory()->create(['is_super_admin' => true]);
        app(OrganizationService::class)->create($admin, ['name' => 'DeepSeek Org'], 'business');

        $this->actingAs($admin)
            ->put('/admin/ai-settings', [
                'provider' => 'deepseek',
                'model' => 'deepseek-flash',
                'temperature' => 0.2,
                'max_tokens' => 800,
                'chat_enabled' => true,
                'processing_enabled' => true,
                'deepseek_api_key' => 'sk-deepseek-secret-4321',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $rawRow = PlatformSetting::where('key', 'ai.deepseek_api_key')->firstOrFail();
        $this->assertTrue($rawRow->is_encrypted);
        $this->assertNotEquals('sk-deepseek-secret-4321', $rawRow->value);
        $this->assertSame('sk-d••••••••4321', app(PlatformSettingsService::class)->aiConfigForAdmin()['deepseek_key_masked']);

        $client = app(AiProviderClient::class);
        $this->assertSame('OK', $client->complete('System rules', 'Summarise this'));
        $this->assertTrue($client->testConnection()['ok']);

        Http::assertSent(fn (HttpRequest $request) => $request->url() === 'https://api.deepseek.com/chat/completions'
            && $request->hasHeader('Authorization', 'Bearer sk-deepseek-secret-4321')
            && $request['model'] === 'deepseek-flash'
            && $request['thinking'] === ['type' => 'disabled']
            && $request['max_tokens'] === 800
            && $request['messages'][0] === ['role' => 'system', 'content' => 'System rules']);

        Http::assertSent(fn (HttpRequest $request) => $request['max_tokens'] === 16);
        Http::assertSentCount(2);
    }
}
