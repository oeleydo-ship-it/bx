<?php

namespace App\Modules\DocumentGenerator\Services;

use App\Core\Models\Organization;
use App\Core\Services\AuditLogger;
use App\Models\User;
use App\Modules\DocumentGenerator\Models\GeneratedDocument;
use App\Modules\DocumentGenerator\Models\GeneratorTemplate;
use App\Modules\Documents\Services\DocumentService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use PhpOffice\PhpWord\IOFactory;
use PhpOffice\PhpWord\PhpWord;
use PhpOffice\PhpWord\Settings as PhpWordSettings;
use setasign\Fpdi\Fpdi;

class DocumentGeneratorService
{
    public function __construct(
        private readonly DocumentService $documentService,
        private readonly AuditLogger $auditLogger
    ) {}

    public function generate(
        Organization $organization,
        User $user,
        GeneratorTemplate $template,
        array $fieldValues,
        string $title,
        string $format = 'pdf',
        ?string $folderId = null,
        ?string $clientId = null
    ): GeneratedDocument {
        $mergedBody = $this->renderBody($template->body_content, $fieldValues);
        $tmpDir = storage_path('app/private/tmp');
        File::ensureDirectoryExists($tmpDir);

        $ext = $format === 'docx' ? 'docx' : 'pdf';
        $tmpPath = $tmpDir.DIRECTORY_SEPARATOR.'gen_'.Str::uuid().'.'.$ext;

        try {
            if ($ext === 'docx') {
                $this->writeDocx($organization->name, $title, $mergedBody, $tmpPath, $tmpDir);
                $mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
            } else {
                $this->writePdf($organization->name, $title, $mergedBody, $tmpPath);
                $mime = 'application/pdf';
            }

            $filename = Str::slug($title).'.'.$ext;
            $uploaded = new UploadedFile($tmpPath, $filename, $mime, UPLOAD_ERR_OK, true);

            $document = $this->documentService->upload(
                organization: $organization,
                owner: $user,
                file: $uploaded,
                folderId: $folderId,
                source: 'document_generator',
                description: "Generated from template: {$template->name}"
            );

            $record = GeneratedDocument::create([
                'organization_id' => $organization->id,
                'template_id' => $template->id,
                'document_id' => $document->id,
                'client_id' => $clientId,
                'created_by' => $user->id,
                'title' => $title,
                'format' => $ext,
                'field_values' => $fieldValues,
            ]);

            $this->auditLogger->log('document_generator.generated', $organization, $user, $record, [
                'template' => $template->name,
                'format' => $ext,
                'document_id' => $document->id,
            ]);

            return $record->load('document');
        } finally {
            @unlink($tmpPath);
        }
    }

    public function renderBody(string $templateBody, array $values): string
    {
        return preg_replace_callback('/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/', function ($m) use ($values) {
            $key = $m[1];

            return isset($values[$key]) && $values[$key] !== '' ? (string) $values[$key] : "[{$key}]";
        }, $templateBody) ?? $templateBody;
    }

    private function writePdf(string $orgName, string $title, string $body, string $outPath): void
    {
        $pdf = new Fpdi;
        $pdf->SetCompression(true);
        $pdf->AddPage('P', 'A4');
        $pdf->SetMargins(20, 20, 20);

        $pdf->SetFont('Helvetica', 'B', 11);
        $pdf->SetTextColor(79, 70, 229);
        $pdf->Cell(0, 7, $this->toLatin1(strtoupper($orgName)), 0, 1);

        $pdf->SetFont('Helvetica', 'B', 16);
        $pdf->SetTextColor(15, 23, 42);
        $pdf->Cell(0, 10, $this->toLatin1($title), 0, 1);

        $pdf->SetDrawColor(226, 232, 240);
        $pdf->Line(20, $pdf->GetY() + 2, 190, $pdf->GetY() + 2);
        $pdf->Ln(8);

        $pdf->SetFont('Helvetica', '', 11);
        $pdf->SetTextColor(30, 41, 59);
        $pdf->MultiCell(0, 6, $this->toLatin1($body));

        $pdf->Output('F', $outPath);
    }

    private function writeDocx(string $orgName, string $title, string $body, string $outPath, string $tmpDir): void
    {
        PhpWordSettings::setTempDir($tmpDir);
        PhpWordSettings::setOutputEscapingEnabled(true);
        $phpWord = new PhpWord;
        $phpWord->setDefaultFontName('Calibri');
        $phpWord->setDefaultFontSize(11);

        $section = $phpWord->addSection();
        $section->addText(strtoupper($orgName), ['bold' => true, 'size' => 10, 'color' => '4F46E5']);
        $section->addText($title, ['bold' => true, 'size' => 16, 'color' => '0F172A']);
        $section->addTextBreak(1);

        foreach (preg_split('/\r\n|\r|\n/', $body) ?: [] as $line) {
            $section->addText($line);
        }

        IOFactory::createWriter($phpWord, 'Word2007')->save($outPath);
    }

    private function toLatin1(string $text): string
    {
        return @iconv('UTF-8', 'windows-1252//TRANSLIT//IGNORE', $text) ?: $text;
    }
}
