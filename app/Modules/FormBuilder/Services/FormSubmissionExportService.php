<?php

namespace App\Modules\FormBuilder\Services;

use App\Modules\FormBuilder\Models\PortalFormSubmission;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use RuntimeException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;
use ZipArchive;

class FormSubmissionExportService
{
    /**
     * Export a single form submission to CSV or XLSX.
     */
    public function exportSingle(PortalFormSubmission $submission, string $format): StreamedResponse|BinaryFileResponse
    {
        $submission->loadMissing([
            'form.fields',
            'documentRequest:id,title,status',
            'client:id,name,email,company_name',
        ]);

        $headers = ['Field', 'Type', 'Response'];
        $rows = [
            ['Form Title', 'META', $submission->form?->name ?? 'Submitted Form'],
            ['Document Request', 'META', $submission->documentRequest?->title ?? 'Standalone Public Form'],
            ['Submitted By', 'META', $submission->submitted_by_name ?? $submission->client?->name ?? 'Client'],
            ['Email', 'META', $submission->submitted_by_email ?? $submission->client?->email ?? ''],
            ['Submitted At', 'META', $submission->submitted_at?->toDateTimeString() ?? ''],
        ];

        $fieldsByKey = $submission->form?->fields->keyBy('field_key') ?? collect();

        foreach (($submission->responses ?? []) as $key => $value) {
            $fieldMeta = $fieldsByKey->get($key);
            $label = $fieldMeta?->label ?? (string) $key;
            $type = strtoupper((string) ($fieldMeta?->type ?? 'TEXT'));
            $rows[] = [$label, $type, $this->formatValue($value)];
        }

        $baseName = Str::slug(
            ($submission->documentRequest?->title ?: $submission->form?->name ?: 'form-submission')
            .'-'
            .($submission->submitted_by_name ?: $submission->client?->name ?: substr($submission->id, 0, 8))
        );

        return $format === 'xlsx'
            ? $this->downloadXlsx($headers, $rows, "{$baseName}.xlsx", 'Form Submission')
            : $this->downloadCsv($headers, $rows, "{$baseName}.csv");
    }

    /**
     * Export a collection of form submissions as a tabular CSV or XLSX spreadsheet.
     *
     * @param  Collection<int, PortalFormSubmission>  $submissions
     */
    public function exportMany(Collection $submissions, string $format): StreamedResponse|BinaryFileResponse
    {
        $submissions->loadMissing([
            'form.fields',
            'documentRequest:id,title',
            'client:id,name,email',
        ]);

        // Collect all unique field keys -> labels in order of appearance
        /** @var array<string, string> $fieldColumns */
        $fieldColumns = [];
        foreach ($submissions as $submission) {
            $fieldsByKey = $submission->form?->fields->keyBy('field_key') ?? collect();
            foreach (array_keys($submission->responses ?? []) as $key) {
                if (! array_key_exists($key, $fieldColumns)) {
                    $fieldColumns[$key] = $fieldsByKey->get($key)?->label ?? (string) $key;
                }
            }
        }

        $headers = array_merge(
            ['Form Title', 'Document Request', 'Submitted By', 'Email', 'Submitted At'],
            array_values($fieldColumns)
        );

        $rows = [];
        foreach ($submissions as $submission) {
            $responses = $submission->responses ?? [];
            $row = [
                $submission->form?->name ?? 'Deleted Form',
                $submission->documentRequest?->title ?? 'Standalone Public Form',
                $submission->submitted_by_name ?? $submission->client?->name ?? 'Client',
                $submission->submitted_by_email ?? $submission->client?->email ?? '',
                $submission->submitted_at?->toDateTimeString() ?? '',
            ];

            foreach (array_keys($fieldColumns) as $fieldKey) {
                $row[] = array_key_exists($fieldKey, $responses)
                    ? $this->formatValue($responses[$fieldKey])
                    : '';
            }

            $rows[] = $row;
        }

        $baseName = 'form-submissions-'.now()->format('Y-m-d_His');

        return $format === 'xlsx'
            ? $this->downloadXlsx($headers, $rows, "{$baseName}.xlsx", 'Form Submissions')
            : $this->downloadCsv($headers, $rows, "{$baseName}.csv");
    }

    private function formatValue(mixed $value): string
    {
        if ($value === null || $value === '') {
            return '';
        }

        if (is_bool($value)) {
            return $value ? 'Yes' : 'No';
        }

        if (is_array($value)) {
            $parts = [];
            foreach ($value as $entry) {
                if (is_array($entry) && isset($entry['name'])) {
                    $parts[] = (string) $entry['name'];
                } elseif (is_scalar($entry)) {
                    $parts[] = (string) $entry;
                } elseif (is_array($entry)) {
                    $parts[] = json_encode($entry) ?: '';
                }
            }

            return implode(', ', array_filter($parts, fn (string $v) => $v !== ''));
        }

        return (string) $value;
    }

