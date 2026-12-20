<?php

namespace Tests\Feature;

use App\Core\Services\PlatformSettingsService;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class AdminControlPanelTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Storage::fake('local');
    }

    public function test_non_superadmin_cannot_access_control_panel_routes(): void
    {
        $user = User::factory()->create(['is_super_admin' => false]);

        $this->actingAs($user)->get('/admin/settings/general')->assertForbidden();
        $this->actingAs($user)->get('/admin/settings/smtp')->assertForbidden();
        $this->actingAs($user)->get('/admin/settings/payment-gateway')->assertForbidden();
        $this->actingAs($user)->get('/admin/logs')->assertForbidden();
        $this->actingAs($user)->get('/admin/system-status')->assertForbidden();
        $this->actingAs($user)->get('/admin/updates')->assertForbidden();
    }

    public function test_superadmin_can_update_general_settings_and_custom_logo(): void
    {
        $admin = User::factory()->create(['is_super_admin' => true]);

        $this->actingAs($admin)
            ->post('/admin/settings/general', [
                'name' => 'BoxDocs Enterprise',
                'tagline' => 'Enterprise Vault',
                'support_email' => 'help@boxdocs.test',
                'timezone' => 'UTC',
                'locale' => 'en',
                'allow_registration' => true,
                'maintenance_mode' => false,
                'logo' => UploadedFile::fake()->image('brand-logo.png', 120, 120),
            ])
            ->assertRedirect();

        $branding = app(PlatformSettingsService::class)->publicBranding();
        $this->assertEquals('BoxDocs Enterprise', $branding['name']);
        $this->assertNotNull($branding['logo_url']);

        $this->actingAs($admin)
            ->get('/admin/settings/general')
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('Admin/GeneralSettings')
                ->where('settings.name', 'BoxDocs Enterprise')
                ->where('platform.name', 'BoxDocs Enterprise'));
    }

    public function test_superadmin_can_configure_smtp_payment_logs_and_system_status(): void
    {
        $admin = User::factory()->create(['is_super_admin' => true]);

        $this->actingAs($admin)->put('/admin/settings/smtp', [
            'mailer' => 'smtp',
            'host' => 'smtp.postmarkapp.com',
            'port' => 587,
            'username' => 'pm-user',
            'password' => 'secret-smtp-pass',
            'encryption' => 'tls',
            'from_address' => 'noreply@boxdocs.test',
            'from_name' => 'BoxDocs',
        ])->assertRedirect();

        $this->assertEquals('secret-smtp-pass', app(PlatformSettingsService::class)->get('smtp.password'));

        $this->actingAs($admin)->put('/admin/settings/payment-gateway', [
            'provider' => 'stripe',
            'mode' => 'sandbox',
            'currency' => 'USD',
            'public_key' => 'pk_test_123',
            'secret_key' => 'sk_test_secret',
            'webhook_secret' => 'whsec_secret',
            'enabled' => true,
        ])->assertRedirect();

        $this->assertEquals('sk_test_secret', app(PlatformSettingsService::class)->get('payment.secret_key'));

        $this->actingAs($admin)->get('/admin/logs')->assertOk()->assertInertia(fn ($p) => $p->component('Admin/Logs'));
        $this->actingAs($admin)->get('/admin/system-status')->assertOk()->assertInertia(fn ($p) => $p->component('Admin/SystemStatus'));
        $this->actingAs($admin)->get('/admin/ai-settings')->assertOk()->assertInertia(fn ($p) => $p->component('Admin/AiSettings'));
    }

    public function test_superadmin_checks_and_installs_update_from_hidden_server_url_without_exposing_it(): void
    {
        $admin = User::factory()->create(['is_super_admin' => true]);
        $hiddenManifestUrl = 'https://secret-release.internal.boxdocuments/manifest.json';
        $hiddenPackageUrl = 'https://secret-release.internal.boxdocuments/boxdocuments-1.2.0.pkg';
        $packageBytes = 'FAKE_UPDATE_ARCHIVE_BINARY_PAYLOAD';
        $sha = hash('sha256', $packageBytes);

        Config::set('app.platform_update_url', $hiddenManifestUrl);
        Config::set('app.version', '1.0.0');

        Http::fake([
            $hiddenManifestUrl => Http::response([
                'version' => '1.2.0',
                'release_date' => '2026-12-15',
                'changelog' => 'Security & Form Builder enhancements',
                'package_url' => $hiddenPackageUrl,
                'checksum_sha256' => $sha,
            ], 200),
            $hiddenPackageUrl => Http::response($packageBytes, 200),
        ]);

        $this->actingAs($admin)->post('/admin/updates/check')->assertRedirect();

        $response = $this->actingAs($admin)->get('/admin/updates')->assertOk();
        $response->assertInertia(fn ($page) => $page
            ->component('Admin/Updates')
            ->where('currentVersion', '1.0.0')
            ->where('isServerConfigured', true)
            ->where('availableUpdate.version', '1.2.0'));

        // Hidden URLs must never appear in the rendered page payload
        $this->assertStringNotContainsString('secret-release.internal.boxdocuments', $response->getContent());

        $this->actingAs($admin)->post('/admin/updates/install')->assertRedirect();

        Storage::disk('local')->assertExists('updates/boxdocuments-1.2.0.pkg');
        $this->assertEquals('1.2.0', app(PlatformSettingsService::class)->get('platform.version'));
    }
}
