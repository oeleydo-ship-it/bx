<?php

use App\Modules\AiProcessing\Http\Controllers\AiProcessingController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth', 'org', 'app.access:ai-processing'])
    ->prefix('/app/ai-processing')
    ->name('ai-processing.')
    ->group(function () {
        Route::get('/', [AiProcessingController::class, 'index'])->name('index');
        Route::post('/analyze', [AiProcessingController::class, 'analyze'])->name('analyze');
    });
