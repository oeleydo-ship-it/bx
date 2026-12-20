<?php

namespace Tests\Feature;

use App\Core\Models\PlatformSetting;
use App\Core\Services\OrganizationService;
use App\Models\User;
use App\Modules\Documents\Services\DocumentService;
use App\Shared\Storage\WorkspaceStorage;
use Aws\MockHandler;
use Aws\Result;
use Database\Seeders\ApplicationsSeeder;
use Database\Seeders\PlansSeeder;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use RuntimeException;
use Tests\TestCase;

class WorkspaceStorageTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('documents_local');
        Storage::fake('quarantine');
        $this->seed([RolesAndPermissionsSeeder::class, ApplicationsSeeder::class, PlansSeeder::class]);
    }

    public function test_only_superadmins_can_manage_storage(): void
    {
        $user = User::factory()->create(['is_super_admin' => false]);
        $this->actingAs($user)->get('/admin/settings/storage')->assertForbidden();
        $this->post('/admin/settings/storage/profiles')->assertForbidden();
        $this->put('/admin/settings/storage')->assertForbidden();
    }

    public function test_profile_is_encrypted_and_files_remain_readable_after_switching(): void
    {
        $admin = User::factory()->create(['is_super_admin' => true]);
        $owner = User::factory()->create();
        $org = app(OrganizationService::class)->create($owner, ['name' => 'Test'], 'professional');
        $plan = $org->currentPlan();
        $storage = app(WorkspaceStorage::class);
        $documents = app(DocumentService::class);
        $this->actingAs($admin)->post('/admin/settings/storage/profiles', [
            'provider' => 'r2', 'bucket' => 'private-files', 'endpoint' => 'https://sample.r2.cloudflarestorage.com',
            'access_key' => 'test-access', 'secret_key' => 'test-secret', 'path_style' => true,
        ])->assertSessionHasNoErrors()->assertSessionHas('success');
        $name = array_key_first($storage->labels());
        Storage::fake($name);
        $this->assertStringNotContainsString('test-secret', PlatformSetting::where('key', 'storage.profile.'.$name)->firstOrFail()->value);
        $this->get('/admin/settings/storage')->assertOk()->assertDontSee('test-secret')->assertDontSee('test-access');
        $this->put('/admin/settings/storage', ['profile' => $name, 'default' => 'external'])->assertSessionHas('success');
        $this->assertSame('documents_local', $storage->destination($org));
        $this->put("/admin/plans/{$plan->id}/storage", ['storage_limit_gb' => 2, 'external' => true])->assertSessionHas('success');
        $this->assertSame(2147483648, $org->storageLimitBytes());
        $doc = $documents->upload($org, $owner, UploadedFile::fake()->createWithContent('first.txt', 'First document'));
        $this->assertSame($name, $doc->storage_disk);
        $this->assertSame('auto', config("filesystems.disks.{$name}.region"));
        Storage::disk($name)->assertExists($doc->storage_path);
        $this->actingAs($owner)->put('/app/documents/settings', [
            'storage_mode' => 'local', 'retention_days' => 30, 'require_share_password' => false,
            'default_share_allow_download' => true,
        ])->assertSessionHas('success');
        $copy = $documents->duplicate($doc->fresh(), $owner);
        $this->assertSame('documents_local', $copy->storage_disk);
        $this->assertSame('First document', Storage::disk('documents_local')->get($copy->storage_path));
        $this->assertSame('First document', $storage->disk($name)->get($doc->storage_path));
        $documents->restoreVersion($doc, $doc->versions()->firstOrFail(), $owner);
        $this->get('/app/documents/storage')->assertOk()->assertInertia(fn ($page) => $page
            ->component('Documents/Storage')
            ->where('activeStorage', 'Local')
            ->where('localBytes', strlen('First document'))
            ->where('externalBytes', strlen('First document'))
        );
    }

    public function test_provider_adapters_use_private_bucket_writes_without_sending_live_requests(): void
    {
        $admin = User::factory()->create(['is_super_admin' => true]);
        $this->actingAs($admin);
        $storage = app(WorkspaceStorage::class);
        foreach (['aws' => null, 'wasabi' => 'https://s3.us-east-1.wasabisys.com', 'r2' => 'https://sample.r2.cloudflarestorage.com', 's3' => 'https://objects.example.test'] as $provider => $endpoint) {
            $existing = $storage->labels();
            $this->post('/admin/settings/storage/profiles', [
                'provider' => $provider, 'bucket' => 'private-documents', 'region' => 'us-east-1',
                'endpoint' => $provider === 'wasabi' ? null : $endpoint, 'access_key' => 'example-access',
                'secret_key' => 'example-secret', 'path_style' => true,
            ])->assertSessionHasNoErrors()->assertSessionHas('success');
            $name = array_key_first(array_diff_key($storage->labels(), $existing));
            $disk = $storage->disk($name);
            $this->assertSame($endpoint, config("filesystems.disks.{$name}.endpoint"));
            $mock = new MockHandler([new Result(['ETag' => 'example'])]);
            $disk->getClient()->getHandlerList()->setHandler($mock);
            $this->assertTrue($disk->put('sample.txt', 'Test data'));
            $this->assertFalse($mock->getLastRequest()->hasHeader('x-amz-acl'));
            $this->assertSame('private-documents', $mock->getLastCommand()['Bucket']);
        }
    }

    public function test_stale_workspace_cannot_bypass_quota_or_leave_an_orphan(): void
    {
        $owner = User::factory()->create();
        $org = app(OrganizationService::class)->create($owner, ['name' => 'Quota'], 'free');
        $org->fresh()->update(['storage_used_bytes' => $org->storageLimitBytes() - 2]);
        try {
            app(DocumentService::class)->upload($org, $owner, UploadedFile::fake()->createWithContent('too-big.txt', 'exceeds quota'));
            $this->fail('Over-quota upload was accepted');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('quota', $exception->getMessage());
        }
        $this->assertSame([], Storage::disk('documents_local')->allFiles());
        $this->assertSame([], Storage::disk('quarantine')->allFiles());
        $this->assertDatabaseCount('documents', 0);
    }
}
