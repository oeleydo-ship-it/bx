<?php

namespace App\Modules\AiProcessing\Services;

use App\Core\Models\Organization;
use App\Core\Services\AiProviderClient;
use App\Core\Services\AuditLogger;
use App\Core\Services\PlatformSettingsService;
use App\Models\User;
use App\Modules\AiProcessing\Models\AiDocumentJob;
use App\Modules\Documents\Models\Document;
use App\Shared\Storage\WorkspaceStorage;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use RuntimeException;
use Smalot\PdfParser\Parser as PdfParser;
use ZipArchive;

class AiProcessingService
{
    public function __construct(
        private readonly WorkspaceStorage $workspaceStorage,
        private readonly AuditLogger $auditLogger,
        private readonly PlatformSettingsService $platformSettings,
        private readonly AiProviderClient $aiClient
    ) {}

    public function process(Organization $organization, User $user, Document $document, string $jobType): AiDocumentJob
    {
        $aiCfg = $this->platformSettings->aiConfig();
        if (! $aiCfg['processing_enabled']) {
            throw new RuntimeException('AI Document Processing is currently disabled by the platform administrator.');
        }

        $extraction = $this->extractText($document);
        $text = $extraction['text'];
        $pages = $extraction['pages'];

        $classification = $this->classifyDocument($document->name, $text);
        $summary = $this->summarizeText($text, $document->name);
        $providerLabel = 'boxdocs-nlp-v1';

        if ($this->aiClient->isExternalConfigured() && $text !== '') {
            $llmSummary = $this->aiClient->complete(
                'You are a business document analyst. Provide a concise 3-sentence executive summary of the document text.',
                mb_substr($text, 0, 12000)
            );
            if ($llmSummary !== null && trim($llmSummary) !== '') {
                $summary = trim($llmSummary);
                $providerLabel = $this->aiClient->activeProviderLabel();
            }
        }
        $structured = match ($jobType) {
            'extract_invoice' => $this->extractInvoiceData($text),
            'analyze_contract' => $this->analyzeContract($text),
            'classify' => [
                'category' => $classification,
                'detected_dates' => $this->extractDates($text),
                'suggested_tags' => $this->suggestTags($classification, $text),
                'word_count' => str_word_count($text),
            ],
            'ocr_extract' => [
                'word_count' => str_word_count($text),
                'character_count' => mb_strlen($text),
                'detected_emails' => $this->extractEmails($text),
                'detected_dates' => $this->extractDates($text),
            ],
            default => [
                'category' => $classification,
                'key_points' => $this->extractKeyPoints($text),
                'detected_dates' => $this->extractDates($text),
                'word_count' => str_word_count($text),
            ],
        };

        $job = AiDocumentJob::create([
            'organization_id' => $organization->id,
            'document_id' => $document->id,
            'user_id' => $user->id,
            'job_type' => $jobType,
            'status' => 'completed',
            'extracted_text' => mb_substr($text, 0, 50000),
            'summary' => $summary,
            'structured_data' => $structured,
            'classification' => $classification,
            'pages_processed' => max(1, $pages),
            'provider' => $providerLabel,
            'completed_at' => now(),
        ]);

        $this->auditLogger->log("ai_processing.{$jobType}", $organization, $user, $job, [
            'document_id' => $document->id,
            'classification' => $classification,
            'pages' => $pages,
        ]);

        return $job;
    }

    /**
     * @return array{text: string, pages: int}
     */
    private function extractText(Document $document): array
    {
        $disk = $this->workspaceStorage->disk($document->storage_disk);
        if (! $disk->exists($document->storage_path)) {
            throw new RuntimeException('Document file could not be read from storage.');
        }

        $ext = strtolower($document->extension);
        $raw = $disk->get($document->storage_path);

        if ($ext === 'pdf') {
            $parser = new PdfParser;
            $pdf = $parser->parseContent($raw);
            $pages = $pdf->getPages();

            return [
                'text' => trim($pdf->getText()),
                'pages' => max(1, count($pages)),
            ];
        }

        if ($ext === 'docx') {
            $tmp = storage_path('app/private/tmp/ai_'.Str::uuid().'.docx');
            File::ensureDirectoryExists(dirname($tmp));
            file_put_contents($tmp, $raw);
            $text = '';
            $zip = new ZipArchive;
            if ($zip->open($tmp) === true) {
                $xml = $zip->getFromName('word/document.xml') ?: '';
                $text = trim(strip_tags(str_replace(['</w:p>', '</w:tr>'], "\n", $xml)));
                $zip->close();
            }
            @unlink($tmp);

            return ['text' => $text, 'pages' => max(1, (int) ceil(max(1, str_word_count($text)) / 350))];
        }

        if (in_array($ext, ['txt', 'csv'], true)) {
            return ['text' => trim($raw), 'pages' => 1];
        }

        return [
            'text' => "Binary file ({$document->name}, .{$ext}). Upload a PDF, DOCX, TXT, or CSV file for full text analysis.",
            'pages' => 1,
        ];
    }

