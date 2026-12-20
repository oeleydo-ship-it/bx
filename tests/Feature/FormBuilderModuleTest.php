<?php

namespace Tests\Feature;

use App\Core\Services\OrganizationService;
use App\Models\User;
use App\Modules\ClientPortal\Models\Client;
use App\Modules\ClientPortal\Models\DocumentRequest;
use App\Modules\ClientPortal\Notifications\PortalEventNotification;
use App\Modules\ClientPortal\Services\DocumentRequestService;
use App\Modules\Documents\Models\Document;
use App\Modules\FormBuilder\Models\PortalForm;
use App\Modules\FormBuilder\Models\PortalFormSubmission;
use Database\Seeders\ApplicationsSeeder;
use Database\Seeders\PlansSeeder;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class FormBuilderModuleTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('documents_local');
        Storage::fake('quarantine');
        $this->seed(RolesAndPermissionsSeeder::class);
        $this->seed(ApplicationsSeeder::class);
        $this->seed(PlansSeeder::class);
    }

    public function test_can_create_update_duplicate_and_isolate_forms(): void
    {
        $owner = User::factory()->create();
        $org = app(OrganizationService::class)->create($owner, ['name' => 'Form Studio'], 'professional');

        $otherUser = User::factory()->create();
        app(OrganizationService::class)->create($otherUser, ['name' => 'Other Studio'], 'professional');

        $this->actingAs($owner)->post('/app/forms', [
            'name' => 'Client KYC & Upload Form',
            'description' => 'Collect KYC details and passport scan.',
            'status' => 'published',
            'submit_button_label' => 'Submit KYC',
            'fields' => [
                [
                    'field_key' => 'legal_name',
                    'type' => 'text',
                    'label' => 'Legal Name',
                    'placeholder' => 'Acme LLC',
                    'is_required' => true,
                    'width' => 'half',
                    'validation_rules' => ['min_length' => 2, 'max_length' => 120],
                ],
                [
                    'field_key' => 'entity_type',
                    'type' => 'select',
                    'label' => 'Entity Type',
                    'is_required' => true,
                    'width' => 'half',
                    'options' => [
                        ['label' => 'LLC', 'value' => 'llc'],
                        ['label' => 'Corporation', 'value' => 'corp'],
                    ],
                ],
                [
                    'field_key' => 'passport_scan',
                    'type' => 'file_upload',
                    'label' => 'Passport Scan',
                    'is_required' => true,
                    'width' => 'full',
                    'upload_config' => [
                        'allowed_extensions' => ['pdf', 'png', 'jpg'],
                        'max_file_size_mb' => 10,
                        'allow_multiple' => false,
                        'save_to_client_folder' => true,
                    ],
                ],
            ],
        ])->assertRedirect();

        $form = PortalForm::where('organization_id', $org->id)->firstOrFail();
        $this->assertCount(3, $form->fields);

        $this->actingAs($owner)
            ->get("/app/forms/{$form->id}/edit")
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('ClientPortal/FormBuilder/Builder')
                ->where('form.id', $form->id)
                ->has('form.fields', 3));

        $this->actingAs($otherUser)
            ->get("/app/forms/{$form->id}/edit")
            ->assertForbidden();

        $this->actingAs($owner)
            ->post("/app/forms/{$form->id}/duplicate")
            ->assertRedirect();

        $this->assertDatabaseCount('portal_forms', 2);
    }

    public function test_connected_form_submits_values_and_uploads_files_via_client_portal(): void
    {
        $owner = User::factory()->create();
        $org = app(OrganizationService::class)->create($owner, ['name' => 'Portal Form Org'], 'professional');

        $client = Client::create([
            'organization_id' => $org->id,
            'name' => 'Jane Client',
            'email' => 'jane@client.test',
            'status' => 'active',
        ]);

        $this->actingAs($owner)->post('/app/forms', [
            'name' => 'Tax Intake Form',
            'status' => 'published',
            'fields' => [
                [
                    'field_key' => 'company_tax_id',
                    'type' => 'text',
                    'label' => 'Company Tax ID',
                    'is_required' => true,
                    'width' => 'full',
                ],
                [
                    'field_key' => 'tax_certificate',
                    'type' => 'file_upload',
                    'label' => 'Tax Certificate',
                    'is_required' => true,
                    'width' => 'full',
                    'upload_config' => [
                        'allowed_extensions' => ['pdf'],
                        'max_file_size_mb' => 15,
                        'allow_multiple' => false,
                        'save_to_client_folder' => true,
                    ],
                ],
            ],
        ])->assertRedirect();

        $form = PortalForm::where('organization_id', $org->id)->firstOrFail();

        $created = app(DocumentRequestService::class)->createRequest($org, $owner, $client, [
            'title' => '2026 Tax Intake',
            'portal_form_id' => $form->id,
            'send_now' => true,
            'items' => [],
        ]);

        /** @var DocumentRequest $docRequest */
        $docRequest = $created['request'];
        $token = $created['token'];

        $this->get("/portal/{$token}")
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('Portal/Upload')
                ->where('documentRequest.portal_form.id', $form->id)
                ->has('documentRequest.portal_form.fields', 2));

        $this->post("/portal/{$token}/form-submit", [
            'values' => [
                'company_tax_id' => 'TRN-998877',
            ],
            'files' => [
                'tax_certificate' => [
                    UploadedFile::fake()->createWithContent('tax-cert.pdf', '%PDF-1.4 sample tax certificate content'),
                ],
            ],
        ])->assertRedirect();

        $submission = PortalFormSubmission::where('document_request_id', $docRequest->id)->firstOrFail();
        $this->assertEquals('TRN-998877', $submission->responses['company_tax_id']);
        $this->assertCount(1, $submission->responses['tax_certificate']);

        $uploadedDocId = $submission->responses['tax_certificate'][0]['document_id'];
        $doc = Document::findOrFail($uploadedDocId);
        $this->assertEquals('client_portal', $doc->source);
        $this->assertEquals($client->fresh()->documents_folder_id, $doc->folder_id);

        // Separate Submitted Form Details page shows form & request title
        $this->actingAs($owner)
            ->get('/app/forms/submissions')
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('ClientPortal/FormBuilder/Submissions')
                ->has('submissions', 1));

        $this->actingAs($owner)
            ->get("/app/forms/submissions/{$submission->id}")
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('ClientPortal/FormBuilder/SubmissionDetail')
                ->where('submission.id', $submission->id)
                ->where('submission.form.name', 'Tax Intake Form')
                ->where('submission.document_request.title', '2026 Tax Intake'));

        $otherUser = User::factory()->create();
        app(OrganizationService::class)->create($otherUser, ['name' => 'Other Org'], 'professional');

        $this->actingAs($otherUser)
            ->get("/app/forms/submissions/{$submission->id}")
            ->assertForbidden();
    }

    public function test_can_generate_separate_public_form_url_and_submit_with_template_design(): void
    {
        $owner = User::factory()->create();
        $org = app(OrganizationService::class)->create($owner, ['name' => 'Public Link Org'], 'professional');

        $this->actingAs($owner)->post('/app/forms', [
            'name' => 'Vendor Intake Form',
            'status' => 'published',
            'settings' => [
                'template_design' => 'split_header',
                'accent_color' => '#059669',
            ],
            'fields' => [
                [
                    'field_key' => 'vendor_name',
                    'type' => 'text',
                    'label' => 'Vendor Name',
                    'is_required' => true,
                    'width' => 'full',
                ],
                [
                    'field_key' => 'trade_license',
                    'type' => 'file_upload',
                    'label' => 'Trade License',
                    'is_required' => true,
                    'width' => 'full',
                    'upload_config' => [
                        'allowed_extensions' => ['pdf'],
                        'max_file_size_mb' => 10,
                    ],
                ],
            ],
        ])->assertRedirect();

        $form = PortalForm::where('organization_id', $org->id)->firstOrFail();

        $this->actingAs($owner)
            ->post("/app/forms/{$form->id}/public-link")
            ->assertRedirect();

        $form->refresh();
        $this->assertTrue($form->is_public_enabled);
        $this->assertNotNull($form->public_token);

        $this->get("/forms/{$form->public_token}")
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('Portal/PublicForm')
                ->where('form.id', $form->id)
                ->where('form.settings.template_design', 'split_header'));

        $this->post("/forms/{$form->public_token}", [
            'values' => ['vendor_name' => 'Acme Supplies'],
            'files' => [
                'trade_license' => [
                    UploadedFile::fake()->createWithContent('license.pdf', '%PDF-1.4 vendor license'),
                ],
            ],
        ])->assertRedirect();

        $submission = PortalFormSubmission::where('portal_form_id', $form->id)->firstOrFail();
        $this->assertEquals('Acme Supplies', $submission->responses['vendor_name']);
        $this->assertCount(1, $submission->responses['trade_license']);
    }

    public function test_can_save_forms_settings_export_and_delete_submissions(): void
    {
        Notification::fake();

        $owner = User::factory()->create();
        $org = app(OrganizationService::class)->create($owner, ['name' => 'Extended Forms Org'], 'professional');

        $this->actingAs($owner)
            ->put('/app/forms/settings', [
                'notify_on_submission' => true,
                'notification_emails' => 'intake@extended.test',
                'default_max_file_size_mb' => 50,
                'default_template_design' => 'boxed_grid',
                'auto_save_uploads_to_documents' => true,
            ])
            ->assertRedirect();

        $this->assertEquals('boxed_grid', $org->fresh()->settings['forms']['default_template_design']);

        $this->actingAs($owner)
            ->get('/app/forms/settings')
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('ClientPortal/FormBuilder/ManageSection')
                ->where('formsSettings.default_max_file_size_mb', 50));

        $form = PortalForm::create([
            'organization_id' => $org->id,
            'created_by' => $owner->id,
            'name' => 'Quick Intake',
            'status' => 'published',
            'is_active' => true,
            'public_token' => 'quick-token-123',
            'is_public_enabled' => true,
        ]);

        $form->fields()->create([
            'field_key' => 'contact_name',
            'type' => 'text',
            'label' => 'Contact Name',
            'is_required' => true,
            'width' => 'full',
            'sort_order' => 1,
        ]);

        $this->post('/forms/quick-token-123', [
            'values' => ['contact_name' => 'Sam Rivera'],
        ])->assertRedirect();

        Notification::assertSentOnDemand(PortalEventNotification::class);

        $submission = PortalFormSubmission::where('portal_form_id', $form->id)->firstOrFail();

        $this->actingAs($owner)
            ->get('/app/forms/submissions/export?format=csv')
            ->assertOk();

        $this->actingAs($owner)
            ->delete("/app/forms/submissions/{$submission->id}")
            ->assertRedirect('/app/forms/submissions');

        $this->assertDatabaseMissing('portal_form_submissions', ['id' => $submission->id]);
    }
}
