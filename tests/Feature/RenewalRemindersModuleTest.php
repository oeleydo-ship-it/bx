<?php

namespace Tests\Feature;

use App\Core\Services\OrganizationService;
use App\Models\User;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Models\ExpiryReminder;
use App\Modules\Documents\Models\ExpiryReminderAttachment;
use App\Modules\Documents\Models\ExpiryReminderLog;
use App\Modules\Documents\Models\ExpiryReminderNote;
use Database\Seeders\ApplicationsSeeder;
use Database\Seeders\PlansSeeder;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class RenewalRemindersModuleTest extends TestCase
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

    public function test_renewal_reminders_addon_is_accessible_on_paid_plan_and_gated_on_free_plan(): void
    {
        $paidUser = User::factory()->create();
        app(OrganizationService::class)->create($paidUser, ['name' => 'Paid Firm'], 'professional');

        $this->actingAs($paidUser)
            ->get('/dashboard')
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('Dashboard/Launcher')
                ->where('activeApplications', fn ($apps) => collect($apps)->contains('key', 'renewal-reminders'))
            );

        $this->actingAs($paidUser)
            ->get('/app/renewals')
            ->assertOk()
            ->assertInertia(fn ($page) => $page->component('RenewalReminders/Workspace'));

        $this->actingAs($paidUser)
            ->get('/app/documents/expiries')
            ->assertRedirect('/app/renewals');

        $freeUser = User::factory()->create();
        app(OrganizationService::class)->create($freeUser, ['name' => 'Free Firm'], 'free');

        $this->actingAs($freeUser)
            ->get('/app/renewals')
            ->assertStatus(403)
            ->assertInertia(fn ($page) => $page->component('Dashboard/UpgradeRequired'));
    }

    public function test_renewal_records_when_it_started_and_rejects_a_start_after_expiry(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Since Corp'], 'professional');
        $payload = [
            'title' => 'Figma Organization',
            'reminder_type' => 'saas_subscription',
            'category' => 'subscription_renewal',
            'expires_on' => now()->addMonths(2)->toDateString(),
            'recipient_email' => 'it@since.test',
            'billing_cycle' => 'annual',
        ];

        $this->actingAs($user)
            ->post('/app/renewals', [...$payload, 'started_on' => now()->addMonths(3)->toDateString()])
            ->assertSessionHasErrors('started_on');

        $this->actingAs($user)
            ->post('/app/renewals', [...$payload, 'started_on' => '2023-03-15'])
            ->assertSessionHasNoErrors();

        $reminder = ExpiryReminder::where('organization_id', $org->id)->firstOrFail();
        $this->assertSame('2023-03-15', $reminder->started_on->toDateString());

        $this->actingAs($user)
            ->put("/app/renewals/{$reminder->id}", [...$payload, 'started_on' => ''])
            ->assertSessionHasNoErrors();
        $this->assertNull($reminder->fresh()->started_on);
    }

    public function test_creates_document_expiry_and_saas_subscription_with_accurate_cost_analytics(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Cost Analytics Corp'], 'professional');

        // 1. Document Expiry: $2,400/annual ($200/mo, $2,400/yr) expiring in 15 days
        $this->actingAs($user)
            ->post('/app/renewals', [
                'title' => 'Dubai Commercial Trade License',
                'reminder_type' => 'document',
                'category' => 'license_renewal',
                'vendor_name' => 'Dubai DED',
                'department' => 'Legal',
                'expires_on' => now()->addDays(15)->toDateString(),
                'recipient_email' => 'legal@costcorp.test',
                'amount_dollars' => 2400,
                'currency' => 'USD',
                'billing_cycle' => 'annual',
                'auto_renew' => false,
                'notify_days_before' => [30, 14, 7, 1],
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        // 2. SaaS Subscription: 10 seats * $15/seat = $150/monthly ($150/mo, $1,800/yr) expiring in 20 days
        $this->actingAs($user)
            ->post('/app/renewals', [
                'title' => 'Slack Business+',
                'reminder_type' => 'saas_subscription',
                'category' => 'subscription_renewal',
                'vendor_name' => 'Salesforce / Slack',
                'vendor_url' => 'https://slack.com/billing',
                'department' => 'Engineering',
                'expires_on' => now()->addDays(20)->toDateString(),
                'recipient_email' => 'it@costcorp.test',
                'currency' => 'USD',
                'billing_cycle' => 'monthly',
                'auto_renew' => true,
                'seats_count' => 10,
                'cost_per_seat_dollars' => 15,
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        $this->assertEquals(2, ExpiryReminder::where('organization_id', $org->id)->count());

        $saas = ExpiryReminder::where('organization_id', $org->id)
            ->where('reminder_type', ExpiryReminder::TYPE_SAAS)
            ->firstOrFail();
        $this->assertEquals(15000, $saas->amount_cents);
        $this->assertEquals(10, $saas->seats_count);
        $this->assertEquals(1500, $saas->cost_per_seat_cents);
        $this->assertTrue($saas->auto_renew);

        $this->actingAs($user)
            ->get('/app/renewals')
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('RenewalReminders/Workspace')
                ->where('stats.total', 2)
                ->where('stats.document_count', 1)
                ->where('stats.saas_count', 1)
                ->where('stats.expiring_soon', 2)
                ->where('stats.auto_renew_count', 1)
                ->where('costSummary.monthly_recurring_cents', 35000)
                ->where('costSummary.annualized_total_cents', 420000)
                ->where('costSummary.saas_monthly_cents', 15000)
                ->where('costSummary.saas_annual_cents', 180000)
                ->where('costSummary.documents_monthly_cents', 20000)
                ->where('costSummary.documents_annual_cents', 240000)
                ->where('costSummary.due_30_days_cents', 255000)
            );
    }

    public function test_can_update_notify_renew_dismiss_and_delete_reminder(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Lifecycle Corp'], 'professional');

        $this->actingAs($user)->post('/app/renewals', [
            'title' => 'Figma Organization',
            'reminder_type' => 'saas_subscription',
            'category' => 'saas_software',
            'vendor_name' => 'Figma',
            'expires_on' => now()->addDays(10)->toDateString(),
            'recipient_email' => 'ops@lifecycle.test',
            'amount_dollars' => 540,
            'currency' => 'USD',
            'billing_cycle' => 'annual',
            'auto_renew' => true,
        ])->assertRedirect();

        $reminder = ExpiryReminder::where('organization_id', $org->id)->firstOrFail();

        // Update
        $this->actingAs($user)->put("/app/renewals/{$reminder->id}", [
            'title' => 'Figma Enterprise',
            'reminder_type' => 'saas_subscription',
            'category' => 'saas_software',
            'vendor_name' => 'Figma Inc.',
            'expires_on' => now()->addDays(10)->toDateString(),
            'recipient_email' => 'finance@lifecycle.test',
            'amount_dollars' => 900,
            'currency' => 'USD',
            'billing_cycle' => 'annual',
            'auto_renew' => false,
        ])->assertRedirect();

        $reminder->refresh();
        $this->assertEquals('Figma Enterprise', $reminder->title);
        $this->assertEquals(90000, $reminder->amount_cents);
        $this->assertFalse($reminder->auto_renew);

        // Manual notification
        $this->actingAs($user)
            ->post("/app/renewals/{$reminder->id}/notify")
            ->assertRedirect()
            ->assertSessionHas('success');

        $this->assertEquals(1, ExpiryReminderLog::where('expiry_reminder_id', $reminder->id)->count());
        $this->assertNotNull($reminder->fresh()->last_notified_at);

        // Renew & roll over with updated cost
        $nextYear = now()->addYear()->toDateString();
        $this->actingAs($user)
            ->post("/app/renewals/{$reminder->id}/renew", [
                'next_expires_on' => $nextYear,
                'amount_dollars' => 960,
            ])
            ->assertRedirect();

        $reminder->refresh();
        $this->assertEquals($nextYear, $reminder->expires_on->toDateString());
        $this->assertEquals(96000, $reminder->amount_cents);
        $this->assertEquals('active', $reminder->status);

        // Dismiss & reactivate
        $this->actingAs($user)->post("/app/renewals/{$reminder->id}/dismiss")->assertRedirect();
        $this->assertEquals('dismissed', $reminder->fresh()->status);

        $this->actingAs($user)->post("/app/renewals/{$reminder->id}/dismiss")->assertRedirect();
        $this->assertEquals('active', $reminder->fresh()->status);

        // Delete
        $this->actingAs($user)->delete("/app/renewals/{$reminder->id}")->assertRedirect();
        $this->assertNull(ExpiryReminder::find($reminder->id));
    }

    public function test_cross_organization_access_is_forbidden(): void
    {
        $userA = User::factory()->create();
        $orgA = app(OrganizationService::class)->create($userA, ['name' => 'Org A'], 'professional');

        $userB = User::factory()->create();
        app(OrganizationService::class)->create($userB, ['name' => 'Org B'], 'professional');

        $reminder = ExpiryReminder::create([
            'organization_id' => $orgA->id,
            'created_by' => $userA->id,
            'title' => 'Org A AWS Account',
            'reminder_type' => ExpiryReminder::TYPE_SAAS,
            'category' => 'cloud_infrastructure',
            'expires_on' => now()->addDays(15)->toDateString(),
            'recipient_email' => 'aws@orga.test',
            'status' => 'active',
            'amount_cents' => 100000,
            'billing_cycle' => 'monthly',
        ]);

        $this->actingAs($userB)->get("/app/renewals/{$reminder->id}")->assertForbidden();
        $this->actingAs($userB)->patch("/app/renewals/{$reminder->id}/status", ['status' => 'in_progress'])->assertForbidden();
        $this->actingAs($userB)->put("/app/renewals/{$reminder->id}/checklist", ['checklist' => []])->assertForbidden();
        $this->actingAs($userB)->post("/app/renewals/{$reminder->id}/notes", ['content' => 'Intruder'])->assertForbidden();
        $this->actingAs($userB)->post("/app/renewals/{$reminder->id}/notify")->assertForbidden();
        $this->actingAs($userB)->post("/app/renewals/{$reminder->id}/renew")->assertForbidden();
        $this->actingAs($userB)->post("/app/renewals/{$reminder->id}/dismiss")->assertForbidden();
        $this->actingAs($userB)->delete("/app/renewals/{$reminder->id}")->assertForbidden();
    }

    public function test_single_view_supports_workflow_status_notes_and_checklist(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Single View Corp'], 'professional');

        $this->actingAs($user)
            ->get('/app/renewals/create?type=document')
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('RenewalReminders/Create')
                ->where('initialType', 'document')
            );

        $initialFile = UploadedFile::fake()->createWithContent('dubai-trade-license-2026.txt', 'Trade License Content');

        $expiresOn = now()->addDays(25)->toDateString();
        $this->actingAs($user)
            ->post('/app/renewals', [
                'title' => 'Dubai Trade License 2026',
                'reminder_type' => 'document',
                'category' => 'license_renewal',
                'status' => 'in_progress',
                'priority' => 'high',
                'assigned_to' => $user->id,
                'vendor_name' => 'Dubai DED',
                'department' => 'Legal',
                'reference_number' => 'CN-2026-8841',
                'notice_period_days' => 30,
                'expires_on' => $expiresOn,
                'recipient_email' => 'legal@singleview.test',
                'amount_dollars' => 1440,
                'currency' => 'AED',
                'billing_cycle' => 'annual',
                'notes' => 'Verify Ejari certificate before paying voucher.',
                'file' => $initialFile,
            ])
            ->assertRedirect();

        $reminder = ExpiryReminder::where('organization_id', $org->id)->firstOrFail();
        $this->assertEquals('in_progress', $reminder->status);
        $this->assertEquals('high', $reminder->priority);
        $this->assertEquals($user->id, $reminder->assigned_to);
        $this->assertEquals('CN-2026-8841', $reminder->reference_number);
        $this->assertEquals(30, $reminder->notice_period_days);
        $this->assertNotNull($reminder->document_id);

        // Single view renders full details, attached file, and initial timeline note
        $this->actingAs($user)
            ->get("/app/renewals/{$reminder->id}")
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('RenewalReminders/Show')
                ->where('reminder.id', $reminder->id)
                ->where('reminder.status', 'in_progress')
                ->where('reminder.priority', 'high')
                ->where('reminder.reference_number', 'CN-2026-8841')
                ->where('reminder.attachments_count', 1)
                ->has('reminder.files', 1)
                ->has('reminder.note_entries', 1)
            );

        // Invalid workflow status fails validation
        $this->actingAs($user)
            ->patch("/app/renewals/{$reminder->id}/status", [
                'status' => 'not_a_valid_status',
            ])
            ->assertSessionHasErrors(['status']);

        // Update workflow status & priority with comment
        $this->actingAs($user)
            ->patch("/app/renewals/{$reminder->id}/status", [
                'status' => 'pending_approval',
                'priority' => 'critical',
                'assigned_to' => $user->id,
                'comment' => 'Submitted payment voucher #44821 to finance.',
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        $reminder->refresh();
        $this->assertEquals('pending_approval', $reminder->status);
        $this->assertEquals('critical', $reminder->priority);

        // Add & delete a manual note on the timeline
        $this->actingAs($user)
            ->post("/app/renewals/{$reminder->id}/notes", [
                'content' => 'Confirmed DED fee remains AED 1,440.',
            ])
            ->assertRedirect();

        $manualNote = ExpiryReminderNote::where('expiry_reminder_id', $reminder->id)
            ->where('entry_type', 'note')
            ->firstOrFail();
        $this->assertEquals('Confirmed DED fee remains AED 1,440.', $manualNote->content);

        // Update checklist items
        $this->actingAs($user)
            ->put("/app/renewals/{$reminder->id}/checklist", [
                'checklist' => [
                    ['id' => 'step-1', 'title' => 'Obtain Ejari copy', 'completed' => true, 'completed_at' => null],
                    ['id' => 'step-2', 'title' => 'Pay DED voucher', 'completed' => false, 'completed_at' => null],
                ],
            ])
            ->assertRedirect();

        $reminder->refresh();
        $this->assertCount(2, $reminder->checklist);
        $this->assertTrue($reminder->checklist[0]['completed']);
        $this->assertNotNull($reminder->checklist[0]['completed_at']);
        $this->assertFalse($reminder->checklist[1]['completed']);

        // Delete manual note
        $this->actingAs($user)
            ->delete("/app/renewals/{$reminder->id}/notes/{$manualNote->id}")
            ->assertRedirect();
        $this->assertNull(ExpiryReminderNote::find($manualNote->id));
    }

    public function test_can_upload_link_set_primary_preview_download_and_detach_renewal_documents(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Docs Renewal Corp'], 'professional');

        $reminder = ExpiryReminder::create([
            'organization_id' => $org->id,
            'created_by' => $user->id,
            'title' => 'Office Lease Agreement',
            'reminder_type' => ExpiryReminder::TYPE_DOCUMENT,
            'category' => 'contract_renewal',
            'expires_on' => now()->addDays(20)->toDateString(),
            'recipient_email' => 'ops@docsrenewal.test',
            'status' => 'active',
        ]);

        // 1. Upload file directly to renewal (becomes primary automatically when none set)
        $quoteFile = UploadedFile::fake()->createWithContent('lease-quote-2027.txt', 'Renewal quote terms');
        $this->actingAs($user)
            ->post("/app/renewals/{$reminder->id}/documents", [
                'file' => $quoteFile,
                'role' => 'renewal_quote',
                'label' => 'Landlord 2027 Quote',
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        $reminder->refresh();
        $firstDocId = $reminder->document_id;
        $this->assertNotNull($firstDocId);

        // 2. Upload a workspace document and link it to the renewal
        $this->actingAs($user)
            ->post('/app/documents/upload', [
                'files' => [UploadedFile::fake()->createWithContent('payment-receipt.txt', 'Paid in full')],
            ])
            ->assertRedirect();

        $workspaceDoc = Document::where('organization_id', $org->id)
            ->where('name', 'payment-receipt.txt')
            ->firstOrFail();

        $this->actingAs($user)
            ->post("/app/renewals/{$reminder->id}/documents", [
                'document_id' => $workspaceDoc->id,
                'role' => 'payment_receipt',
                'label' => 'Wire Transfer Receipt',
                'set_as_primary' => false,
            ])
            ->assertRedirect();

        $this->assertEquals(2, ExpiryReminderAttachment::where('expiry_reminder_id', $reminder->id)->count());
        $this->assertEquals($firstDocId, $reminder->fresh()->document_id);

        // 3. Set second document as primary
        $this->actingAs($user)
            ->post("/app/renewals/{$reminder->id}/documents/{$workspaceDoc->id}/primary")
            ->assertRedirect();
        $this->assertEquals($workspaceDoc->id, $reminder->fresh()->document_id);

        // 4. Preview & download attached document
        $this->actingAs($user)
            ->get("/app/renewals/{$reminder->id}/documents/{$workspaceDoc->id}/preview")
            ->assertOk();

        $this->actingAs($user)
            ->get("/app/renewals/{$reminder->id}/documents/{$workspaceDoc->id}/download")
            ->assertOk();

        // 5. Complete renewal inline with renewed certificate upload & rollover
        $nextExpiry = now()->addYear()->toDateString();
        $renewedCert = UploadedFile::fake()->createWithContent('signed-lease-2027.txt', 'Signed Lease 2027');
        $this->actingAs($user)
            ->post("/app/renewals/{$reminder->id}/renew", [
                'next_expires_on' => $nextExpiry,
                'amount_dollars' => 18500,
                'renewal_note' => 'Executed 2027 lease renewal.',
                'file' => $renewedCert,
            ])
            ->assertRedirect();

        $reminder->refresh();
        $this->assertEquals($nextExpiry, $reminder->expires_on->toDateString());
        $this->assertEquals(1850000, $reminder->amount_cents);
        $this->assertNotEquals($workspaceDoc->id, $reminder->document_id);
        $this->assertEquals(3, ExpiryReminderAttachment::where('expiry_reminder_id', $reminder->id)->count());

        // 6. Detach current primary document falls back to remaining attached document
        $currentPrimaryId = $reminder->document_id;
        $this->actingAs($user)
            ->delete("/app/renewals/{$reminder->id}/documents/{$currentPrimaryId}")
            ->assertRedirect();

        $reminder->refresh();
        $this->assertNotNull($reminder->document_id);
        $this->assertNotEquals($currentPrimaryId, $reminder->document_id);
        $this->assertEquals(2, ExpiryReminderAttachment::where('expiry_reminder_id', $reminder->id)->count());
    }
}
