<?php

namespace Tests\Feature;

use App\Core\Models\Organization;
use App\Core\Models\OrganizationMember;
use App\Core\Models\Role;
use App\Core\Services\OrganizationService;
use App\Models\User;
use App\Modules\ClientPortal\Models\Client;
use App\Modules\ClientPortal\Models\DocumentRequest;
use Database\Seeders\ApplicationsSeeder;
use Database\Seeders\PlansSeeder;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\Fluent\AssertableJson;
use Inertia\Testing\AssertableInertia;
use setasign\Fpdi\Fpdi;
use Tests\TestCase;

class HomeDashboardTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        Storage::fake('documents_local');
        Storage::fake('quarantine');

        $this->seed([
            RolesAndPermissionsSeeder::class,
            ApplicationsSeeder::class,
            PlansSeeder::class,
        ]);
    }

    public function test_needs_attention_counts_each_queue_and_links_to_it(): void
    {
        $owner = User::factory()->create();
        $organization = app(OrganizationService::class)->create($owner, ['name' => 'Busy Firm'], 'professional');

        $this->createRequestWithOneUploadedItem($owner, $organization);
        $this->sendSignatureRequest($owner);
        $this->createRenewal($owner, 'Trade License', now()->addDays(10));
        $this->createRenewal($owner, 'Office Lease', now()->addDays(90));
        $this->createRenewal($owner, 'Old Insurance', now()->subDays(3));

        $this->actingAs($owner)
            ->get('/dashboard')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('Dashboard/Launcher')
                ->has('needsAttention', 4)
                ->where('needsAttention', fn ($queues) => collect($queues)->mapWithKeys(fn ($queue) => [
                    $queue['key'] => [$queue['count'], $queue['href']],
                ])->all() === [
                    'pending_reviews' => [1, '/app/client-portal/pending-reviews'],
                    'awaiting_signature' => [1, '/app/digital-signatures?status=pending'],
                    'document_requests' => [1, '/app/client-portal/requests'],
                    'expiring_soon' => [1, '/app/renewals?status=expiring_soon'],
                ])
            );
    }

    public function test_needs_attention_is_empty_when_only_another_organization_has_pending_work(): void
    {
        $busyOwner = User::factory()->create();
        app(OrganizationService::class)->create($busyOwner, ['name' => 'Busy Firm'], 'professional');
        $this->sendSignatureRequest($busyOwner);
        $this->createRenewal($busyOwner, 'Trade License', now()->addDays(5));

        $quietOwner = User::factory()->create();
        app(OrganizationService::class)->create($quietOwner, ['name' => 'Quiet Firm'], 'professional');

        $this->actingAs($quietOwner)
            ->get('/dashboard')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('needsAttention', 4)
                ->where('needsAttention', fn ($queues) => collect($queues)->sum('count') === 0)
            );
    }

    public function test_quick_actions_only_open_existing_flows(): void
    {
        $owner = User::factory()->create();
        app(OrganizationService::class)->create($owner, ['name' => 'Busy Firm'], 'professional');

        $this->actingAs($owner)
            ->get('/dashboard')
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('quickActions', 3)
                ->has('quickActions.0', fn (AssertableJson $action) => $action
                    ->where('key', 'upload')
                    ->where('href', '/app/documents/files?upload=1')
                    ->etc())
                ->has('quickActions.1', fn (AssertableJson $action) => $action
                    ->where('key', 'document_request')
                    ->where('href', '/app/client-portal/requests?new=1')
                    ->etc())
                ->has('quickActions.2', fn (AssertableJson $action) => $action
                    ->where('key', 'signature_request')
                    ->where('href', '/app/digital-signatures/create')
                    ->etc())
            );

        $this->actingAs($owner)->get('/app/documents/files?upload=1')->assertOk();
        $this->actingAs($owner)->get('/app/client-portal/requests?new=1')->assertOk();
        $this->actingAs($owner)->get('/app/digital-signatures/create')->assertOk();
        $this->assertSame(0, DocumentRequest::count());
    }

    public function test_viewer_does_not_get_actions_their_role_cannot_perform(): void
    {
        $owner = User::factory()->create();
        $organization = app(OrganizationService::class)->create($owner, ['name' => 'Busy Firm'], 'professional');
        $viewer = User::factory()->create(['current_organization_id' => $organization->id]);
        OrganizationMember::create([
            'organization_id' => $organization->id,
            'user_id' => $viewer->id,
            'role_id' => Role::where('slug', 'viewer')->value('id'),
            'joined_at' => now(),
        ]);

        $this->actingAs($viewer)
            ->get('/dashboard')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('quickActions', fn ($actions) => collect($actions)->isEmpty())
                ->where('needsAttention', fn ($queues) => collect($queues)->pluck('key')->all() === [
                    'pending_reviews', 'awaiting_signature', 'document_requests', 'expiring_soon',
                ])
            );
    }

    public function test_free_plan_hides_queues_and_actions_for_apps_it_does_not_include(): void
    {
        $owner = User::factory()->create();
        app(OrganizationService::class)->create($owner, ['name' => 'Free Firm'], 'free');

        $this->actingAs($owner)
            ->get('/dashboard')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('needsAttention', 0)
                ->where('quickActions', fn ($actions) => collect($actions)->pluck('key')->all() === ['upload'])
            );
    }

    private function createRequestWithOneUploadedItem(User $owner, Organization $organization): void
    {
        $this->actingAs($owner)->post('/app/client-portal/clients', [
            'name' => 'Desert Tech LLC',
            'type' => 'business',
            'email' => 'ops@deserttech.test',
            'company_name' => 'Desert Tech LLC',
        ])->assertRedirect();

        $this->actingAs($owner)->post('/app/client-portal/requests', [
            'client_id' => Client::where('organization_id', $organization->id)->value('id'),
            'title' => 'Company Onboarding Docs',
            'due_date' => now()->addDays(3)->toDateString(),
            'items' => [
                ['name' => 'Trade License', 'is_required' => true],
                ['name' => 'Emirates ID', 'is_required' => true],
            ],
        ])->assertRedirect();

        preg_match('/\/portal\/([A-Za-z0-9]+)/', (string) session('success'), $matches);
        $item = DocumentRequest::with('items')->where('organization_id', $organization->id)->firstOrFail()->items[0];

        $this->post("/portal/{$matches[1]}/items/{$item->id}/upload", [
            'file' => UploadedFile::fake()->createWithContent('trade_license.txt', 'Trade license content'),
        ])->assertRedirect();
    }

    private function sendSignatureRequest(User $owner): void
    {
        $pdf = new Fpdi;
        $pdf->AddPage();
        $pdf->SetFont('Helvetica', '', 12);
        $pdf->Cell(0, 10, 'Service agreement');

        $this->actingAs($owner)->post('/app/digital-signatures', [
            'file' => UploadedFile::fake()->createWithContent('contract.pdf', $pdf->Output('S')),
            'title' => 'Service Contract',
            'signers' => [['name' => 'Alice Signer', 'email' => 'alice@client.test', 'role' => 'Director']],
        ])->assertRedirect(route('digital-signatures.index'));
    }

    private function createRenewal(User $owner, string $title, \DateTimeInterface $expiresOn): void
    {
        $this->actingAs($owner)->post('/app/renewals', [
            'title' => $title,
            'reminder_type' => 'document',
            'category' => 'license_renewal',
            'expires_on' => $expiresOn->format('Y-m-d'),
            'recipient_email' => 'legal@busyfirm.test',
        ])->assertRedirect();
    }
}
