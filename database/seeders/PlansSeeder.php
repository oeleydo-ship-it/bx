<?php

namespace Database\Seeders;

use App\Core\Models\Plan;
use App\Core\Models\PlanEntitlement;
use Illuminate\Database\Seeder;

class PlansSeeder extends Seeder
{
    public function run(): void
    {
        $gb = 1024 * 1024 * 1024;

        $plans = [
            [
                'slug' => 'free',
                'name' => 'Free',
                'description' => 'Essential cloud document storage for individuals getting started.',
                'monthly_price_cents' => 0,
                'annual_price_cents' => 0,
                'storage_limit_bytes' => 1 * $gb,
                'member_limit' => 1,
                'active_request_limit' => 0,
                'is_active' => true,
                'is_featured' => false,
                'sort_order' => 1,
                'entitlements' => [
                    'app.documents' => ['enabled' => true, 'limit' => null],
                    'app.client-portal' => ['enabled' => false, 'limit' => 0],
                    'app.forms' => ['enabled' => false, 'limit' => 0],
                    'app.pdf-tools' => ['enabled' => false, 'limit' => 0],
                    'app.ai-processing' => ['enabled' => false, 'limit' => 0],
                    'app.digital-signatures' => ['enabled' => false, 'limit' => 0],
                    'app.document-generator' => ['enabled' => false, 'limit' => 0],
                    'app.renewal-reminders' => ['enabled' => false, 'limit' => 0],
                    'app.workflow-automation' => ['enabled' => false, 'limit' => 0],
                    'sharing.external' => ['enabled' => true, 'limit' => 5],
                    'portal.templates' => ['enabled' => false, 'limit' => 0],
                    'portal.reminders' => ['enabled' => false, 'limit' => 0],
                ],
            ],
            [
                'slug' => 'starter',
                'name' => 'Starter',
                'description' => 'Documents and Client Portal for small teams collecting client files.',
                'monthly_price_cents' => 1200,
                'annual_price_cents' => 12000,
                'storage_limit_bytes' => 20 * $gb,
                'member_limit' => 3,
                'active_request_limit' => 25,
                'is_active' => true,
                'is_featured' => false,
                'sort_order' => 2,
                'entitlements' => [
                    'app.documents' => ['enabled' => true, 'limit' => null],
                    'app.client-portal' => ['enabled' => true, 'limit' => 25],
                    'app.forms' => ['enabled' => true, 'limit' => 25],
                    'app.pdf-tools' => ['enabled' => true, 'limit' => 50],
                    'app.ai-processing' => ['enabled' => true, 'limit' => 50],
                    'app.digital-signatures' => ['enabled' => true, 'limit' => 20],
                    'app.document-generator' => ['enabled' => true, 'limit' => 50],
                    'app.renewal-reminders' => ['enabled' => true, 'limit' => 50],
                    'app.workflow-automation' => ['enabled' => false, 'limit' => 0],
                    'sharing.external' => ['enabled' => true, 'limit' => null],
                    'portal.templates' => ['enabled' => true, 'limit' => 10],
                    'portal.reminders' => ['enabled' => true, 'limit' => null],
                ],
            ],
            [
                'slug' => 'professional',
                'name' => 'Professional',
                'description' => 'Full document management, templates, and automated reminders for growing firms.',
                'monthly_price_cents' => 2900,
                'annual_price_cents' => 29000,
                'storage_limit_bytes' => 100 * $gb,
                'member_limit' => 10,
                'active_request_limit' => 150,
                'is_active' => true,
                'is_featured' => true,
                'sort_order' => 3,
                'entitlements' => [
                    'app.documents' => ['enabled' => true, 'limit' => null],
                    'app.client-portal' => ['enabled' => true, 'limit' => 150],
                    'app.forms' => ['enabled' => true, 'limit' => 150],
                    'app.pdf-tools' => ['enabled' => true, 'limit' => 500],
                    'app.ai-processing' => ['enabled' => true, 'limit' => 500],
                    'app.digital-signatures' => ['enabled' => true, 'limit' => 150],
                    'app.document-generator' => ['enabled' => true, 'limit' => 500],
                    'app.renewal-reminders' => ['enabled' => true, 'limit' => 500],
                    'app.workflow-automation' => ['enabled' => true, 'limit' => null],
                    'sharing.external' => ['enabled' => true, 'limit' => null],
                    'portal.templates' => ['enabled' => true, 'limit' => null],
                    'portal.reminders' => ['enabled' => true, 'limit' => null],
                    'audit.extended' => ['enabled' => true, 'limit' => 365],
                ],
            ],
            [
                'slug' => 'business',
                'name' => 'Business',
                'description' => 'High-capacity workspace with advanced permissions, audit history, and priority support.',
                'monthly_price_cents' => 7900,
                'annual_price_cents' => 79000,
                'storage_limit_bytes' => 500 * $gb,
                'member_limit' => 25,
                'active_request_limit' => 1000,
                'is_active' => true,
                'is_featured' => false,
                'sort_order' => 4,
                'entitlements' => [
                    'app.documents' => ['enabled' => true, 'limit' => null],
                    'app.client-portal' => ['enabled' => true, 'limit' => 1000],
                    'app.forms' => ['enabled' => true, 'limit' => null],
                    'app.pdf-tools' => ['enabled' => true, 'limit' => null],
                    'app.ai-processing' => ['enabled' => true, 'limit' => null],
                    'app.digital-signatures' => ['enabled' => true, 'limit' => null],
                    'app.document-generator' => ['enabled' => true, 'limit' => null],
                    'app.renewal-reminders' => ['enabled' => true, 'limit' => null],
                    'app.workflow-automation' => ['enabled' => true, 'limit' => null],
                    'sharing.external' => ['enabled' => true, 'limit' => null],
                    'portal.templates' => ['enabled' => true, 'limit' => null],
                    'portal.reminders' => ['enabled' => true, 'limit' => null],
                    'audit.extended' => ['enabled' => true, 'limit' => 1095],
                    'permissions.advanced' => ['enabled' => true, 'limit' => null],
                ],
            ],
        ];

        foreach ($plans as $planData) {
            $entitlements = $planData['entitlements'];
            unset($planData['entitlements']);

            $plan = Plan::updateOrCreate(['slug' => $planData['slug']], $planData);

            foreach ($entitlements as $key => $cfg) {
                PlanEntitlement::updateOrCreate(
                    ['plan_id' => $plan->id, 'entitlement_key' => $key],
                    ['is_enabled' => $cfg['enabled'], 'limit_value' => $cfg['limit']]
                );
            }
        }
    }
}
