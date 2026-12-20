<?php

namespace Tests\Feature;

use App\Core\Services\OrganizationService;
use App\Models\User;
use App\Modules\AiProcessing\Models\AiDocumentJob;
use App\Modules\DigitalSignatures\Models\SignatureRequest;
use App\Modules\DocumentGenerator\Models\GeneratorTemplate;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Models\ExpiryReminder;
use App\Modules\Documents\Services\ExpiryReminderService;
use Database\Seeders\ApplicationsSeeder;
use Database\Seeders\DocumentGeneratorTemplatesSeeder;
use Database\Seeders\PlansSeeder;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use setasign\Fpdi\Fpdi;
use Smalot\PdfParser\Parser;
use Tests\TestCase;

class ExtendedModulesTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('documents_local');
        Storage::fake('quarantine');
        Notification::fake();

        $this->seed([
            RolesAndPermissionsSeeder::class,
            ApplicationsSeeder::class,
            PlansSeeder::class,
            DocumentGeneratorTemplatesSeeder::class,
        ]);
    }

    private function makeSamplePdf(string $name = 'agreement.pdf'): UploadedFile
    {
        $pdf = new Fpdi;
        $pdf->AddPage();
        $pdf->SetFont('Helvetica', '', 12);
        $pdf->Cell(0, 10, 'Invoice #INV-2026-99 Total: USD 4500.00 TRN: 1004928172');

        return UploadedFile::fake()->createWithContent($name, $pdf->Output('S'));
    }

    public function test_ai_processing_extracts_classifies_and_summarizes_document(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'AI Firm'], 'professional');

        $this->actingAs($user)
            ->post('/app/ai-processing/analyze', [
                'file' => $this->makeSamplePdf('invoice_sample.pdf'),
                'job_type' => 'extract_invoice',
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        $job = AiDocumentJob::where('organization_id', $org->id)->firstOrFail();
        $this->assertEquals('Invoice / Receipt', $job->classification);
        $this->assertEquals('INV-2026-99', $job->structured_data['invoice_number']);
    }

    public function test_digital_signatures_end_to_end_external_signing_and_certificate_pdf(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Sign Corp'], 'professional');

        $resp = $this->actingAs($user)->post('/app/digital-signatures', [
            'file' => $this->makeSamplePdf('nda.pdf'),
            'title' => 'Mutual NDA Signing',
            'signers' => [
                ['name' => 'Alice Signer', 'email' => 'alice@client.test', 'role' => 'Director'],
            ],
        ]);
        $resp->assertRedirect();

        preg_match('/\/sign\/([A-Za-z0-9]+)/', (string) session('success'), $matches);
        $token = $matches[1];

        // External signer opens signing link
        $this->get("/sign/{$token}")
            ->assertOk()
            ->assertInertia(fn ($p) => $p->component('DigitalSignatures/Sign'));

        // External signer submits typed signature
        $this->post("/sign/{$token}/submit", [
            'signature_type' => 'typed',
            'signature_data' => 'Alice Signer',
        ])->assertRedirect();

        $sigReq = SignatureRequest::where('organization_id', $org->id)->firstOrFail();
        $this->assertEquals('completed', $sigReq->status);
        $this->assertNotNull($sigReq->signed_document_id);

        $signedDoc = Document::findOrFail($sigReq->signed_document_id);
        $this->assertEquals('digital_signatures', $signedDoc->source);
    }

    public function test_document_generator_creates_pdf_and_docx_saved_to_documents(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Gen Corp'], 'professional');

        $template = GeneratorTemplate::where('is_system', true)->firstOrFail();

        $this->actingAs($user)->post('/app/document-generator/generate', [
            'template_id' => $template->id,
            'title' => 'Acme Mutual NDA',
            'format' => 'pdf',
            'field_values' => ['company_name' => 'Gen Corp', 'client_name' => 'Acme'],
        ])->assertRedirect()->assertSessionHas('success');

        $this->actingAs($user)->post('/app/document-generator/generate', [
            'template_id' => $template->id,
            'title' => 'Acme Mutual NDA Word',
            'format' => 'docx',
            'field_values' => ['company_name' => 'Gen Corp', 'client_name' => 'Acme'],
        ])->assertRedirect()->assertSessionHas('success');

        $this->assertEquals(2, Document::where('organization_id', $org->id)->where('source', 'document_generator')->count());
    }

    public function test_document_expiry_and_subscription_renewal_reminders_are_idempotent(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Renewal Corp'], 'professional');

        // Expiring in 7 days (matches default notify_days_before [30, 14, 7, 1, 0])
        $this->actingAs($user)->post('/app/documents/expiries', [
            'title' => 'Dubai Trade License',
            'category' => 'license_renewal',
            'expires_on' => now()->addDays(7)->toDateString(),
            'recipient_email' => 'ops@renewalcorp.test',
            'amount_dollars' => 2500,
            'billing_cycle' => 'annual',
        ])->assertRedirect()->assertSessionHas('success');

        $service = app(ExpiryReminderService::class);
        $this->assertEquals(1, $service->processDueReminders());
        // Idempotent: second run same day sends 0 duplicates
        $this->assertEquals(0, $service->processDueReminders());

        // Rollover renewal to next year
        $reminder = ExpiryReminder::where('organization_id', $org->id)->firstOrFail();
        $nextYear = now()->addYear()->toDateString();
        $this->actingAs($user)
            ->post("/app/documents/expiries/{$reminder->id}/renew", ['next_expires_on' => $nextYear])
            ->assertRedirect();

        $this->assertEquals($nextYear, $reminder->fresh()->expires_on->toDateString());
    }

    public function test_workspace_ai_chat_analyzes_modules_finds_docs_renewals_and_signatures(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'AI Chat Firm'], 'professional');

        // Seed a document, an expiry reminder, and a pending signature
        $this->actingAs($user)->post('/app/documents/upload', [
            'files' => [UploadedFile::fake()->createWithContent('TradeLicense2026.txt', 'Trade License')],
        ])->assertRedirect();

        $this->actingAs($user)->post('/app/documents/expiries', [
            'title' => 'Trade License Renewal',
            'category' => 'license_renewal',
            'expires_on' => now()->addDays(10)->toDateString(),
            'recipient_email' => 'ops@aichat.test',
        ])->assertRedirect();

        $this->actingAs($user)->post('/app/digital-signatures', [
            'file' => $this->makeSamplePdf('msa.pdf'),
            'title' => 'MSA Envelope',
            'signers' => [['name' => 'Bob', 'email' => 'bob@client.test']],
        ])->assertRedirect();

        // 1. Live briefing endpoint
        $this->actingAs($user)
            ->getJson('/ai-chat/briefing')
            ->assertOk()
            ->assertJsonPath('organization', 'AI Chat Firm')
            ->assertJsonPath('counts.pending_signatures', 1)
            ->assertJsonPath('counts.expiring_soon_reminders', 1);

        // 2. Full module status
        $this->actingAs($user)
            ->postJson('/ai-chat/message', ['message' => 'Full status of all modules'])
            ->assertOk()
            ->assertJsonStructure(['reply', 'cards', 'suggestions']);

        // 3. Renewal reminder check
        $this->actingAs($user)
            ->postJson('/ai-chat/message', ['message' => 'What renewals are expiring?'])
            ->assertOk()
            ->assertJsonPath('cards.0.title', 'Trade License Renewal');

        // 4. Pending signatures check
        $this->actingAs($user)
            ->postJson('/ai-chat/message', ['message' => 'What needs my signature?'])
            ->assertOk()
            ->assertJsonPath('cards.0.title', 'MSA Envelope');

        // 5. Find specific document
        $this->actingAs($user)
            ->postJson('/ai-chat/message', ['message' => 'Find TradeLicense2026'])
            ->assertOk()
            ->assertJsonPath('cards.0.title', 'TradeLicense2026.txt');
    }

    public function test_digital_signatures_drag_and_drop_placement_displayed_name_and_optional_timestamp_stamping(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Apex Advisory Group'], 'professional');

        // Build a 2-page PDF contract
        $pdf = new Fpdi;
        $pdf->AddPage();
        $pdf->SetFont('Helvetica', '', 12);
        $pdf->Cell(0, 10, 'Master Services Agreement - Page 1');
        $pdf->AddPage();
        $pdf->SetFont('Helvetica', '', 12);
        $pdf->Cell(0, 10, 'Signature Execution Block - Page 2');
        $twoPagePdf = UploadedFile::fake()->createWithContent('master-file.pdf', $pdf->Output('S'));

        $requiredFieldsPayload = [
            0 => [
                ['page' => 2, 'x' => 0.58, 'y' => 0.76, 'width' => 0.28, 'height' => 0.10, 'label' => 'Client Signature Area'],
            ],
        ];

        $this->actingAs($user)
            ->post('/app/digital-signatures', [
                'file' => $twoPagePdf,
                'title' => 'Master File',
                'message' => 'Please sign on the required area',
                'signers' => [
                    ['name' => 'Orlando Eleydo', 'email' => 'orlando@client.test', 'role' => 'Managing Director'],
                    ['name' => 'Dana CoSigner', 'email' => 'dana@client.test', 'role' => 'Witness'],
                ],
                'required_fields_json' => json_encode($requiredFieldsPayload),
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        $sigReq = SignatureRequest::where('organization_id', $org->id)
            ->with('signers')
            ->firstOrFail();

        $firstSigner = $sigReq->signers->firstWhere('signing_order', 1);
        $secondSigner = $sigReq->signers->firstWhere('signing_order', 2);

        $this->assertNotEmpty($firstSigner->required_fields);
        $this->assertEquals(2, $firstSigner->required_fields[0]['page']);

        // Regenerate link for both signers from Workspace endpoint
        $this->actingAs($user)
            ->post("/app/digital-signatures/{$sigReq->id}/signers/{$firstSigner->id}/link")
            ->assertRedirect();
        preg_match('/\/sign\/([A-Za-z0-9]+)/', (string) session('success'), $m1);
        $token1 = $m1[1];

        $this->actingAs($user)
            ->post("/app/digital-signatures/{$sigReq->id}/signers/{$secondSigner->id}/link")
            ->assertRedirect();
        preg_match('/\/sign\/([A-Za-z0-9]+)/', (string) session('success'), $m2);
        $token2 = $m2[1];

        // Signer 1 opens full-wide signing view and sees required_fields
        $this->get("/sign/{$token1}")
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('DigitalSignatures/Sign')
                ->where('signer.display_name', 'Orlando Eleydo')
                ->where('signer.include_timestamp', true)
                ->has('signer.required_fields', 1)
            );

        // Signer 1 submits drawn PNG signature dragged onto Page 2 WITH timestamp enabled & displayed name
        $drawnImg = UploadedFile::fake()->image('sig.png', 180, 60);
        $drawnDataUri = 'data:image/png;base64,'.base64_encode((string) file_get_contents($drawnImg->getRealPath()));

        $this->post("/sign/{$token1}/submit", [
            'signature_type' => 'drawn',
            'signature_data' => $drawnDataUri,
            'display_name' => 'Orlando Eleydo, MD',
            'signature_color' => '#1D4ED8',
            'include_timestamp' => true,
            'placements' => [
                [
                    'page' => 2,
                    'x' => 0.58,
                    'y' => 0.76,
                    'width' => 0.28,
                    'height' => 0.10,
                ],
            ],
        ])->assertRedirect()->assertSessionHas('success');

        $this->assertEquals('partially_signed', $sigReq->fresh()->status);

        // Signer 2 opens view (sees coSignerPlacements) and signs with typed signature & timestamp OFF
        $this->get("/sign/{$token2}")
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('DigitalSignatures/Sign')
                ->has('coSignerPlacements', 1)
            );

        $this->post("/sign/{$token2}/submit", [
            'signature_type' => 'typed',
            'signature_data' => 'Dana CoSigner',
            'display_name' => 'Dana CoSigner',
            'signature_font' => 'script',
            'include_timestamp' => false,
            'placements' => [
                [
                    'page' => 2,
                    'x' => 0.12,
                    'y' => 0.76,
                    'width' => 0.26,
                    'height' => 0.09,
                ],
            ],
        ])->assertRedirect()->assertSessionHas('success');

        $sigReq->refresh();
        $this->assertEquals('completed', $sigReq->status);
        $this->assertNotNull($sigReq->signed_document_id);

        // Completed signer can download the stamped signed PDF
        $this->get("/sign/{$token1}/download")->assertOk();

        // Verify Page 2 of the generated signed PDF actually has the stamped names and UTC timestamp
        $signedDoc = Document::findOrFail($sigReq->signed_document_id);
        $pdfBytes = Storage::disk($signedDoc->storage_disk)->get($signedDoc->storage_path);
        $parsed = (new Parser)->parseContent($pdfBytes);
        $pages = $parsed->getPages();

        $this->assertCount(3, $pages); // 2 original pages + 1 Certificate page
        $page2Text = $pages[1]->getText();
        $this->assertStringContainsString('Orlando Eleydo, MD', $page2Text);
        $this->assertStringContainsString('UTC', $page2Text);
        $this->assertStringContainsString('Dana CoSigner', $page2Text);
    }

    /**
     * @return array{0: User, 1: SignatureRequest, 2: string}
     */
    private function createSingleSignerRequest(): array
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Sign Corp'], 'professional');

        $this->actingAs($user)->post('/app/digital-signatures', [
            'file' => $this->makeSamplePdf('contract.pdf'),
            'title' => 'Service Contract',
            'signers' => [
                ['name' => 'Alice Signer', 'email' => 'alice@client.test', 'role' => 'Director'],
            ],
        ])->assertRedirect(route('digital-signatures.index'));

        preg_match('/\/sign\/([A-Za-z0-9]+)/', (string) session('success'), $matches);

        return [$user, SignatureRequest::where('organization_id', $org->id)->firstOrFail(), $matches[1]];
    }

    public function test_new_signature_request_has_its_own_page(): void
    {
        $user = User::factory()->create();
        app(OrganizationService::class)->create($user, ['name' => 'Sign Corp'], 'professional');

        $this->actingAs($user)
            ->get('/app/digital-signatures/create')
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('DigitalSignatures/Create')
                ->has('pdfDocuments')
            );
    }

    public function test_signer_can_sign_with_an_uploaded_signature_image(): void
    {
        [, $sigReq, $token] = $this->createSingleSignerRequest();

        $photo = UploadedFile::fake()->image('my-signature.jpg', 400, 120);
        $dataUri = 'data:image/jpeg;base64,'.base64_encode((string) file_get_contents($photo->getRealPath()));

        $this->post("/sign/{$token}/submit", [
            'signature_type' => 'uploaded',
            'signature_data' => $dataUri,
            'placements' => [
                ['page' => 1, 'x' => 0.6, 'y' => 0.8, 'width' => 0.25, 'height' => 0.09],
            ],
        ])->assertRedirect()->assertSessionHas('success');

        $sigReq->refresh();
        $this->assertEquals('completed', $sigReq->status);
        $this->assertEquals('uploaded', $sigReq->signers()->first()->signature_type);

        $signedDoc = Document::findOrFail($sigReq->signed_document_id);
        $pdfBytes = Storage::disk($signedDoc->storage_disk)->get($signedDoc->storage_path);
        $this->assertStringContainsString('/Subtype /Image', $pdfBytes);
    }

    public function test_uploaded_signature_must_be_a_real_image(): void
    {
        [, $sigReq, $token] = $this->createSingleSignerRequest();

        $this->post("/sign/{$token}/submit", [
            'signature_type' => 'uploaded',
            'signature_data' => 'data:image/png;base64,'.base64_encode('not really an image'),
        ])->assertSessionHasErrors('signature_data');

        $this->assertEquals('sent', $sigReq->fresh()->status);
    }

    public function test_signer_who_already_signed_cannot_decline_or_sign_again(): void
    {
        [, $sigReq, $token] = $this->createSingleSignerRequest();

        $this->post("/sign/{$token}/submit", [
            'signature_type' => 'typed',
            'signature_data' => 'Alice Signer',
        ])->assertSessionHas('success');

        $this->post("/sign/{$token}/decline", ['reason' => 'Changed my mind'])
            ->assertSessionHas('error');
        $this->post("/sign/{$token}/submit", [
            'signature_type' => 'typed',
            'signature_data' => 'Someone Else',
        ])->assertSessionHas('error');

        $sigReq->refresh();
        $this->assertEquals('completed', $sigReq->status);
        $this->assertEquals('Alice Signer', $sigReq->signers()->first()->signature_data);
    }

    public function test_completed_request_cannot_be_voided_and_stays_downloadable_after_expiry(): void
    {
        [$user, $sigReq, $token] = $this->createSingleSignerRequest();

        $this->post("/sign/{$token}/submit", [
            'signature_type' => 'typed',
            'signature_data' => 'Alice Signer',
        ])->assertSessionHas('success');

        $this->actingAs($user)
            ->post("/app/digital-signatures/{$sigReq->id}/void")
            ->assertSessionHas('error');
        $this->assertEquals('completed', $sigReq->fresh()->status);

        $sigReq->update(['expires_at' => now()->subDay()]);
        $this->get("/sign/{$token}/download")->assertOk();
    }
}