    private function classifyDocument(string $filename, string $text): string
    {
        $haystack = strtolower($filename.' '.$text);

        $rules = [
            'Invoice / Receipt' => ['invoice', 'subtotal', 'vat', 'trn', 'amount due', 'bill to', 'receipt'],
            'Contract / Agreement' => ['agreement', 'whereas', 'indemnify', 'termination', 'confidential', 'governing law', 'party'],
            'Trade License / Corporate' => ['trade license', 'commercial license', 'memorandum of association', 'certificate of incorporation', 'chamber of commerce'],
            'Identity / Immigration' => ['passport', 'emirates id', 'visa', 'nationality', 'date of birth', 'expiry date'],
            'Financial / Bank Statement' => ['bank statement', 'opening balance', 'closing balance', 'iban', 'account number', 'credit', 'debit'],
            'HR / Employment' => ['employment', 'offer letter', 'salary', 'probation', 'employee', 'notice period'],
        ];

        $best = 'General Business Document';
        $bestScore = 0;

        foreach ($rules as $category => $keywords) {
            $score = 0;
            foreach ($keywords as $kw) {
                if (str_contains($haystack, $kw)) {
                    $score++;
                }
            }
            if ($score > $bestScore) {
                $bestScore = $score;
                $best = $category;
            }
        }

        return $best;
    }

    private function summarizeText(string $text, string $filename): string
    {
        $clean = trim(preg_replace('/\s+/', ' ', $text) ?? '');
        if ($clean === '') {
            return "No selectable text found in \"{$filename}\".";
        }

        $sentences = preg_split('/(?<=[.!?])\s+/', $clean) ?: [];
        $picked = array_slice(array_filter($sentences, fn ($s) => mb_strlen(trim($s)) > 20), 0, 3);

        if (empty($picked)) {
            return mb_substr($clean, 0, 320).(mb_strlen($clean) > 320 ? '...' : '');
        }

        return implode(' ', $picked);
    }

    private function extractKeyPoints(string $text): array
    {
        $lines = preg_split('/\r\n|\r|\n/', $text) ?: [];
        $points = [];
        foreach ($lines as $line) {
            $t = trim($line);
            if (mb_strlen($t) >= 25 && mb_strlen($t) <= 180) {
                $points[] = $t;
                if (count($points) >= 5) {
                    break;
                }
            }
        }

        return $points;
    }

    private function extractInvoiceData(string $text): array
    {
        preg_match('/(?:invoice\s*(?:#|no\.?|number)?\s*[:#-]?\s*)([A-Z0-9\-\/]{3,24})/i', $text, $invMatch);
        preg_match('/(?:total|amount\s*due|grand\s*total)\s*[:]?\s*(USD|AED|EUR|GBP|\$)?\s*([0-9,]+(?:\.[0-9]{2})?)/i', $text, $totalMatch);
        preg_match('/(?:trn|vat\s*(?:id|no\.?|number)?)\s*[:]?\s*([A-Z0-9\-]{6,20})/i', $text, $vatMatch);

        return [
            'invoice_number' => $invMatch[1] ?? 'Not detected',
            'currency' => $totalMatch[1] ?? 'USD',
            'total_amount' => $totalMatch[2] ?? 'Not detected',
            'tax_id_or_trn' => $vatMatch[1] ?? 'Not detected',
            'detected_dates' => $this->extractDates($text),
            'vendor_emails' => $this->extractEmails($text),
        ];
    }

    private function analyzeContract(string $text): array
    {
        $lower = strtolower($text);
        $clauses = [
            'Confidentiality / NDA' => str_contains($lower, 'confidential') || str_contains($lower, 'non-disclosure'),
            'Termination Clause' => str_contains($lower, 'terminat'),
            'Auto-Renewal' => str_contains($lower, 'auto-renew') || str_contains($lower, 'automatic renewal') || str_contains($lower, 'renew'),
            'Liability / Indemnity' => str_contains($lower, 'indemnif') || str_contains($lower, 'liability'),
            'Governing Law / Jurisdiction' => str_contains($lower, 'governing law') || str_contains($lower, 'jurisdiction'),
            'Payment Terms' => str_contains($lower, 'payment') || str_contains($lower, 'net 30') || str_contains($lower, 'fees'),
        ];

        $risks = [];
        if ($clauses['Auto-Renewal']) {
            $risks[] = 'Auto-renewal language detected — consider setting a Renewal Reminder.';
        }
        if (! $clauses['Termination Clause']) {
            $risks[] = 'No explicit termination clause detected.';
        }
        if (! $clauses['Liability / Indemnity']) {
            $risks[] = 'No liability cap or indemnity clause detected.';
        }

        return [
            'clauses_detected' => $clauses,
            'risk_flags' => $risks,
            'detected_dates' => $this->extractDates($text),
        ];
    }

    private function extractDates(string $text): array
    {
        preg_match_all('/\b(\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4})\b/i', $text, $m);

        return array_values(array_unique(array_slice($m[1] ?? [], 0, 8)));
    }

    private function extractEmails(string $text): array
    {
        preg_match_all('/[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}/i', $text, $m);

        return array_values(array_unique(array_slice($m[0] ?? [], 0, 5)));
    }

    private function suggestTags(string $classification, string $text): array
    {
        $tags = [explode(' ', $classification)[0]];
        if (str_contains(strtolower($text), 'urgent')) {
            $tags[] = 'Urgent';
        }
        if (str_contains(strtolower($text), 'vat') || str_contains(strtolower($text), 'tax')) {
            $tags[] = 'Tax';
        }
        if (str_contains(strtolower($text), 'renew') || str_contains(strtolower($text), 'expir')) {
            $tags[] = 'Renewal';
        }

        return array_values(array_unique($tags));
    }
}
