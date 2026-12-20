<?php

namespace Database\Seeders;

use App\Core\Models\Application;
use Illuminate\Database\Seeder;

class ApplicationsSeeder extends Seeder
{
    public function run(): void
    {
        $applications = [
            [
                'key' => 'documents',
                'name' => 'Documents',
                'description' => 'Store, organize, manage, and securely share your business documents.',
                'icon' => 'FolderOpen',
                'color' => 'blue',
                'route' => '/app/documents',
                'status' => Application::STATUS_ACTIVE,
                'required_entitlement' => 'app.documents',
                'required_permission' => 'documents.view',
                'sort_order' => 1,
                'is_visible' => true,
                'metadata' => [
                    'action_label' => 'Open Documents',
                    'category' => 'Core Workspace',
                ],
            ],
            [
                'key' => 'client-portal',
                'name' => 'Client Portal',
                'description' => 'Request, collect, review, and manage documents from your clients.',
                'icon' => 'FolderKanban',
                'color' => 'purple',
                'route' => '/app/client-portal',
                'status' => Application::STATUS_ACTIVE,
                'required_entitlement' => 'app.client-portal',
                'required_permission' => 'clients.view',
                'sort_order' => 2,
                'is_visible' => true,
                'metadata' => [
                    'action_label' => 'Open Client Portal',
                    'category' => 'Client Collaboration',
                ],
            ],
            [
                'key' => 'forms',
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
            ],
            [
                'key' => 'ai-processing',
                'name' => 'AI Processing',
                'description' => 'Extract, classify, analyze, and summarize documents.',
                'icon' => 'Sparkles',
                'color' => 'amber',
                'route' => '/app/ai-processing',
                'status' => Application::STATUS_ACTIVE,
                'required_entitlement' => 'app.ai-processing',
                'required_permission' => 'documents.view',
                'sort_order' => 7,
                'is_visible' => true,
                'metadata' => [
                    'action_label' => 'Open AI Processing',
                    'category' => 'Intelligence',
                    'capabilities' => [
                        'Text extraction for PDFs and Office documents',
                        'Automated document summarization and key insights',
                        'Invoice and receipt structured data extraction',
                        'Contract clause analysis and risk flagging',
                        'Smart document classification and expiry detection',
                    ],
                ],
            ],
            [
                'key' => 'pdf-tools',
                'name' => 'PDF Tools',
                'description' => 'Convert, merge, split, watermark, compress, and edit PDFs.',
                'icon' => 'FileType',
                'color' => 'rose',
                'route' => '/app/pdf-tools',
                'status' => Application::STATUS_ACTIVE,
                'required_entitlement' => 'app.pdf-tools',
                'required_permission' => 'documents.upload',
                'sort_order' => 6,
                'is_visible' => true,
                'metadata' => [
                    'action_label' => 'Open PDF Tools',
                    'category' => 'Document Processing',
                    'capabilities' => [
                        'Merge and split multi-page PDF documents',
                        'Smart PDF compression without quality loss',
                        'Convert images to multi-page PDF documents',
                        'Add custom watermarks and page numbers',
                        'Rotate PDF pages and save directly to Documents',
                    ],
                ],
            ],
            [
                'key' => 'digital-signatures',
                'name' => 'Digital Signatures',
                'description' => 'Sign documents and manage signature requests.',
                'icon' => 'PenTool',
                'color' => 'emerald',
                'route' => '/app/digital-signatures',
                'status' => Application::STATUS_ACTIVE,
                'required_entitlement' => 'app.digital-signatures',
                'required_permission' => 'signatures.view',
                'sort_order' => 4,
                'is_visible' => true,
                'metadata' => [
                    'action_label' => 'Open Digital Signatures',
                    'category' => 'Agreements',
                    'capabilities' => [
                        'Send verifiable signature requests with secure links',
                        'Support multiple signers with signing order',
                        'Real-time signature status tracking',
                        'Tamper-evident audit trails and completion certificates',
                        'Automatic archival of signed PDFs into Documents',
                    ],
                ],
            ],
            [
                'key' => 'document-generator',
                'name' => 'Document Generator',
                'description' => 'Generate professional business documents.',
                'icon' => 'FilePlus',
                'color' => 'indigo',
                'route' => '/app/document-generator',
                'status' => Application::STATUS_ACTIVE,
                'required_entitlement' => 'app.document-generator',
                'required_permission' => 'documents.upload',
                'sort_order' => 8,
                'is_visible' => true,
                'metadata' => [
                    'action_label' => 'Open Document Generator',
                    'category' => 'Creation',
                    'capabilities' => [
                        'Reusable business document templates',
                        'Dynamic merge fields from client records',
                        'One-click PDF and DOCX generation',
                        'Custom organization branding and letterheads',
                    ],
                ],
            ],
            [
                'key' => 'renewal-reminders',
                'name' => 'Renewal & Expiry Reminders',
                'description' => 'Track expiring documents, licenses, contracts, and SaaS subscription renewals with cost analytics and automated alerts.',
                'icon' => 'CalendarClock',
                'color' => 'cyan',
                'route' => '/app/renewals',
                'status' => Application::STATUS_ACTIVE,
                'required_entitlement' => 'app.renewal-reminders',
                'required_permission' => 'renewals.view',
                'sort_order' => 5,
                'is_visible' => true,
                'metadata' => [
                    'action_label' => 'Open Renewals & Subscriptions',
                    'category' => 'Compliance & Spend',
                    'capabilities' => [
                        'Document expiration tracking for licenses, visas, contracts, and insurance',
                        'SaaS subscription renewal tracking with vendor, seats, and auto-renew status',
                        'Monthly recurring and annualized renewal cost analytics',
                        'Automated 60/30/14/7/1-day email & in-app renewal notifications',
                        'One-click renewal rollover with linked documents and clients',
                    ],
                ],
            ],
            [
                'key' => 'workflow-automation',
                'name' => 'Workflow Automation',
                'description' => 'Automate document approvals and business processes.',
                'icon' => 'Workflow',
                'color' => 'cyan',
                'route' => '/app/workflow-automation',
                'status' => Application::STATUS_ACTIVE,
                'required_entitlement' => 'app.workflow-automation',
                'required_permission' => 'documents.view',
                'sort_order' => 14,
                'is_visible' => true,
                'metadata' => [
                    'action_label' => 'Open Workflow Automation',
                    'category' => 'Approvals',
                    'capabilities' => [
                        'Ordered, multi-step document approval chains',
                        'Start manually or when a document is uploaded or a request completes',
                        'Folder and file-type conditions',
                        'In-app review queue with decisions, comments and a full audit trail',
                    ],
                ],
            ],
        ];

        foreach ($applications as $app) {
            Application::updateOrCreate(['key' => $app['key']], $app);
        }
    }
}
