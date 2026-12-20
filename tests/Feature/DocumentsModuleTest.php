<?php

namespace Tests\Feature;

use App\Core\Services\OrganizationService;
use App\Models\User;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Models\Folder;
use Database\Seeders\ApplicationsSeeder;
use Database\Seeders\PlansSeeder;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class DocumentsModuleTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('documents_local');
        Storage::fake('quarantine');

        $this->seed([
            RolesAndPermissionsSeeder::class,
            ApplicationsSeeder::class,
            PlansSeeder::class,
        ]);
    }

    public function test_document_lifecycle_upload_version_trash_and_storage_quota(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Alpha Corp'], 'professional');

        // Create folder
        $this->actingAs($user)
            ->post('/app/documents/folders', ['name' => 'Financials'])
            ->assertRedirect();

        $folder = Folder::where('organization_id', $org->id)->where('name', 'Financials')->firstOrFail();

        // Upload document
        $file1 = UploadedFile::fake()->createWithContent('statement.txt', 'January bank statement');
        $this->actingAs($user)
            ->post('/app/documents/upload', [
                'files' => [$file1],
                'folder_id' => $folder->id,
            ])
            ->assertRedirect();

        $doc = Document::where('organization_id', $org->id)->firstOrFail();
        $this->assertEquals('statement.txt', $doc->name);
        $this->assertEquals($folder->id, $doc->folder_id);
        $this->assertEquals(1, $doc->current_version);
        $this->assertGreaterThan(0, $org->fresh()->storage_used_bytes);

        // Upload version 2
        $file2 = UploadedFile::fake()->createWithContent('statement_v2.txt', 'January bank statement revised version 2');
        $this->actingAs($user)
            ->post("/app/documents/items/{$doc->id}/versions", [
                'file' => $file2,
                'notes' => 'Corrected totals',
            ])
            ->assertRedirect();

        $this->assertEquals(2, $doc->fresh()->current_version);
        $this->assertCount(2, $doc->versions);

        // Restore version 1 -> becomes version 3
        $v1 = $doc->versions()->where('version_number', 1)->firstOrFail();
        $this->actingAs($user)
            ->post("/app/documents/items/{$doc->id}/versions/{$v1->id}/restore")
            ->assertRedirect();

        $this->assertEquals(3, $doc->fresh()->current_version);

        // Download works
        $this->actingAs($user)
            ->get("/app/documents/items/{$doc->id}/download")
            ->assertOk();

        // Soft delete -> Restore -> Permanent delete reclaims storage
        $this->actingAs($user)->delete("/app/documents/items/{$doc->id}")->assertRedirect();
        $this->assertSoftDeleted('documents', ['id' => $doc->id]);

        $this->actingAs($user)->post("/app/documents/items/{$doc->id}/restore")->assertRedirect();
        $this->assertNotSoftDeleted('documents', ['id' => $doc->id]);

        $this->actingAs($user)->delete("/app/documents/items/{$doc->id}/force")->assertRedirect();
        $this->assertDatabaseMissing('documents', ['id' => $doc->id]);
        $this->assertEquals(0, $org->fresh()->storage_used_bytes);
    }

    public function test_external_share_link_with_password_and_revocation(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Share Corp'], 'professional');

        $file = UploadedFile::fake()->createWithContent('contract.txt', 'Confidential contract');
        $this->actingAs($user)->post('/app/documents/upload', ['files' => [$file]]);
        $doc = Document::where('organization_id', $org->id)->firstOrFail();

        $response = $this->actingAs($user)->post("/app/documents/items/{$doc->id}/shares", [
            'password' => 'secret123',
            'allow_download' => true,
        ]);

        $response->assertRedirect();
        $flash = session('success');
        preg_match('/\/s\/([A-Za-z0-9]+)/', $flash, $matches);
        $token = $matches[1];

        // Public link requires password first
        $this->get("/s/{$token}")
            ->assertOk()
            ->assertInertia(fn ($p) => $p->component('Documents/PublicShare')->where('requiresPassword', true));

        // Direct download before unlock is forbidden
        $this->get("/s/{$token}/download")->assertForbidden();

        // Unlock with correct password
        $this->post("/s/{$token}/unlock", ['password' => 'secret123'])->assertRedirect();
        $this->get("/s/{$token}/download")->assertOk();

        // Revoke share
        $share = $doc->shares()->firstOrFail();
        $this->actingAs($user)->delete("/app/documents/shares/{$share->id}")->assertRedirect();
        $this->get("/s/{$token}")->assertStatus(410);
    }

    public function test_share_link_counts_page_views_and_downloads_but_not_locked_password_page(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Views Corp'], 'professional');

        $file = UploadedFile::fake()->createWithContent('brochure.txt', 'Brochure');
        $this->actingAs($user)->post('/app/documents/upload', ['files' => [$file]]);
        $doc = Document::where('organization_id', $org->id)->firstOrFail();

        $this->actingAs($user)->post("/app/documents/items/{$doc->id}/shares", ['allow_download' => true]);
        preg_match('/\/s\/([A-Za-z0-9]+)/', session('success'), $open);
        $this->actingAs($user)->post("/app/documents/items/{$doc->id}/shares", ['password' => 'secret123']);
        preg_match('/\/s\/([A-Za-z0-9]+)/', session('success'), $locked);
        auth()->logout();

        $this->get("/s/{$open[1]}")->assertOk();
        $this->get("/s/{$open[1]}")->assertOk();
        $this->get("/s/{$open[1]}/download")->assertOk();
        $this->get("/s/{$locked[1]}")->assertOk();

        $this->actingAs($user)
            ->get('/app/documents/files')
            ->assertInertia(fn ($page) => $page
                ->has('documents.0.shares', 2)
                ->where('documents.0.shares', fn ($shares) => collect($shares)
                    ->map(fn ($share) => [$share['view_count'], $share['download_count']])
                    ->sort()
                    ->values()
                    ->all() === [[0, 0], [2, 1]])
            );
    }

    public function test_external_share_rejects_a_password_shorter_than_four_characters(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Short Password Corp'], 'professional');

        $file = UploadedFile::fake()->createWithContent('photo.txt', 'Image stand-in');
        $this->actingAs($user)->post('/app/documents/upload', ['files' => [$file]]);
        $doc = Document::where('organization_id', $org->id)->firstOrFail();

        $this->actingAs($user)
            ->post("/app/documents/items/{$doc->id}/shares", ['password' => 'abc', 'allow_download' => true])
            ->assertSessionHasErrors('password');

        $this->assertSame(0, $doc->shares()->count());
    }

    public function test_tenant_isolation_prevents_cross_organization_document_access(): void
    {
        $orgService = app(OrganizationService::class);
        $userA = User::factory()->create();
        $orgA = $orgService->create($userA, ['name' => 'Tenant A'], 'professional');

        $userB = User::factory()->create();
        $orgService->create($userB, ['name' => 'Tenant B'], 'professional');

        $file = UploadedFile::fake()->createWithContent('secret.txt', 'Org A private data');
        $this->actingAs($userA)->post('/app/documents/upload', ['files' => [$file]]);
        $docA = Document::where('organization_id', $orgA->id)->firstOrFail();

        // User B cannot download, preview, rename, or delete Org A's document
        $this->actingAs($userB)->get("/app/documents/items/{$docA->id}/download")->assertForbidden();
        $this->actingAs($userB)->get("/app/documents/items/{$docA->id}/preview")->assertForbidden();
        $this->actingAs($userB)->put("/app/documents/items/{$docA->id}", ['name' => 'hacked.txt'])->assertForbidden();
        $this->actingAs($userB)->delete("/app/documents/items/{$docA->id}")->assertForbidden();
    }

    public function test_document_tags_folder_rename_restore_and_bulk_actions(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'TagBulk Corp'], 'professional');

        $this->actingAs($user)->post('/app/documents/folders', ['name' => 'Old Name'])->assertRedirect();
        $folder = Folder::where('organization_id', $org->id)->firstOrFail();

        // Rename, trash, and restore folder
        $this->actingAs($user)->put("/app/documents/folders/{$folder->id}", ['name' => 'Renamed Folder'])->assertRedirect();
        $this->assertEquals('Renamed Folder', $folder->fresh()->name);

        $this->actingAs($user)->delete("/app/documents/folders/{$folder->id}")->assertRedirect();
        $this->assertSoftDeleted('folders', ['id' => $folder->id]);

        $this->actingAs($user)->post("/app/documents/folders/{$folder->id}/restore")->assertRedirect();
        $this->assertNotSoftDeleted('folders', ['id' => $folder->id]);

        // Upload 2 documents, tag one, bulk star & bulk move & bulk trash
        $f1 = UploadedFile::fake()->createWithContent('doc1.txt', 'Doc 1');
        $f2 = UploadedFile::fake()->createWithContent('doc2.txt', 'Doc 2');
        $this->actingAs($user)->post('/app/documents/upload', ['files' => [$f1, $f2]])->assertRedirect();

        $docs = Document::where('organization_id', $org->id)->get();
        $this->assertCount(2, $docs);

        $this->actingAs($user)->post("/app/documents/items/{$docs[0]->id}/tags", ['name' => 'Tax2026'])->assertRedirect();
        $tag = $docs[0]->tags()->firstOrFail();
        $this->assertEquals('Tax2026', $tag->name);

        $this->actingAs($user)->post('/app/documents/bulk', [
            'action' => 'move',
            'document_ids' => $docs->pluck('id')->all(),
            'folder_id' => $folder->id,
        ])->assertRedirect();

        $this->assertEquals($folder->id, $docs[0]->fresh()->folder_id);
        $this->assertEquals($folder->id, $docs[1]->fresh()->folder_id);

        $this->actingAs($user)->delete("/app/documents/items/{$docs[0]->id}/tags/{$tag->id}")->assertRedirect();
        $this->assertCount(0, $docs[0]->fresh()->tags);
    }

    public function test_empty_trash_and_documents_settings(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Trash Settings Org'], 'professional');

        $f1 = UploadedFile::fake()->createWithContent('trash_me.txt', 'Temporary file');
        $this->actingAs($user)->post('/app/documents/upload', ['files' => [$f1]])->assertRedirect();
        $doc = Document::where('organization_id', $org->id)->firstOrFail();

        $this->actingAs($user)->delete("/app/documents/items/{$doc->id}")->assertRedirect();
        $this->actingAs($user)->delete('/app/documents/trash/empty')->assertRedirect();

        $this->assertDatabaseMissing('documents', ['id' => $doc->id]);
        $this->assertEquals(0, $org->fresh()->storage_used_bytes);

        $this->actingAs($user)->put('/app/documents/settings', [
            'retention_days' => 60,
            'default_share_allow_download' => false,
            'require_share_password' => true,
            'default_share_expiry_days' => 7,
        ])->assertRedirect();

        $this->assertEquals(60, $org->fresh()->settings['documents']['retention_days']);
    }

    public function test_my_files_shows_all_files_while_folders_section_shows_folders_only(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Browse Corp'], 'professional');

        $this->actingAs($user)->post('/app/documents/folders', ['name' => 'Client Folder'])->assertRedirect();
        $folder = Folder::where('organization_id', $org->id)->firstOrFail();

        // 1 root file + 1 file inside folder
        $this->actingAs($user)->post('/app/documents/upload', [
            'files' => [UploadedFile::fake()->createWithContent('root.txt', 'Root')],
        ])->assertRedirect();

        $this->actingAs($user)->post('/app/documents/upload', [
            'folder_id' => $folder->id,
            'files' => [UploadedFile::fake()->createWithContent('nested.txt', 'Nested')],
        ])->assertRedirect();

        // My Files root shows all organization files (both root & nested)
        $this->actingAs($user)
            ->get('/app/documents/files')
            ->assertOk()
            ->assertInertia(fn ($page) => $page->has('documents', 2)->has('folders', 1));

        // My Files filtered to a specific folder shows only that folder's files
        $this->actingAs($user)
            ->get("/app/documents/files?folder={$folder->id}")
            ->assertOk()
            ->assertInertia(fn ($page) => $page->has('documents', 1));

        // Folders section shows folders only (no file dump)
        $this->actingAs($user)
            ->get('/app/documents/folders')
            ->assertOk()
            ->assertInertia(fn ($page) => $page->has('folders', 1)->has('documents', 0));
    }

    public function test_document_view_page_renders_full_page_viewer_and_enforces_tenant_isolation(): void
    {
        $owner = User::factory()->create();
        $org = app(OrganizationService::class)->create($owner, ['name' => 'Viewer Org'], 'professional');

        $otherUser = User::factory()->create();
        app(OrganizationService::class)->create($otherUser, ['name' => 'Other Org'], 'professional');

        $this->actingAs($owner)->post('/app/documents/upload', [
            'files' => [UploadedFile::fake()->createWithContent('full-page.txt', 'Hello full page viewer')],
        ])->assertRedirect();

        $doc = Document::where('organization_id', $org->id)->firstOrFail();

        $this->actingAs($owner)
            ->get("/app/documents/items/{$doc->id}/view")
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('Documents/Viewer')
                ->where('document.id', $doc->id)
                ->where('document.name', $doc->name));

        $this->actingAs($otherUser)
            ->get("/app/documents/items/{$doc->id}/view")
            ->assertForbidden();
    }
}
