<?php

namespace Database\Seeders;

use App\Modules\DocumentGenerator\Models\GeneratorTemplate;
use Illuminate\Database\Seeder;

class DocumentGeneratorTemplatesSeeder extends Seeder
{
    public function run(): void
    {
        $templates = [
            [
                'name' => 'Mutual Non-Disclosure Agreement (NDA)',
                'category' => 'Legal',
                'description' => 'Standard mutual confidentiality agreement for business discussions.',
                'variables' => ['company_name', 'client_name', 'client_company', 'effective_date', 'governing_law', 'term_years'],
                'body_content' => "MUTUAL NON-DISCLOSURE AGREEMENT\n\nThis Mutual Non-Disclosure Agreement (\"Agreement\") is entered into as of {{effective_date}} between {{company_name}} and {{client_name}} ({{client_company}}).\n\n1. CONFIDENTIAL INFORMATION\nBoth parties agree to protect all proprietary, financial, technical, and business information disclosed in connection with their commercial relationship.\n\n2. OBLIGATIONS\nNeither party shall disclose Confidential Information to any third party without prior written consent.\n\n3. TERM\nThis Agreement shall remain in effect for {{term_years}} year(s) from the Effective Date.\n\n4. GOVERNING LAW\nThis Agreement shall be governed by the laws of {{governing_law}}.\n\nAuthorized Signature ({{company_name}}): _______________________\nAuthorized Signature ({{client_name}}): _______________________",
            ],
            [
                'name' => 'Client Service Agreement',
                'category' => 'Contracts',
                'description' => 'Professional services scope, fees, and payment terms.',
                'variables' => ['company_name', 'client_name', 'client_company', 'effective_date', 'scope_of_work', 'total_fee', 'payment_terms'],
                'body_content' => "CLIENT SERVICE AGREEMENT\n\nDate: {{effective_date}}\nService Provider: {{company_name}}\nClient: {{client_name}} ({{client_company}})\n\n1. SCOPE OF SERVICES\n{{scope_of_work}}\n\n2. COMPENSATION\nTotal Fee: {{total_fee}}\nPayment Terms: {{payment_terms}}\n\n3. CONFIDENTIALITY & DELIVERABLES\nAll deliverables prepared for the Client shall be delivered securely via BoxDocuments.\n\nAgreed & Accepted:\n{{company_name}}  |  {{client_name}}",
            ],
            [
                'name' => 'Professional Business Invoice',
                'category' => 'Finance',
                'description' => 'Clean itemized invoice with VAT/tax and due date.',
                'variables' => ['company_name', 'invoice_number', 'invoice_date', 'due_date', 'client_name', 'client_company', 'client_email', 'service_description', 'amount_due'],
                'body_content' => "INVOICE #{{invoice_number}}\n\nFrom: {{company_name}}\nInvoice Date: {{invoice_date}}\nDue Date: {{due_date}}\n\nBill To:\n{{client_name}}\n{{client_company}}\n{{client_email}}\n\nDescription of Services:\n{{service_description}}\n\nTOTAL AMOUNT DUE: {{amount_due}}\n\nThank you for your business.",
            ],
            [
                'name' => 'Employment Offer Letter',
                'category' => 'HR',
                'description' => 'Formal employment offer detailing role, start date, and compensation.',
                'variables' => ['company_name', 'candidate_name', 'job_title', 'start_date', 'monthly_salary', 'work_location'],
                'body_content' => "EMPLOYMENT OFFER LETTER\n\nDear {{candidate_name}},\n\nWe are pleased to offer you the position of {{job_title}} at {{company_name}}, starting on {{start_date}}.\n\nLocation: {{work_location}}\nMonthly Compensation: {{monthly_salary}}\n\nPlease sign and return this offer letter via BoxDocuments to confirm your acceptance.\n\nSincerely,\n{{company_name}} HR Team",
            ],
        ];

        foreach ($templates as $tpl) {
            GeneratorTemplate::updateOrCreate(
                ['name' => $tpl['name'], 'is_system' => true, 'organization_id' => null],
                $tpl
            );
        }
    }
}
