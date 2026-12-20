<?php

use App\Core\Models\Application;
use App\Core\Models\Plan;
use App\Core\Models\PlanEntitlement;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    public function up(): void
    {
        Application::where('key', 'pdf-tools')->update(['sort_order' => 4]);
        Application::where('key', 'ai-processing')->update(['sort_order' => 5]);
        Application::where('key', 'digital-signatures')->update(['sort_order' => 6]);
        Application::where('key', 'document-generator')->update(['sort_order' => 7]);
        Application::where('key', 'renewal-reminders')->update(['sort_order' => 8]);

        Application::updateOrCreate(
            ['key' => 'forms'],
            [
                'name' => 'Forms',
                'description' => 'Build drag-and-drop intake forms with file uploads, templates, and Client Portal integration.',
                'icon' => 'ClipboardList',
                'color' => 'purple',
                'route' => '/app/forms',
                'status' => Application::STATUS_ACTIVE,
                'required_entitlement' => 'app.forms',
                'required_permission' => 'requests.view',
                'sort_order' => 3,
                'is_visible' => true,
                'metadata' => [
                    'action_label' => 'Open Forms',
                    'category' => 'Client Collaboration',
                ],
            ]
        );

        $limits = [
            'free' => ['enabled' => false, 'limit' => 0],
            'starter' => ['enabled' => true, 'limit' => 25],
            'professional' => ['enabled' => true, 'limit' => 150],
            'business' => ['enabled' => true, 'limit' => null],
        ];

        foreach ($limits as $slug => $cfg) {
            $plan = Plan::where('slug', $slug)->first();
            if ($plan) {
                PlanEntitlement::updateOrCreate(
                    ['plan_id' => $plan->id, 'entitlement_key' => 'app.forms'],
                    ['is_enabled' => $cfg['enabled'], 'limit_value' => $cfg['limit']]
                );
            }
        }
    }

    public function down(): void
    {
        Application::where('key', 'forms')->delete();
        PlanEntitlement::where('entitlement_key', 'app.forms')->delete();
    }
};
