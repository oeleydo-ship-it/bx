<?php

namespace Tests\Feature;

use App\Core\Services\OrganizationService;
use App\Models\User;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Services\CollaboraWopiService;
use Database\Seeders\ApplicationsSeeder;
use Database\Seeders\PlansSeeder;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class CollaboraWopiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('documents_local');
        Storage::fake('quarantine');
        Cache::forget('collabora_discovery_map');

        $this->seed([
            RolesAndPermissionsSeeder::class,
            ApplicationsSeeder::class,
            PlansSeeder::class,
        ]);

        Http::fake([
            '*/hosting/discovery' => Http::response(
                '<?xml version="1.0" encoding="UTF-8"?>
                <wopi-discovery>
                    <net-zone name="external-http">
                        <app name="application/vnd.openxmlformats-officedocument.wordprocessingml.document">
                            <action ext="docx" name="view" urlsrc="http://localhost:9980/browser/dist/cool.html?"/>
                            <action ext="docx" name="edit" urlsrc="http://localhost:9980/browser/dist/cool.html?"/>
                        </app>
                        <app name="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
                            <action ext="xlsx" name="view" urlsrc="http://localhost:9980/browser/dist/cool.html?"/>
                            <action ext="xlsx" name="edit" urlsrc="http://localhost:9980/browser/dist/cool.html?"/>
                        </app>
                        <app name="application/vnd.openxmlformats-officedocument.presentationml.presentation">
                            <action ext="pptx" name="view" urlsrc="http://localhost:9980/browser/dist/cool.html?"/>
                            <action ext="pptx" name="edit" urlsrc="http://localhost:9980/browser/dist/cool.html?"/>
                        </app>
                    </net-zone>
                </wopi-discovery>',
                200,
                ['Content-Type' => 'application/xml']
            ),
        ]);
    }

    public function test_office_viewer_launches_for_word_excel_powerpoint_and_rejects_non_office_or_other_tenants(): void
    {
        $owner = User::factory()->create();
        $org = app(OrganizationService::class)->create($owner, ['name' => 'Alpha Corp'], 'professional');

        $otherUser = User::factory()->create();
        app(OrganizationService::class)->create($otherUser, ['name' => 'Beta Corp'], 'professional');

        $xlsx = UploadedFile::fake()->createWithContent('budget.xlsx', "PK\x03\x04fake-xlsx-content");
        $txt = UploadedFile::fake()->createWithContent('notes.txt', 'Plain text file');

        $this->actingAs($owner)
            ->post('/app/documents/upload', ['files' => [$xlsx, $txt]])
            ->assertRedirect();

        $excelDoc = Document::where('organization_id', $org->id)->where('extension', 'xlsx')->firstOrFail();
        $txtDoc = Document::where('organization_id', $org->id)->where('extension', 'txt')->firstOrFail();

        // Dedicated Collabora Office viewer renders with reachable discovery config
        $this->actingAs($owner)
            ->get("/app/documents/items/{$excelDoc->id}/office?mode=edit")
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Documents/OfficeViewer')
                ->where('document.id', $excelDoc->id)
                ->where('collabora.reachable', true)
                ->where('collabora.mode', 'edit')
                ->where('collabora.can_write', true)
                ->has('collabora.access_token')
            );

        // Standard document view page also includes Collabora config for Office files
        $this->actingAs($owner)
            ->get("/app/documents/items/{$excelDoc->id}/view")
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Documents/Viewer')
                ->where('document.is_office', true)
                ->where('collabora.reachable', true)
                ->where('collabora.mode', 'view')
            );

        // Non-office file returns 400 on /office endpoint
        $this->actingAs($owner)
            ->get("/app/documents/items/{$txtDoc->id}/office")
            ->assertStatus(400);

        // Cross-tenant access is blocked
        $this->actingAs($otherUser)
            ->get("/app/documents/items/{$excelDoc->id}/office")
            ->assertForbidden();
    }

    public function test_wopi_check_file_info_get_file_and_put_file_versioning(): void
    {
        $owner = User::factory()->create();
        $org = app(OrganizationService::class)->create($owner, ['name' => 'Alpha Corp'], 'professional');

        $docx = UploadedFile::fake()->createWithContent('proposal.docx', "PK\x03\x04initial-docx-bytes");
        $this->actingAs($owner)
            ->post('/app/documents/upload', ['files' => [$docx]])
            ->assertRedirect();

        $doc = Document::where('organization_id', $org->id)->where('extension', 'docx')->firstOrFail();
        $wopi = app(CollaboraWopiService::class);

        // Missing or invalid token returns 401
        $this->getJson("/wopi/files/{$doc->id}")->assertUnauthorized();
        $this->getJson("/wopi/files/{$doc->id}?access_token=invalid-token")->assertUnauthorized();

        // View-only token can CheckFileInfo and GetFile, but cannot PutFile
        $viewToken = $wopi->issueToken($doc, $owner, false)['token'];

        $this->getJson("/wopi/files/{$doc->id}?access_token={$viewToken}")
            ->assertOk()
            ->assertJson([
                'BaseFileName' => 'proposal.docx',
                'UserCanWrite' => false,
                'SupportsUpdate' => true,
                'Version' => '1',
            ]);

        $getResponse = $this->get("/wopi/files/{$doc->id}/contents?access_token={$viewToken}");
        $getResponse->assertOk();
        $this->assertSame("PK\x03\x04initial-docx-bytes", $getResponse->streamedContent());

        $this->call(
            'POST',
            "/wopi/files/{$doc->id}/contents?access_token={$viewToken}",
            [],
            [],
            [],
            ['CONTENT_TYPE' => 'application/octet-stream'],
            "PK\x03\x04unauthorized-edit"
        )->assertForbidden();

        // Edit token can PutFile and creates a new DocumentVersion
        $editToken = $wopi->issueToken($doc, $owner, true)['token'];
        $updatedBytes = "PK\x03\x04updated-docx-bytes-from-collabora";

        $this->call(
            'POST',
            "/wopi/files/{$doc->id}/contents?access_token={$editToken}",
            [],
            [],
            [],
            ['CONTENT_TYPE' => 'application/octet-stream'],
            $updatedBytes
        )
            ->assertOk()
            ->assertJsonStructure(['LastModifiedTime', 'Version'])
            ->assertJson([
                'Version' => '2',
            ]);

        $doc->refresh();
        $this->assertSame(2, $doc->current_version);
        $this->assertCount(2, $doc->versions);
    }
}
