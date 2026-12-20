<?php

use App\Modules\PdfTools\Http\Controllers\PdfToolsController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth', 'org', 'app.access:pdf-tools'])
    ->prefix('/app/pdf-tools')
    ->name('pdf-tools.')
    ->group(function () {
        Route::get('/', fn (Request $r) => app(PdfToolsController::class)->index($r, 'overview'))->name('overview');
        Route::get('/documents/search', [PdfToolsController::class, 'searchDocuments'])->name('documents.search');

        Route::get('/merge', fn (Request $r) => app(PdfToolsController::class)->index($r, 'merge'))->name('merge.view');
        Route::get('/split', fn (Request $r) => app(PdfToolsController::class)->index($r, 'split'))->name('split.view');
        Route::get('/watermark', fn (Request $r) => app(PdfToolsController::class)->index($r, 'watermark'))->name('watermark.view');
        Route::get('/rotate', fn (Request $r) => app(PdfToolsController::class)->index($r, 'rotate'))->name('rotate.view');
        Route::get('/page-numbers', fn (Request $r) => app(PdfToolsController::class)->index($r, 'page-numbers'))->name('page-numbers.view');
        Route::get('/images-to-pdf', fn (Request $r) => app(PdfToolsController::class)->index($r, 'images-to-pdf'))->name('images-to-pdf.view');
        Route::get('/office-to-pdf', fn (Request $r) => app(PdfToolsController::class)->index($r, 'office-to-pdf'))->name('office-to-pdf.view');
        Route::get('/compress', fn (Request $r) => app(PdfToolsController::class)->index($r, 'compress'))->name('compress.view');
        Route::get('/pdf-to-word', fn (Request $r) => app(PdfToolsController::class)->index($r, 'pdf-to-word'))->name('pdf-to-word.view');
        Route::get('/editor', fn (Request $r) => app(PdfToolsController::class)->index($r, 'editor'))->name('editor.view');

        Route::post('/merge', [PdfToolsController::class, 'merge'])->name('merge');
        Route::post('/split', [PdfToolsController::class, 'split'])->name('split');
        Route::post('/rotate', [PdfToolsController::class, 'rotate'])->name('rotate');
        Route::post('/watermark', [PdfToolsController::class, 'watermark'])->name('watermark');
        Route::post('/page-numbers', [PdfToolsController::class, 'pageNumbers'])->name('page-numbers');
        Route::post('/compress', [PdfToolsController::class, 'compress'])->name('compress');
        Route::post('/images-to-pdf', [PdfToolsController::class, 'imagesToPdf'])->name('images-to-pdf');
        Route::post('/office-to-pdf', [PdfToolsController::class, 'officeToPdf'])->name('office-to-pdf');
        Route::post('/pdf-to-word', [PdfToolsController::class, 'pdfToWord'])->name('pdf-to-word');
        Route::post('/editor', [PdfToolsController::class, 'editPdf'])->name('editor');
    });
