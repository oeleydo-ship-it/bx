<?php

use App\Modules\WorkflowAutomation\Http\Controllers\WorkflowAutomationController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth', 'org', 'app.access:workflow-automation'])
    ->prefix('/app/workflow-automation')
    ->name('workflow-automation.')
    ->group(function () {
        Route::get('/', [WorkflowAutomationController::class, 'queue'])->name('queue');
        Route::get('/runs', [WorkflowAutomationController::class, 'runs'])->name('runs');
        Route::get('/runs/{run}', [WorkflowAutomationController::class, 'showRun'])->name('runs.show');
        Route::post('/runs/{run}/steps/{step}/decision', [WorkflowAutomationController::class, 'decide'])
            ->middleware('throttle:30,1')
            ->name('runs.decide');
        Route::post('/runs/{run}/cancel', [WorkflowAutomationController::class, 'cancel'])->name('runs.cancel');
        Route::post('/runs/{run}/retry', [WorkflowAutomationController::class, 'retry'])->name('runs.retry');

        Route::get('/workflows', [WorkflowAutomationController::class, 'workflows'])->name('workflows');
        Route::get('/workflows/create', [WorkflowAutomationController::class, 'create'])->name('workflows.create');
        Route::post('/workflows', [WorkflowAutomationController::class, 'store'])->name('workflows.store');
        Route::get('/workflows/{workflow}/edit', [WorkflowAutomationController::class, 'edit'])->name('workflows.edit');
        Route::put('/workflows/{workflow}', [WorkflowAutomationController::class, 'update'])->name('workflows.update');
        Route::patch('/workflows/{workflow}/status', [WorkflowAutomationController::class, 'updateStatus'])->name('workflows.status');
        Route::post('/workflows/{workflow}/runs', [WorkflowAutomationController::class, 'start'])
            ->middleware('throttle:30,1')
            ->name('workflows.start');

        Route::get('/documents/search', [WorkflowAutomationController::class, 'searchDocuments'])->name('documents.search');
    });
