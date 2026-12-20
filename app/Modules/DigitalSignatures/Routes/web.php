<?php

use App\Modules\DigitalSignatures\Http\Controllers\DigitalSignaturesController;
use App\Modules\DigitalSignatures\Http\Controllers\ExternalSignController;
use Illuminate\Support\Facades\Route;

// External Signing Portal (/sign/{token})
Route::prefix('/sign/{token}')->middleware('throttle:60,1')->group(function () {
    Route::get('/', [ExternalSignController::class, 'show'])->name('signatures.external.show');
    Route::get('/preview', [ExternalSignController::class, 'previewPdf'])->name('signatures.external.preview');
    Route::get('/download', [ExternalSignController::class, 'downloadSignedPdf'])->name('signatures.external.download');
    Route::post('/submit', [ExternalSignController::class, 'sign'])->name('signatures.external.sign');
    Route::post('/decline', [ExternalSignController::class, 'decline'])->name('signatures.external.decline');
});

// Digital Signatures Application
Route::middleware(['auth', 'org', 'app.access:digital-signatures'])
    ->prefix('/app/digital-signatures')
    ->name('digital-signatures.')
    ->group(function () {
        Route::get('/', [DigitalSignaturesController::class, 'index'])->name('index');
        Route::get('/create', [DigitalSignaturesController::class, 'create'])->name('create')->middleware('permission:signatures.send');
        Route::get('/documents/search', [DigitalSignaturesController::class, 'searchDocuments'])->name('documents.search')->middleware('permission:signatures.send');
        Route::post('/', [DigitalSignaturesController::class, 'store'])->name('store')->middleware('permission:signatures.send');
        Route::post('/{signatureRequest}/signers/{signer}/link', [DigitalSignaturesController::class, 'regenerateSignerLink'])
            ->name('signers.link')->middleware('permission:signatures.send');
        Route::post('/{signatureRequest}/void', [DigitalSignaturesController::class, 'void'])->name('void')->middleware('permission:signatures.void');
    });
