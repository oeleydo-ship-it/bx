<?php

namespace Tests\Feature;

use App\Core\Services\OrganizationService;
use App\Models\User;
use App\Modules\FormBuilder\Models\PortalForm;
use App\Modules\FormBuilder\Models\PortalFormField;
use App\Modules\FormBuilder\Models\PortalFormSubmission;
use Database\Seeders\ApplicationsSeeder;
use Database\Seeders\PlansSeeder;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;
use ZipArchive;

class FormSubmissionExportTest extends TestCase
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

    public function test_can_export_single_and_bulk_form_submissions_to_csv_and_excel_with_tenant_isolation(): void
    {
        $owner = User::factory()->create();
        $org = app(OrganizationService::class)->create($owner, ['name' => 'Alpha Corp'], 'professional');

        $otherUser = User::factory()->create();
        app(OrganizationService::class)->create($otherUser, ['name' => 'Beta Corp'], 'professional');

        $form = PortalForm::create([
            'organization_id' => $org->id,
            'created_by' => $owner->id,
            'name' => 'Client Onboarding Form',
            'status' => PortalForm::STATUS_PUBLISHED,
            'is_active' => true,
        ]);

        PortalFormField::create([
            'portal_form_id' => $form->id,
            'field_key' => 'full_name',
            'label' => 'Full Name',
            'type' => 'text',
            'sort_order' => 1,
        ]);

        PortalFormField::create([
            'portal_form_id' => $form->id,
            'field_key' => 'phone',
            'label' => 'Phone Number',
            'type' => 'phone',
            'sort_order' => 2,
        ]);

        PortalFormField::create([
            'portal_form_id' => $form->id,
            'field_key' => 'supporting_docs',
            'label' => 'Supporting Document Upload',
            'type' => 'file_upload',
            'sort_order' => 3,
        ]);

        $submission = PortalFormSubmission::create([
            'organization_id' => $org->id,
            'portal_form_id' => $form->id,
            'submitted_by_name' => 'Angie Lyca',
            'submitted_by_email' => 'angie@example.com',
            'submitted_at' => now(),
            'responses' => [
                'full_name' => 'Angie Pizarro',
                'phone' => '+9719714578399',
                'supporting_docs' => [
                    ['document_id' => '01a277a3-0a93-79ba-84af-1335ffe8169a', 'name' => '4.png', 'size_bytes' => 1200000],
                ],
            ],
        ]);

        // Single CSV export
        $csvResponse = $this->actingAs($owner)
            ->get("/app/forms/submissions/{$submission->id}/export?format=csv");
        $csvResponse->assertOk();
        $csvContent = $csvResponse->streamedContent();
        $this->assertStringContainsString('Full Name', $csvContent);
        $this->assertStringContainsString('Angie Pizarro', $csvContent);
        $this->assertStringContainsString('+9719714578399', $csvContent);
        $this->assertStringContainsString('4.png', $csvContent);

        // Single Excel (.xlsx) export
        $xlsxResponse = $this->actingAs($owner)
            ->get("/app/forms/submissions/{$submission->id}/export?format=xlsx");
        $xlsxResponse->assertOk();
        $this->assertStringContainsString(
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            (string) $xlsxResponse->headers->get('Content-Type')
        );

        $file = $xlsxResponse->getFile();
        $zip = new ZipArchive;
        $this->assertTrue($zip->open($file->getPathname()) === true);
        $sheetXml = (string) $zip->getFromName('xl/worksheets/sheet1.xml');
        $zip->close();
        $this->assertStringContainsString('Angie Pizarro', $sheetXml);
        $this->assertStringContainsString('+9719714578399', $sheetXml);
        $this->assertStringContainsString('4.png', $sheetXml);

        // Bulk CSV & XLSX exports
        $bulkCsv = $this->actingAs($owner)
            ->get('/app/forms/submissions/export?format=csv');
        $bulkCsv->assertOk();
        $this->assertStringContainsString('Angie Pizarro', $bulkCsv->streamedContent());

        $bulkXlsx = $this->actingAs($owner)
            ->get('/app/forms/submissions/export?format=xlsx');
        $bulkXlsx->assertOk();

        // Cross-tenant isolation
        $this->actingAs($otherUser)
            ->get("/app/forms/submissions/{$submission->id}/export?format=xlsx")
            ->assertForbidden();
    }
}
