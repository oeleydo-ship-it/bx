<?php

namespace Tests\Feature;

use App\Core\Services\OrganizationService;
use App\Models\User;
use App\Modules\FormBuilder\Models\PortalForm;
use App\Modules\FormBuilder\Models\PortalFormField;
use App\Modules\FormBuilder\Models\PortalFormTemplate;
use Database\Seeders\ApplicationsSeeder;
use Database\Seeders\PlansSeeder;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class FormTemplateTest extends TestCase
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

    public function test_can_create_list_and_delete_custom_ready_made_form_templates_with_tenant_isolation(): void
    {
        $owner = User::factory()->create();
        $org = app(OrganizationService::class)->create($owner, ['name' => 'Alpha Corp'], 'professional');

        $otherUser = User::factory()->create();
        app(OrganizationService::class)->create($otherUser, ['name' => 'Beta Corp'], 'professional');

        // Create custom template from scratch
        $this->actingAs($owner)
            ->post('/app/forms/templates', [
                'name' => 'VIP Client Pack',
                'description' => 'Collect VIP onboarding files',
                'category' => 'Client Onboarding',
                'fields' => [
                    ['type' => 'text', 'label' => 'Company Name', 'is_required' => true, 'width' => 'half'],
                    ['type' => 'file_upload', 'label' => 'Passport Copy', 'is_required' => true, 'width' => 'full'],
                ],
            ])
            ->assertRedirect();

        $template = PortalFormTemplate::where('organization_id', $org->id)->firstOrFail();
        $this->assertSame('VIP Client Pack', $template->name);
        $this->assertCount(2, $template->fields);

        // Create template from an existing form
        $existingForm = PortalForm::create([
            'organization_id' => $org->id,
            'created_by' => $owner->id,
            'name' => 'Audit Checklist',
            'status' => PortalForm::STATUS_PUBLISHED,
            'is_active' => true,
        ]);
        PortalFormField::create([
            'portal_form_id' => $existingForm->id,
            'field_key' => 'tax_id',
            'type' => 'text',
            'label' => 'Tax ID',
            'is_required' => true,
            'sort_order' => 1,
        ]);

        $this->actingAs($owner)
            ->post('/app/forms/templates', [
                'name' => 'Audit Ready Template',
                'category' => 'Accounting',
                'source_form_id' => $existingForm->id,
            ])
            ->assertRedirect();

        $this->actingAs($owner)
            ->get('/app/forms/templates')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('ClientPortal/FormBuilder/Templates')
                ->has('customTemplates', 2)
                ->has('existingForms', 1)
            );

        // Cross-tenant delete is forbidden
        $this->actingAs($otherUser)
            ->delete("/app/forms/templates/{$template->id}")
            ->assertForbidden();

        // Owner can delete custom template
        $this->actingAs($owner)
            ->delete("/app/forms/templates/{$template->id}")
            ->assertRedirect();

        $this->assertDatabaseMissing('portal_form_templates', ['id' => $template->id]);
    }
}
