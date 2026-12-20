<?php

namespace Database\Seeders;

use App\Modules\ClientPortal\Models\DocumentRequestTemplate;
use App\Modules\ClientPortal\Models\DocumentRequestTemplateItem;
use Illuminate\Database\Seeder;

class ClientPortalTemplatesSeeder extends Seeder
{
    public function run(): void
    {
        $templates = [
            [
                'name' => 'Company Registration',
                'description' => 'Standard corporate formation and KYC documentation checklist.',
                'default_due_days' => 7,
                'items' => [
                    ['name' => 'Trade License', 'description' => 'Valid copy of the business trade license.', 'is_required' => true],
                    ['name' => 'Emirates ID', 'description' => 'Front and back copy of shareholder Emirates ID.', 'is_required' => true],
                    ['name' => 'Passport Copy', 'description' => 'Color copy of valid passport.', 'is_required' => true],
                    ['name' => 'Memorandum of Association', 'description' => 'Signed MOA / Articles of Association.', 'is_required' => true],
                ],
            ],
            [
                'name' => 'Employee Onboarding',
                'description' => 'Required HR and visa documentation for new employees.',
                'default_due_days' => 5,
                'items' => [
                    ['name' => 'Passport', 'description' => 'Valid passport with at least 6 months validity.', 'is_required' => true],
                    ['name' => 'Emirates ID', 'description' => 'Copy of Emirates ID (if applicable).', 'is_required' => false],
                    ['name' => 'Visa Copy', 'description' => 'Current residence or entry visa copy.', 'is_required' => true],
                    ['name' => 'Educational Certificates', 'description' => 'Attested degree or diploma certificates.', 'is_required' => true],
                ],
            ],
            [
                'name' => 'Accounting Documents',
                'description' => 'Monthly/quarterly bookkeeping and VAT filing document set.',
                'default_due_days' => 10,
                'items' => [
                    ['name' => 'Bank Statements', 'description' => 'Complete PDF bank statements for the reporting period.', 'is_required' => true, 'allow_multiple' => true],
                    ['name' => 'Sales Invoices', 'description' => 'All issued customer sales invoices.', 'is_required' => true, 'allow_multiple' => true],
                    ['name' => 'Purchase Invoices', 'description' => 'Supplier bills and expense receipts.', 'is_required' => true, 'allow_multiple' => true],
                    ['name' => 'VAT Certificate', 'description' => 'Tax Registration Number (TRN) certificate.', 'is_required' => true],
                ],
            ],
        ];

        foreach ($templates as $tpl) {
            $template = DocumentRequestTemplate::firstOrCreate(
                ['name' => $tpl['name'], 'is_system' => true, 'organization_id' => null],
                [
                    'description' => $tpl['description'],
                    'default_due_days' => $tpl['default_due_days'],
                    'reminder_enabled' => true,
                ]
            );

            if ($template->items()->count() === 0) {
                foreach ($tpl['items'] as $idx => $item) {
                    DocumentRequestTemplateItem::create([
                        'template_id' => $template->id,
                        'name' => $item['name'],
                        'description' => $item['description'] ?? null,
                        'is_required' => $item['is_required'] ?? true,
                        'allow_multiple' => $item['allow_multiple'] ?? false,
                        'max_file_size_mb' => 25,
                        'sort_order' => $idx + 1,
                    ]);
                }
            }
        }
    }
}
