<?php

namespace Tests\Feature;

use App\Core\Services\OrganizationService;
use App\Models\User;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Models\Folder;
use App\Modules\PdfTools\Services\PdfToolsService;
use Database\Seeders\ApplicationsSeeder;
use Database\Seeders\PlansSeeder;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use setasign\Fpdi\Fpdi;
use setasign\Fpdi\PdfParser\PdfParser;
use setasign\Fpdi\PdfParser\StreamReader;
use setasign\Fpdi\PdfReader\PdfReader;
use Smalot\PdfParser\Parser;
use Tests\TestCase;

class PdfToolsModuleTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('documents_local');
        Storage::fake('quarantine');

        $this->seed([
            RolesAndPermissionsSeeder::class,
            ApplicationsSeeder::class,
            PlansSeeder::class,
        ]);
    }

    private function makeSamplePdf(string $filename, int $pages = 1): UploadedFile
    {
        $pdf = new Fpdi;
        for ($i = 1; $i <= $pages; $i++) {
            $pdf->AddPage();
            $pdf->SetFont('Helvetica', '', 12);
            $pdf->Cell(0, 10, "Sample Page {$i}");
        }
        $bytes = $pdf->Output('S');

        return UploadedFile::fake()->createWithContent($filename, $bytes);
    }

    public function test_editor_reuses_the_source_font_and_baseline_and_exports_transparent_highlights(): void
    {
        $pdf = new Fpdi('P', 'pt', [400, 500]);
        $pdf->AddPage();
        $pdf->SetFont('Times', 'BI', 18);
        $pdf->Text(40, 100, 'Original');
        $file = UploadedFile::fake()->createWithContent('source.pdf', $pdf->Output('S'));
        $service = app(PdfToolsService::class);
        $path = $service->createTempOutputPath();
        try {
            $service->editPdf($file->getRealPath(), [
                ['page' => 1, 'type' => 'edit_text', 'x' => 0.1, 'y' => 0.169, 'baseline' => 0.2,
                    'width' => 0.25, 'height' => 0.04, 'fontFamily' => 'Original', 'sourceFont' => 'Times-BoldItalic',
                    'fontSize' => 18, 'text' => 'Revised'],
                ['type' => 'highlight', 'page' => 1, 'x' => 0.1, 'y' => 0.17],
            ], [1], $path);
            $bytes = file_get_contents($path);
            $this->assertStringContainsString('/ca 0.60', $bytes);
            $this->assertStringNotContainsString('/Helvetica', $bytes);
            $this->assertMatchesRegularExpression('~/Fsrc\d+ \d+ 0 R~', $bytes);
            $reader = new Parser;
            $page = $reader->parseFile($path)->getPages()[0];
            $this->assertStringContainsString('Revised', $page->getText());
            $output = new PdfReader(new PdfParser(StreamReader::createByString($bytes)));
            $this->assertMatchesRegularExpression('~/Fsrc\d+ 18\.0000 Tf 40\.00\d+ 400\.0000 Td~', $output->getPage(1)->getContentStream());
        } finally {
            @unlink($path);
        }
    }

    public function test_editor_keeps_an_embedded_truetype_font(): void
    {
        $pdf = new Fpdi;
        $pdf->AddFont('CevicheOne', '', 'CevicheOne-Regular.json', base_path('vendor/setasign/fpdf/tutorial'));
        $pdf->AddPage();
        $pdf->SetFont('CevicheOne', '', 15);
        $pdf->Text(20, 40, 'Before');
        $file = UploadedFile::fake()->createWithContent('embedded.pdf', $pdf->Output('S'));
        $service = app(PdfToolsService::class);
        $path = $service->createTempOutputPath();
        try {
            $service->editPdf($file->getRealPath(), [
                ['type' => 'edit_text', 'fontFamily' => 'Original', 'sourceFont' => 'CevicheOne-Regular',
                    'text' => 'After', 'fontSize' => 15, 'x' => 0.1, 'y' => 0.2],
            ], null, $path);
            $bytes = file_get_contents($path);
            $this->assertStringContainsString('/FontFile2', $bytes);
            $this->assertStringContainsString('After', (new Parser)->parseFile($path)->getText());
            $this->assertStringNotContainsString('Helvetica', $bytes);
        } finally {
            @unlink($path);
        }
    }

    public function test_incomplete_word_layout_falls_back_to_the_full_pdf(): void
    {
        $service = app(PdfToolsService::class);
        $file = $this->makeSamplePdf('two.pdf', 2);
        $path = $service->createTempOutputPath('docx');
        try {
            $meta = $service->pdfToWord($file->getRealPath(), $path, ['pages' => [['pageNumber' => 1]]]);
            $this->assertSame(2, $meta['page_count']);
            $zip = new \ZipArchive;
            $this->assertTrue($zip->open($path));
            $this->assertStringContainsString('Sample Page 2', $zip->getFromName('word/document.xml'));
            $zip->close();
        } finally {
            @unlink($path);
        }
    }

    public function test_watermarks_keep_accents_and_fit_long_labels(): void
    {
        $service = app(PdfToolsService::class);
        $file = $this->makeSamplePdf('test.pdf');
        $path = $service->createTempOutputPath();
        try {
            $service->watermark($file->getRealPath(), str_repeat('Résumé ', 10), 'center', $path);
            $this->assertStringContainsString('RÉSUMÉ', (new Parser)->parseFile($path)->getText());
            $output = new PdfReader(new PdfParser(StreamReader::createByFile($path)));
            $this->assertMatchesRegularExpression('~/F1 1?\d\.\d+ Tf~', $output->getPage(1)->getContentStream());
            unset($output);
        } finally {
            @unlink($path);
        }
    }

    public function test_conversion_rejects_a_successful_html_response(): void
    {
        config(['services.collabora.enabled' => true, 'services.collabora.url' => 'http://collabora.test']);
        Http::fake(['*' => Http::response('<html>Service unavailable</html>')]);
        $service = app(PdfToolsService::class);
        $file = UploadedFile::fake()->createWithContent('example.txt', 'Example');
        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessage('did not return a PDF');
        $service->officeToPdf($file->getRealPath(), $service->createTempOutputPath());
    }

    public function test_editor_does_not_silently_replace_an_unavailable_font(): void
    {
        $service = app(PdfToolsService::class);
        $file = $this->makeSamplePdf('test.pdf');
        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessage('original font');
        $service->editPdf($file->getRealPath(), [
            ['type' => 'edit_text', 'fontFamily' => 'Original', 'sourceFont' => 'Unknown', 'text' => 'Test'],
        ], null, $service->createTempOutputPath());
    }

    public function test_bad_ranges_and_invalid_editor_page_orders_are_not_partially_applied(): void
    {
        $user = User::factory()->create();
        app(OrganizationService::class)->create($user, ['name' => 'Page tests'], 'professional');
        $this->actingAs($user)->post('/app/pdf-tools/split', [
            'file' => $this->makeSamplePdf('test.pdf'), 'page_range' => '1,2-4', 'output_name' => 'bad.pdf',
        ])->assertSessionHas('error');
        $this->post('/app/pdf-tools/editor', [
            'file' => $this->makeSamplePdf('test.pdf'), 'annotations' => '[]', 'page_order' => '[1,1]', 'output_name' => 'bad.pdf',
        ])->assertSessionHas('error');
        $this->assertDatabaseMissing('documents', ['name' => 'bad.pdf']);
    }

    public function test_compression_never_enlarges_an_already_compressed_pdf(): void
    {
        $service = app(PdfToolsService::class);
        $file = $this->makeSamplePdf('test.pdf');
        $path = $service->createTempOutputPath();
        try {
            $meta = $service->compress($file->getRealPath(), $path);
            $this->assertLessThanOrEqual($meta['original_size_bytes'], filesize($path));
        } finally {
            @unlink($path);
        }
    }

    public function test_free_plan_is_blocked_from_pdf_tools_with_upgrade_screen(): void
    {
        $user = User::factory()->create();
        app(OrganizationService::class)->create($user, ['name' => 'Free PDF Org'], 'free');

        $this->actingAs($user)
            ->get('/app/pdf-tools')
            ->assertStatus(403)
            ->assertInertia(fn ($p) => $p
                ->component('Dashboard/UpgradeRequired')
                ->where('application.key', 'pdf-tools')
            );
    }

    public function test_merge_split_watermark_rotate_page_numbers_compress_and_images_to_pdf(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'PDF Studio'], 'professional');

        // Workspace loads cleanly
        $this->actingAs($user)
            ->get('/app/pdf-tools')
            ->assertOk()
            ->assertInertia(fn ($p) => $p->component('PdfTools/Workspace'));

        // 1. Merge 2 uploaded PDFs (1 page + 2 pages = 3 pages)
        $pdf1 = $this->makeSamplePdf('a.pdf', 1);
        $pdf2 = $this->makeSamplePdf('b.pdf', 2);

        $this->actingAs($user)
            ->post('/app/pdf-tools/merge', [
                'files' => [$pdf1, $pdf2],
                'output_name' => 'merged.pdf',
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        $mergedDoc = Document::where('organization_id', $org->id)
            ->where('name', 'merged.pdf')
            ->where('source', 'pdf_tools')
            ->firstOrFail();

        // 2. Split pages 1-2 from the stored merged document
        $this->actingAs($user)
            ->post('/app/pdf-tools/split', [
                'document_id' => $mergedDoc->id,
                'page_range' => '1-2',
                'output_name' => 'split.pdf',
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        // 3. Watermark stored PDF
        $this->actingAs($user)
            ->post('/app/pdf-tools/watermark', [
                'document_id' => $mergedDoc->id,
                'watermark_text' => 'CONFIDENTIAL',
                'position' => 'center',
                'output_name' => 'watermarked.pdf',
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        // 4. Rotate stored PDF
        $this->actingAs($user)
            ->post('/app/pdf-tools/rotate', [
                'document_id' => $mergedDoc->id,
                'degrees' => 90,
                'output_name' => 'rotated.pdf',
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        // 5. Add Page Numbers
        $this->actingAs($user)
            ->post('/app/pdf-tools/page-numbers', [
                'document_id' => $mergedDoc->id,
                'output_name' => 'numbered.pdf',
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        // 6. Compress PDF
        $this->actingAs($user)
            ->post('/app/pdf-tools/compress', [
                'document_id' => $mergedDoc->id,
                'output_name' => 'compressed.pdf',
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        // 7. Images to PDF
        $img = UploadedFile::fake()->image('scan.png', 200, 300);
        $this->actingAs($user)
            ->post('/app/pdf-tools/images-to-pdf', [
                'files' => [$img],
                'output_name' => 'from-image.pdf',
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        $this->assertEquals(7, Document::where('organization_id', $org->id)->where('source', 'pdf_tools')->count());
        $this->assertGreaterThan(0, $org->fresh()->storage_used_bytes);
    }

    public function test_pdf_to_word_converter_and_visual_pdf_editor(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Editor & Word Firm'], 'professional');

        $sourcePdf = $this->makeSamplePdf('report.pdf', 2);

        // 1. Convert PDF to Word (.docx)
        $this->actingAs($user)
            ->post('/app/pdf-tools/pdf-to-word', [
                'file' => $sourcePdf,
                'output_name' => 'report-converted.docx',
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        $docxDoc = Document::where('organization_id', $org->id)
            ->where('name', 'report-converted.docx')
            ->where('extension', 'docx')
            ->where('source', 'pdf_tools')
            ->firstOrFail();

        $this->assertGreaterThan(0, $docxDoc->size_bytes);

        // 2. Edit PDF with text, highlight, redaction, drawn signature PNG, and page reorder [2, 1]
        $sourcePdf2 = $this->makeSamplePdf('contract.pdf', 2);
        // 1x1 transparent PNG data URI
        $tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

        $annotations = [
            ['page' => 1, 'type' => 'edit_text', 'x' => 0.1, 'y' => 0.12, 'width' => 0.4, 'height' => 0.04, 'text' => 'Updated Heading Inline', 'fontSize' => 18, 'color' => '#111827', 'bold' => true],
            ['page' => 1, 'type' => 'text', 'x' => 0.1, 'y' => 0.2, 'text' => 'Signed & Approved', 'fontSize' => 16, 'color' => '#2563EB', 'bold' => true],
            ['page' => 1, 'type' => 'highlight', 'x' => 0.1, 'y' => 0.3, 'width' => 0.3, 'height' => 0.05],
            ['page' => 2, 'type' => 'redact', 'x' => 0.15, 'y' => 0.4, 'width' => 0.25, 'height' => 0.04],
            ['page' => 2, 'type' => 'signature', 'x' => 0.5, 'y' => 0.7, 'width' => 0.2, 'height' => 0.08, 'imageData' => $tinyPng],
        ];

        $this->actingAs($user)
            ->post('/app/pdf-tools/editor', [
                'file' => $sourcePdf2,
                'annotations' => json_encode($annotations),
                'page_order' => json_encode([2, 1]),
                'output_name' => 'contract-edited.pdf',
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        $editedDoc = Document::where('organization_id', $org->id)
            ->where('name', 'contract-edited.pdf')
            ->where('extension', 'pdf')
            ->where('source', 'pdf_tools')
            ->firstOrFail();

        $this->assertGreaterThan(0, $editedDoc->size_bytes);
    }

    public function test_pdf_to_word_produces_valid_xml_when_pdf_contains_xml_special_characters(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'XML Escape Corp'], 'professional');

        $pdf = new Fpdi;
        $pdf->AddPage();
        $pdf->SetFont('Helvetica', '', 12);
        $pdf->Cell(0, 10, 'Sales & Marketing <2026> "Quotes" & R&D Budget > $10,000');
        $specialPdf = UploadedFile::fake()->createWithContent('marketing.pdf', $pdf->Output('S'));

        $this->actingAs($user)
            ->post('/app/pdf-tools/pdf-to-word', [
                'file' => $specialPdf,
                'output_name' => 'marketing-converted.docx',
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        $docxDoc = Document::where('organization_id', $org->id)
            ->where('name', 'marketing-converted.docx')
            ->firstOrFail();

        $raw = Storage::disk($docxDoc->storage_disk)->get($docxDoc->storage_path);
        $tmpZip = tempnam(sys_get_temp_dir(), 'docx_check_');
        file_put_contents($tmpZip, $raw);

        try {
            $zip = new \ZipArchive;
            $this->assertTrue($zip->open($tmpZip) === true, 'Converted DOCX must be a valid ZIP archive.');

            $foundDocumentXml = false;
            for ($i = 0; $i < $zip->numFiles; $i++) {
                $name = $zip->getNameIndex($i);
                if (str_ends_with($name, '.xml') || str_ends_with($name, '.rels')) {
                    $xml = $zip->getFromIndex($i);
                    libxml_use_internal_errors(true);
                    libxml_clear_errors();
                    $dom = new \DOMDocument;
                    $valid = $dom->loadXML($xml);
                    $errors = libxml_get_errors();
                    $this->assertTrue($valid, "Invalid XML in {$name}: ".($errors[0]->message ?? 'unknown error'));

                    if ($name === 'word/document.xml') {
                        $foundDocumentXml = true;
                        $this->assertStringContainsString('Sales &amp; Marketing', $xml);
                    }
                }
            }

            $zip->close();
            $this->assertTrue($foundDocumentXml, 'DOCX must contain word/document.xml.');
        } finally {
            @unlink($tmpZip);
        }
    }

    public function test_pdf_tools_document_search_suggests_recent_files_and_filters_by_query_with_tenant_isolation(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Search Docs Org'], 'professional');

        $otherUser = User::factory()->create();
        app(OrganizationService::class)->create($otherUser, ['name' => 'Other Org'], 'professional');

        // Create folder and upload 9 PDFs + 1 PNG in primary org
        $this->actingAs($user)
            ->post('/app/documents/folders', ['name' => 'Marketing Decks'])
            ->assertRedirect();

        $folder = Folder::where('organization_id', $org->id)->firstOrFail();

        for ($i = 1; $i <= 8; $i++) {
            $this->actingAs($user)->post('/app/documents/upload', [
                'files' => [$this->makeSamplePdf("archive-doc-{$i}.pdf", 1)],
            ])->assertRedirect();
        }

        $this->actingAs($user)->post('/app/documents/upload', [
            'files' => [$this->makeSamplePdf('EcomSaaS Marketing and Features.pdf', 1)],
            'folder_id' => $folder->id,
        ])->assertRedirect();

        $this->actingAs($user)->post('/app/documents/upload', [
            'files' => [UploadedFile::fake()->image('brand-banner.png', 120, 80)],
        ])->assertRedirect();

        // Upload similarly named PDF in another organization (must never appear)
        $this->actingAs($otherUser)->post('/app/documents/upload', [
            'files' => [$this->makeSamplePdf('EcomSaaS Secret Competitor.pdf', 1)],
        ])->assertRedirect();

        // 1. Empty query returns capped recent suggestions instead of dumping all 9 PDFs
        $this->actingAs($user)
            ->getJson('/app/pdf-tools/documents/search?type=pdf')
            ->assertOk()
            ->assertJsonPath('is_suggestion', true)
            ->assertJsonCount(6, 'documents');

        // 2. Typing a search query matches by filename and returns folder metadata without cross-tenant leaks
        $res = $this->actingAs($user)
            ->getJson('/app/pdf-tools/documents/search?type=pdf&q=EcomSaaS')
            ->assertOk()
            ->assertJsonPath('is_suggestion', false)
            ->assertJsonCount(1, 'documents')
            ->assertJsonPath('documents.0.name', 'EcomSaaS Marketing and Features.pdf')
            ->assertJsonPath('documents.0.folder_name', 'Marketing Decks');

        $this->assertNotEmpty($res->json('documents.0.id'));

        // 3. Searching by folder name also finds PDFs inside that folder
        $this->actingAs($user)
            ->getJson('/app/pdf-tools/documents/search?type=pdf&q=Marketing Decks')
            ->assertOk()
            ->assertJsonCount(1, 'documents')
            ->assertJsonPath('documents.0.name', 'EcomSaaS Marketing and Features.pdf');

        // 4. Image type filter only returns JPG/PNG files
        $this->actingAs($user)
            ->getJson('/app/pdf-tools/documents/search?type=image&q=brand')
            ->assertOk()
            ->assertJsonCount(1, 'documents')
            ->assertJsonPath('documents.0.name', 'brand-banner.png');
    }

    public function test_pdf_to_word_preserves_embedded_images_page_dimensions_and_positioned_design_layout(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Exact Design Corp'], 'professional');

        // 1. Server-side PDF containing an embedded PNG image + Landscape page geometry
        $sampleImg = UploadedFile::fake()->image('chart.png', 120, 80);
        $imgTmp = tempnam(sys_get_temp_dir(), 'pdf_img_').'.png';
        copy($sampleImg->getRealPath(), $imgTmp);

        try {
            $pdf = new Fpdi;
            $pdf->AddPage('L', [297, 210]);
            $pdf->SetFont('Helvetica', 'B', 18);
            $pdf->SetXY(20, 20);
            $pdf->Cell(120, 12, 'Q4 Revenue & Brand Overview');
            $pdf->Image($imgTmp, 25, 45, 90, 60, 'PNG');
            $pdfWithImage = UploadedFile::fake()->createWithContent('illustrated-deck.pdf', $pdf->Output('S'));
        } finally {
            @unlink($imgTmp);
        }

        $this->actingAs($user)
            ->post('/app/pdf-tools/pdf-to-word', [
                'file' => $pdfWithImage,
                'output_name' => 'illustrated-deck.docx',
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        $serverDocx = Document::where('organization_id', $org->id)
            ->where('name', 'illustrated-deck.docx')
            ->firstOrFail();

        $this->assertDocxContainsMediaAndText(
            $serverDocx,
            expectedSnippets: ['Q4 Revenue &amp; Brand Overview', 'w:orient="landscape"'],
            expectEmbeddedMedia: true
        );

        // 2. Client-extracted exact visual design payload (custom 960x540 slide dimensions + background graphic + white hero text)
        $bgBanner = UploadedFile::fake()->image('slide-bg.jpg', 320, 180);
        $bgDataUri = 'data:image/jpeg;base64,'.base64_encode((string) file_get_contents($bgBanner->getRealPath()));

        $layoutPayload = [
            'pages' => [
                [
                    'pageNumber' => 1,
                    'widthPt' => 960,
                    'heightPt' => 540,
                    'backgroundImage' => $bgDataUri,
                    'blocks' => [
                        [
                            'xPt' => 72,
                            'yPt' => 84,
                            'widthPt' => 480,
                            'heightPt' => 44,
                            'align' => 'left',
                            'fontFamily' => 'Arial',
                            'fontSizePt' => 28,
                            'bold' => true,
                            'italic' => false,
                            'color' => 'FFFFFF',
                            'lineHeightPt' => 34,
                            'joinAsParagraph' => false,
                            'lines' => ['EcomSaaS Growth Platform'],
                        ],
                    ],
                ],
            ],
        ];

        $this->actingAs($user)
            ->post('/app/pdf-tools/pdf-to-word', [
                'file' => $this->makeSamplePdf('slide.pdf', 1),
                'output_name' => 'slide-exact-design.docx',
                'conversion_mode' => 'exact_layout',
                'layout_payload' => json_encode($layoutPayload),
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        $exactDocx = Document::where('organization_id', $org->id)
            ->where('name', 'slide-exact-design.docx')
            ->firstOrFail();

        $this->assertDocxContainsMediaAndText(
            $exactDocx,
            expectedSnippets: ['EcomSaaS Growth Platform', 'w:w="19200"', 'w:h="10800"', 'FFFFFF', 'w:txbxContent'],
            expectEmbeddedMedia: true
        );
    }

    public function test_pdf_to_word_defaults_to_flowing_paragraphs_that_rejoin_split_lines(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Flowing Corp'], 'professional');

        $block = fn (string $text, float $x, float $y, float $width, float $size = 11.0, bool $bold = false) => [
            'xPt' => $x, 'yPt' => $y, 'widthPt' => $width, 'heightPt' => $size * 1.2, 'align' => 'left',
            'fontFamily' => 'Calibri', 'fontSizePt' => $size, 'bold' => $bold, 'italic' => false,
            'color' => '111827', 'lineHeightPt' => $size * 1.2, 'joinAsParagraph' => false, 'lines' => [$text],
        ];
        $layoutPayload = ['pages' => [[
            'pageNumber' => 1,
            'widthPt' => 595,
            'heightPt' => 842,
            'backgroundImage' => null,
            'blocks' => [
                $block('EcomSaaS', 72, 60, 40, 9),
                $block('/ Product overview', 116, 60, 80, 9),
                $block('Commerce features', 72, 80, 190, 21, true),
                $block('Product types.', 72, 120, 72, 11, true),
                $block('Sell physical products, digital downloads and services.', 148, 120, 280),
                $block('Variants and pricing.', 72, 145, 104, 11, true),
                $block('Create option combinations with SKU, price, stock, weight and', 180, 145, 343),
                $block('dimensions per variant.', 72, 159, 110),
                $block('Catalog organization.', 72, 184, 104, 11, true),
                $block('Organize products with nested categories.', 180, 184, 220),
            ],
        ]]];

        $this->actingAs($user)
            ->post('/app/pdf-tools/pdf-to-word', [
                'file' => $this->makeSamplePdf('features.pdf', 1),
                'output_name' => 'features.docx',
                'layout_payload' => json_encode($layoutPayload),
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        $flowingXml = $this->docxDocumentXml(Document::where('organization_id', $org->id)->where('name', 'features.docx')->firstOrFail());

        $this->assertStringNotContainsString('w:txbxContent', $flowingXml);
        $this->assertSame([
            'EcomSaaS / Product overview',
            'Commerce features',
            'Product types. Sell physical products, digital downloads and services.',
            'Variants and pricing. Create option combinations with SKU, price, stock, weight and dimensions per variant.',
            'Catalog organization. Organize products with nested categories.',
        ], $this->docxParagraphTexts($flowingXml));

        $this->actingAs($user)
            ->post('/app/pdf-tools/pdf-to-word', [
                'file' => $this->makeSamplePdf('features.pdf', 1),
                'output_name' => 'features-exact.docx',
                'conversion_mode' => 'exact_layout',
                'layout_payload' => json_encode($layoutPayload),
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        $exactXml = $this->docxDocumentXml(Document::where('organization_id', $org->id)->where('name', 'features-exact.docx')->firstOrFail());

        $this->assertStringContainsString('w:txbxContent', $exactXml);
        $this->assertStringContainsString('mso-fit-shape-to-text:t', $exactXml);
        $this->assertStringNotContainsString('<v:stroke', $exactXml);
    }

    private function docxDocumentXml(Document $docxDoc): string
    {
        $tmpZip = tempnam(sys_get_temp_dir(), 'docx_xml_');
        file_put_contents($tmpZip, Storage::disk($docxDoc->storage_disk)->get($docxDoc->storage_path));

        try {
            $zip = new \ZipArchive;
            $this->assertTrue($zip->open($tmpZip) === true);
            $xml = (string) $zip->getFromName('word/document.xml');
            $zip->close();

            return $xml;
        } finally {
            @unlink($tmpZip);
        }
    }

    /**
     * @return array<int, string>
     */
    private function docxParagraphTexts(string $documentXml): array
    {
        preg_match_all('#<w:p[ >].*?</w:p>#s', $documentXml, $matches);

        return array_values(array_filter(array_map(
            fn (string $paragraph) => trim((string) preg_replace('/\s+/', ' ', html_entity_decode(strip_tags($paragraph)))),
            $matches[0]
        )));
    }

    public function test_office_to_pdf_converter_integrates_collabora_and_search(): void
    {
        $user = User::factory()->create();
        $org = app(OrganizationService::class)->create($user, ['name' => 'Office PDF Corp'], 'professional');

        $samplePdfBytes = $this->makeSamplePdf('converted-output.pdf', 1)->getContent();

        Http::fake([
            '*/cool/convert-to/pdf' => Http::response($samplePdfBytes, 200, ['Content-Type' => 'application/pdf']),
        ]);

        // Upload an Office file to Documents first and verify search endpoint supports type=office
        $docxUpload = UploadedFile::fake()->createWithContent('quarterly-report.docx', "PK\x03\x04fake-docx");
        $this->actingAs($user)
            ->post('/app/documents/upload', ['files' => [$docxUpload]])
            ->assertRedirect();

        $this->actingAs($user)
            ->getJson('/app/pdf-tools/documents/search?type=office&q=quarterly')
            ->assertOk()
            ->assertJsonCount(1, 'documents');

        $officeDoc = Document::where('organization_id', $org->id)->where('extension', 'docx')->firstOrFail();

        $this->actingAs($user)
            ->post('/app/pdf-tools/office-to-pdf', [
                'document_id' => $officeDoc->id,
                'output_name' => 'quarterly-report.pdf',
            ])
            ->assertRedirect()
            ->assertSessionHas('success');

        $convertedPdf = Document::where('organization_id', $org->id)
            ->where('name', 'quarterly-report.pdf')
            ->where('extension', 'pdf')
            ->where('source', 'pdf_tools')
            ->firstOrFail();

        $this->assertGreaterThan(0, $convertedPdf->size_bytes);
    }

    /**
     * @param  array<int, string>  $expectedSnippets
     */
    private function assertDocxContainsMediaAndText(
        Document $docxDoc,
        array $expectedSnippets,
        bool $expectEmbeddedMedia
    ): void {
        $raw = Storage::disk($docxDoc->storage_disk)->get($docxDoc->storage_path);
        $tmpZip = tempnam(sys_get_temp_dir(), 'docx_design_');
        file_put_contents($tmpZip, $raw);

        try {
            $zip = new \ZipArchive;
            $this->assertTrue($zip->open($tmpZip) === true);

            $mediaFiles = [];
            $documentXml = '';

            for ($i = 0; $i < $zip->numFiles; $i++) {
                $entryName = $zip->getNameIndex($i);
                if (str_starts_with($entryName, 'word/media/')) {
                    $mediaFiles[] = $entryName;
                }
                if ($entryName === 'word/document.xml') {
                    $documentXml = (string) $zip->getFromIndex($i);
                }
            }

            $zip->close();

            $this->assertNotEmpty($documentXml, 'word/document.xml must exist inside DOCX.');
            foreach ($expectedSnippets as $snippet) {
                $this->assertStringContainsString($snippet, $documentXml);
            }

            if ($expectEmbeddedMedia) {
                $this->assertNotEmpty($mediaFiles, 'Converted DOCX must embed extracted image/design assets in word/media/.');
            }
        } finally {
            @unlink($tmpZip);
        }
    }
}
