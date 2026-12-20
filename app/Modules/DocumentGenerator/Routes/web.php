<?php

use App\Modules\DocumentGenerator\Http\Controllers\DocumentGeneratorController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth', 'org', 'app.access:document-generator'])
    ->prefix('/app/document-generator')
    ->name('document-generator.')
    ->group(function () {
        Route::get('/', [DocumentGeneratorController::class, 'index'])->name('index');
        Route::post('/generate', [DocumentGeneratorController::class, 'generate'])->name('generate');
        Route::post('/templates', [DocumentGeneratorController::class, 'storeTemplate'])->name('templates.store');
    });
