<?php

namespace App\Modules\PdfTools\Services;

use RuntimeException;
use setasign\Fpdi\Fpdi;
use setasign\Fpdi\PdfParser\Type\PdfIndirectObjectReference;
use setasign\Fpdi\PdfParser\Type\PdfType;
use Smalot\PdfParser\Parser;

class EditablePdf extends Fpdi
{
    /** @var array<int, string> */
    private array $sourceFonts = [];

    private ?array $sourcePages = null;

    private bool $hasHighlights = false;

    public function highlight(float $x, float $y, float $width, float $height): void
    {
        $this->hasHighlights = true;
        $this->PDFVersion = max($this->PDFVersion, '1.4');
        $this->_out('q /Highlight gs');
        $this->Rect($x, $y, $width, $height, 'F');
        $this->_out('Q');
    }

    public function originalText(string $path, int $page, string $name, string $text, float $size, float $x, float $baseline): void
    {
        $reader = $this->getPdfReader($this->currentReaderId);
        $parser = $reader->getParser();
        $resources = PdfType::resolve($reader->getPage($page)->getAttribute('Resources'), $parser);
        if (! isset($resources->value['Font']) || $name === '') {
            throw new RuntimeException('Cannot identify the original font. Select a replacement font explicitly.');
        }
        $fonts = PdfType::resolve($resources->value['Font'], $parser);
        $matches = [];
        foreach ($fonts->value as $key => $ref) {
            if (! $ref instanceof PdfIndirectObjectReference) {
                continue;
            }
            $font = PdfType::resolve($ref, $parser);
            $base = $font->value['BaseFont']->value ?? '';
            if ($base === $name || preg_replace('/^[A-Z]{6}\+/', '', $base) === $name) {
                $matches[$ref->value] = [$key, $font];
            }
        }
        if (count($matches) !== 1) {
            throw new RuntimeException('Cannot identify the original font. Select a replacement font explicitly.');
        }

        $object = array_key_first($matches);
        [$key, $font] = $matches[$object];
        $encoding = $font->value['Encoding']->value ?? '';
        $composite = ($font->value['Subtype']->value ?? '') === 'Type0';
        $bytes = '';
        if (isset($font->value['ToUnicode']) && (! $composite || $encoding === 'Identity-H')) {
            $this->sourcePages ??= (new Parser)->parseFile($path)->getPages();
            $map = array_flip($this->sourcePages[$page - 1]->getFont((string) $key)?->loadTranslateTable() ?? []);
            foreach (mb_str_split($text) as $char) {
                $code = $map[$char] ?? null;
                if ($code === null || $code > ($composite ? 65535 : 255)) {
                    throw new RuntimeException('The original PDF font lacks a required character. Choose a different font or edit the text.');
                }
                $bytes .= pack($composite ? 'n' : 'C', $code);
            }
        } elseif (! $composite && $encoding === 'WinAnsiEncoding' && ! str_contains($font->value['BaseFont']->value, '+')) {
            $bytes = @iconv('UTF-8', 'Windows-1252', $text);
        }
        if (! is_string($bytes) || $bytes === '') {
            throw new RuntimeException('This font encoding cannot represent the edit. Choose a replacement font.');
        }

        $this->sourceFonts[$object] = $this->currentReaderId;
        $this->_out(sprintf('q %s BT /Fsrc%d %.4F Tf %.4F %.4F Td <%s> Tj ET Q',
            $this->TextColor, $object, $size, $x * $this->k, ($this->h - $baseline) * $this->k, bin2hex($bytes)));
    }

    /** FPDI copies the imported font objects before FPDF writes the shared resource dictionary. */
    protected function _putresourcedict(): void
    {
        foreach ($this->sourceFonts as $object => $reader) {
            $this->fonts['src'.$object] = ['i' => 'src'.$object, 'n' => $this->objectMap[$reader][$object]];
        }
        parent::_putresourcedict();
        if ($this->hasHighlights) {
            $this->_put('/ExtGState << /Highlight << /Type /ExtGState /BM /Multiply /ca 0.60 >> >>');
        }
    }
}
