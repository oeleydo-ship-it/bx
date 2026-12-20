<?php

namespace Tests\Feature;

use App\Core\Models\Plan;
use App\Core\Models\PlanEntitlement;
use App\Core\Services\OrganizationService;
use App\Models\User;
use App\Modules\ClientPortal\Models\Client;
use App\Modules\ClientPortal\Models\DocumentRequest;
use App\Modules\ClientPortal\Models\DocumentRequestTemplate;
use App\Modules\ClientPortal\Services\DocumentRequestService;
use App\Modules\Documents\Models\Document;
use Database\Seeders\ApplicationsSeeder;
use Database\Seeders\ClientPortalTemplatesSeeder;
use Database\Seeders\PlansSeeder;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ClientPortalModuleTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('documents_local');
        Storage::fake('quarantine');
        Notification::fake();

        $this->seed([
            RolesAndPermissionsSeeder::class,
            ApplicationsSeeder::class,
            PlansSeeder::class,
            ClientPortalTemplatesSeeder::class,
        ]);
    }

    public function test_free_plan_is_blocked_from_client_portal_with_upgrade_screen(): void
    {
        $user = User::factory()->create();
        app(OrganizationService::class)->create($user, ['name' => 'Free Org'], 'free');

        $this->actingAs($user)
            ->get('/app/client-portal')
            ->assertStatus(403)
            ->assertInertia(fn ($page) => $page
                ->component('Dashboard/UpgradeRequired')
                ->where('application.key', 'client-portal')
            );
    }

    public function test_full_client_document_collection_review_resubmission_and_documents_integration(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Apex Accounting'], 'professional');

        // 1. Create client
        $this->actingAs($user)->post('/app/client-portal/clients', [
            'name' => 'Desert Tech LLC',
            'type' => 'business',
            'email' => 'ops@deserttech.test',
            'company_name' => 'Desert Tech LLC',
        ])->assertRedirect();

        $client = Client::where('organization_id', $org->id)->firstOrFail();

        // 2. Create document request with 2 mandatory items
        $resp = $this->actingAs($user)->post('/app/client-portal/requests', [
            'client_id' => $client->id,
            'title' => 'Company Onboarding Docs',
            'due_date' => now()->addDays(3)->toDateString(),
            'reminder_enabled' => true,
            'items' => [
                ['name' => 'Trade License', 'is_required' => true],
                ['name' => 'Emirates ID', 'is_required' => true],
            ],
        ]);
        $resp->assertRedirect();

        $flash = session('success');
        preg_match('/\/portal\/([A-Za-z0-9]+)/', $flash, $matches);
        $portalToken = $matches[1];

        $docRequest = DocumentRequest::with('items')->where('organization_id', $org->id)->firstOrFail();
        $item1 = $docRequest->items[0];
        $item2 = $docRequest->items[1];

        // 3. External client opens portal link (no login required)
        $this->get("/portal/{$portalToken}")
            ->assertOk()
            ->assertInertia(fn ($p) => $p->component('Portal/Upload')->where('requiresOtp', false));

        // 4. Client uploads both documents
        $file1 = UploadedFile::fake()->createWithContent('trade_license.txt', 'Trade license content');
        $file2 = UploadedFile::fake()->createWithContent('emirates_id.txt', 'Emirates ID content');

        $this->post("/portal/{$portalToken}/items/{$item1->id}/upload", ['file' => $file1])->assertRedirect();
        $this->post("/portal/{$portalToken}/items/{$item2->id}/upload", ['file' => $file2])->assertRedirect();

        $this->assertEquals('submitted', $docRequest->fresh()->status);

        // Verify cross-app integration: files live ONCE in shared documents table with source = client_portal
        $sharedDocs = Document::where('organization_id', $org->id)->where('source', 'client_portal')->get();
        $this->assertCount(2, $sharedDocs);
        $this->assertNotNull($client->fresh()->documents_folder_id);
        $this->assertEquals($client->fresh()->documents_folder_id, $sharedDocs[0]->folder_id);

        // 5. Reviewer rejects item 1 with notes -> rejected submission history is preserved
        $sub1 = $item1->submissions()->firstOrFail();
        $this->actingAs($user)->post("/app/client-portal/submissions/{$sub1->id}/review", [
            'decision' => 'rejected',
            'notes' => 'Please upload a clearer copy.',
        ])->assertRedirect();

        $this->assertEquals('rejected', $sub1->fresh()->status);
        $this->assertEquals('in_progress', $docRequest->fresh()->status);

        // 6. Client resubmits item 1 -> creates v2 without deleting v1
        $file1v2 = UploadedFile::fake()->createWithContent('trade_license_clear.txt', 'Clear trade license');
        $this->post("/portal/{$portalToken}/items/{$item1->id}/upload", ['file' => $file1v2])->assertRedirect();
        $this->assertCount(2, $item1->submissions()->get());

        // 7. Reviewer approves resubmitted item 1 and item 2 -> request completes!
        $sub1v2 = $item1->submissions()->firstOrFail();
        $sub2 = $item2->submissions()->firstOrFail();

        $this->actingAs($user)->post("/app/client-portal/submissions/{$sub1v2->id}/review", [
            'decision' => 'approved',
        ])->assertRedirect();
        $this->assertEquals('partially_approved', $docRequest->fresh()->status);

        $this->actingAs($user)->post("/app/client-portal/submissions/{$sub2->id}/review", [
            'decision' => 'approved',
        ])->assertRedirect();

        $this->assertEquals('completed', $docRequest->fresh()->status);
        $this->assertNotNull($docRequest->fresh()->completed_at);

        // 8. Completed requests do not receive automated reminders
        $sent = app(DocumentRequestService::class)->processDueReminders();
        $this->assertEquals(0, $sent);
    }

    public function test_automated_reminders_are_idempotent(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Reminder Org'], 'professional');

        $client = Client::create([
            'organization_id' => $org->id,
            'name' => 'Client Remind',
            'type' => 'individual',
            'email' => 'remind@client.test',
            'status' => 'active',
        ]);

        // Due today -> schedule days_offset = 0 triggers today
        app(DocumentRequestService::class)->createRequest($org, $user, $client, [
            'title' => 'Due Today Docs',
            'due_date' => now()->toDateString(),
            'reminder_enabled' => true,
            'items' => [['name' => 'Passport', 'is_required' => true]],
        ]);

        $service = app(DocumentRequestService::class);
        $this->assertEquals(1, $service->processDueReminders());
        // Running a second time on the same day must NOT send a duplicate
        $this->assertEquals(0, $service->processDueReminders());
    }

    public function test_automated_reminders_are_skipped_when_the_plan_excludes_them(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'No Reminder Org'], 'professional');
        PlanEntitlement::where('plan_id', Plan::where('slug', 'professional')->value('id'))
            ->where('entitlement_key', 'portal.reminders')
            ->update(['is_enabled' => false]);

        $client = Client::create([
            'organization_id' => $org->id,
            'name' => 'Client Quiet',
            'type' => 'individual',
            'email' => 'quiet@client.test',
            'status' => 'active',
        ]);
        app(DocumentRequestService::class)->createRequest($org, $user, $client, [
            'title' => 'Due Today Docs',
            'due_date' => now()->toDateString(),
            'reminder_enabled' => true,
            'items' => [['name' => 'Passport', 'is_required' => true]],
        ]);

        $this->assertSame(0, app(DocumentRequestService::class)->processDueReminders());
    }

    public function test_tenant_isolation_prevents_cross_org_client_portal_access(): void
    {
        $orgService = app(OrganizationService::class);
        $userA = User::factory()->create();
        $orgA = $orgService->create($userA, ['name' => 'Firm A'], 'professional');

        $userB = User::factory()->create();
        $orgService->create($userB, ['name' => 'Firm B'], 'professional');

        $clientA = Client::create([
            'organization_id' => $orgA->id,
            'name' => 'Confidential Client',
            'type' => 'business',
            'email' => 'secret@client.test',
            'status' => 'active',
        ]);

        $this->actingAs($userB)
            ->get("/app/client-portal/clients/{$clientA->id}")
            ->assertForbidden();
    }

    public function test_request_list_status_tabs_filter_by_group_and_count_only_this_workspace(): void
    {
        $orgService = app(OrganizationService::class);
        $user = User::factory()->create();
        $org = $orgService->create($user, ['name' => 'Tabs Firm'], 'professional');
        $otherUser = User::factory()->create();
        $otherOrg = $orgService->create($otherUser, ['name' => 'Other Firm'], 'professional');

        $createRequest = function ($organization, User $owner, string $title, string $status): DocumentRequest {
            $client = Client::create([
                'organization_id' => $organization->id,
                'name' => "{$title} Client",
                'type' => 'business',
                'email' => strtolower(str_replace(' ', '', $title)).'@client.test',
                'status' => 'active',
            ]);
            $documentRequest = app(DocumentRequestService::class)->createRequest($organization, $owner, $client, [
                'title' => $title,
                'items' => [['name' => 'Passport', 'is_required' => true]],
            ])['request'];
            $documentRequest->update(['status' => $status]);

            return $documentRequest;
        };

        $createRequest($org, $user, 'Sent Request', DocumentRequest::STATUS_SENT);
        $createRequest($org, $user, 'Submitted Request', DocumentRequest::STATUS_SUBMITTED);
        $createRequest($org, $user, 'Partial Request', DocumentRequest::STATUS_PARTIALLY_APPROVED);
        $createRequest($org, $user, 'Done Request', DocumentRequest::STATUS_COMPLETED);
        $createRequest($otherOrg, $otherUser, 'Foreign Request', DocumentRequest::STATUS_SUBMITTED);

        $this->actingAs($user)
            ->get('/app/client-portal/requests?status=review')
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('ClientPortal/Requests')
                ->has('requests', 2)
                ->where('requests', fn ($rows) => collect($rows)->pluck('title')->sort()->values()->all() === ['Partial Request', 'Submitted Request'])
                ->where('statusCounts.all', 4)
                ->where('statusCounts.open', 1)
                ->where('statusCounts.review', 2)
                ->where('statusCounts.completed', 1)
                ->where('statusCounts.overdue', 0)
            );

        $this->actingAs($user)
            ->get('/app/client-portal/requests?status=completed')
            ->assertInertia(fn ($page) => $page->has('requests', 1)->where('requests.0.title', 'Done Request'));
    }

    public function test_collection_settings_save_branding_layout_and_upload_rules_on_one_page(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Collection Settings'], 'professional');
        $org->update(['settings' => ['client_portal' => ['default_reminder_days' => [-1, 0]]]]);

        $this->actingAs($user)->put('/app/client-portal/collection-settings', [
            'portal_brand_color' => '#123456',
            'portal_theme' => 'card_grid',
            'default_due_days' => 21,
            'max_upload_mb' => 40,
            'require_otp_by_default' => true,
            'allowed_extensions' => ['pdf', 'zip'],
        ])->assertRedirect()->assertSessionHasNoErrors();

        $stored = $org->fresh()->settings['client_portal'];
        $this->assertSame('#123456', $stored['portal_brand_color']);
        $this->assertSame('card_grid', $stored['portal_theme']);
        $this->assertSame(21, $stored['default_due_days']);
        $this->assertSame(['pdf', 'zip'], $stored['allowed_extensions']);
        $this->assertSame([-1, 0], $stored['default_reminder_days']);

        $this->actingAs($user)
            ->get('/app/client-portal/collection-settings')
            ->assertInertia(fn ($page) => $page
                ->component('ClientPortal/CollectionSettings')
                ->where('settings.portal_brand_color', '#123456')
                ->where('settings.portal_theme', 'card_grid')
                ->where('settings.max_upload_mb', 40)
            );

        $this->actingAs($user)
            ->get('/app/client-portal/settings')
            ->assertRedirect('/app/client-portal/collection-settings');
    }

    public function test_collection_settings_reject_an_invalid_brand_colour_and_file_type(): void
    {
        $user = User::factory()->create();
        app(OrganizationService::class)->create($user, ['name' => 'Invalid Settings'], 'professional');

        $this->actingAs($user)
            ->put('/app/client-portal/collection-settings', [
                'portal_brand_color' => 'red;background:url(x)',
                'default_due_days' => 7,
                'max_upload_mb' => 25,
                'require_otp_by_default' => false,
                'allowed_extensions' => ['exe'],
            ])
            ->assertSessionHasErrors(['portal_brand_color', 'allowed_extensions.0']);
    }

    public function test_manual_reminder_toggle_and_custom_template_lifecycle(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Portal Ops'], 'professional');

        // Create and delete custom template
        $this->actingAs($user)->post('/app/client-portal/templates', [
            'name' => 'KYC Pack',
            'default_due_days' => 5,
            'items' => [['name' => 'Passport', 'is_required' => true]],
        ])->assertRedirect();

        $template = DocumentRequestTemplate::where('organization_id', $org->id)->firstOrFail();
        $this->actingAs($user)->delete("/app/client-portal/templates/{$template->id}")->assertRedirect();
        $this->assertDatabaseMissing('document_request_templates', ['id' => $template->id]);

        // Manual reminder & toggle reminders
        $client = Client::create([
            'organization_id' => $org->id,
            'name' => 'Manual Remind Client',
            'type' => 'business',
            'email' => 'manual@client.test',
            'status' => 'active',
        ]);

        $created = app(DocumentRequestService::class)->createRequest($org, $user, $client, [
            'title' => 'Quarterly Audit',
            'items' => [['name' => 'Ledger', 'is_required' => true]],
        ]);
        $req = $created['request'];

        $this->actingAs($user)->post("/app/client-portal/requests/{$req->id}/remind")->assertRedirect();
        $this->assertCount(1, $req->reminderLogs()->get());

        $this->actingAs($user)->post("/app/client-portal/requests/{$req->id}/toggle-reminders")->assertRedirect();
        $this->assertFalse($req->fresh()->reminder_enabled);
    }

    public function test_unified_cross_app_search_and_request_zip_export(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'SearchZip Firm'], 'professional');

        $client = Client::create([
            'organization_id' => $org->id,
            'name' => 'Atlas Ventures',
            'type' => 'business',
            'email' => 'atlas@ventures.test',
            'status' => 'active',
        ]);

        $created = app(DocumentRequestService::class)->createRequest($org, $user, $client, [
            'title' => 'Atlas Compliance Pack',
            'items' => [['name' => 'License', 'is_required' => true]],
        ]);
        $req = $created['request']->load('items');

        $file = UploadedFile::fake()->createWithContent('atlas_license.txt', 'Atlas Trade License');
        app(DocumentRequestService::class)->handleClientUpload($req, $req->items[0], $file);

        // Unified search finds the document, client, and request in one query
        $this->actingAs($user)
            ->get('/search?q=Atlas')
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('Search/Index')
                ->has('results.documents', 1)
                ->has('results.clients', 1)
                ->has('results.requests', 1)
            );

        // ZIP download returns a valid zip binary response
        $zipResp = $this->actingAs($user)->get("/app/client-portal/requests/{$req->id}/download-zip");
        $zipResp->assertOk();
        $this->assertStringContainsString('.zip', (string) $zipResp->headers->get('content-disposition'));
    }
}