    /**
     * @param  array<int, string>  $headers
     * @param  array<int, array<int, string>>  $rows
     */
    private function downloadCsv(array $headers, array $rows, string $filename): StreamedResponse
    {
        return response()->streamDownload(function () use ($headers, $rows): void {
            $out = fopen('php://output', 'w');
            if ($out === false) {
                return;
            }
            // UTF-8 BOM so Microsoft Excel detects UTF-8 encoding cleanly
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, $headers);
            foreach ($rows as $row) {
                fputcsv($out, $row);
            }
            fclose($out);
        }, $filename, [
            'Content-Type' => 'text/csv; charset=UTF-8',
        ]);
    }

    /**
     * Build a native OOXML Excel (.xlsx) workbook using ZipArchive without external dependencies.
     *
     * @param  array<int, string>  $headers
     * @param  array<int, array<int, string>>  $rows
     */
    private function downloadXlsx(array $headers, array $rows, string $filename, string $sheetTitle): BinaryFileResponse
    {
        $tmpDir = storage_path('app/private/tmp');
        File::ensureDirectoryExists($tmpDir);
        $tmpPath = $tmpDir.DIRECTORY_SEPARATOR.'export_'.Str::uuid().'.xlsx';

        $allRows = array_merge([$headers], $rows);
        $colCount = count($headers);
        $colWidths = array_fill(0, max(1, $colCount), 14);

        foreach ($allRows as $row) {
            foreach ($row as $colIdx => $cell) {
                $len = mb_strlen((string) $cell);
                $colWidths[$colIdx] = min(60, max($colWidths[$colIdx] ?? 14, $len + 4));
            }
        }

        $safeSheetTitle = preg_replace('/[\\\\\\/?*\\[\\]:]/', '', $sheetTitle) ?: 'Sheet1';
        $safeSheetTitle = mb_substr($safeSheetTitle, 0, 31);

        $colsXml = '<cols>';
        foreach ($colWidths as $idx => $width) {
            $colNum = $idx + 1;
            $colsXml .= '<col min="'.$colNum.'" max="'.$colNum.'" width="'.$width.'" customWidth="1"/>';
        }
        $colsXml .= '</cols>';

        $sheetRowsXml = '';
        foreach ($allRows as $rowIdx => $row) {
            $excelRow = $rowIdx + 1;
            $styleAttr = $rowIdx === 0 ? ' s="1"' : '';
            $sheetRowsXml .= '<row r="'.$excelRow.'">';
            foreach ($row as $colIdx => $cell) {
                $colLetter = $this->columnLetter($colIdx);
                $escaped = htmlspecialchars((string) $cell, ENT_XML1 | ENT_QUOTES, 'UTF-8');
                $sheetRowsXml .= '<c r="'.$colLetter.$excelRow.'" t="inlineStr"'.$styleAttr.'><is><t xml:space="preserve">'.$escaped.'</t></is></c>';
            }
            $sheetRowsXml .= '</row>';
        }

        $sheetXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            .$colsXml
            .'<sheetData>'.$sheetRowsXml.'</sheetData>'
            .'</worksheet>';

        $stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            .'<fonts count="2">'
            .'<font><sz val="11"/><name val="Calibri"/></font>'
            .'<font><b/><sz val="11"/><color rgb="FF1E293B"/><name val="Calibri"/></font>'
            .'</fonts>'
            .'<fills count="3">'
            .'<fill><patternFill patternType="none"/></fill>'
            .'<fill><patternFill patternType="gray125"/></fill>'
            .'<fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/><bgColor indexed="64"/></patternFill></fill>'
            .'</fills>'
            .'<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
            .'<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
            .'<cellXfs count="2">'
            .'<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
            .'<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'
            .'</cellXfs>'
            .'</styleSheet>';

        $workbookXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
            .'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            .'<sheets><sheet name="'.htmlspecialchars($safeSheetTitle, ENT_XML1 | ENT_QUOTES, 'UTF-8').'" sheetId="1" r:id="rId1"/></sheets>'
            .'</workbook>';

        $workbookRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            .'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
            .'<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
            .'</Relationships>';

        $rootRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            .'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            .'</Relationships>';

        $contentTypesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            .'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            .'<Default Extension="xml" ContentType="application/xml"/>'
            .'<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            .'<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            .'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
            .'</Types>';

        $zip = new ZipArchive;
        if ($zip->open($tmpPath, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
            throw new RuntimeException('Unable to create Excel export archive.');
        }

        $zip->addFromString('[Content_Types].xml', $contentTypesXml);
        $zip->addFromString('_rels/.rels', $rootRelsXml);
        $zip->addFromString('xl/workbook.xml', $workbookXml);
        $zip->addFromString('xl/_rels/workbook.xml.rels', $workbookRelsXml);
        $zip->addFromString('xl/styles.xml', $stylesXml);
        $zip->addFromString('xl/worksheets/sheet1.xml', $sheetXml);
        $zip->close();

        return response()->download($tmpPath, $filename, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ])->deleteFileAfterSend(true);
    }

    private function columnLetter(int $index): string
    {
        $letter = '';
        $num = $index + 1;
        while ($num > 0) {
            $mod = ($num - 1) % 26;
            $letter = chr(65 + $mod).$letter;
            $num = intdiv($num - $mod, 26);
        }

        return $letter;
    }
}
