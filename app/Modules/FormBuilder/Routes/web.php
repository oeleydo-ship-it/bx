<?php

use App\Modules\FormBuilder\Http\Controllers\FormBuilderController;
use App\Modules\FormBuilder\Http\Controllers\PublicFormController;
use Illuminate\Support\Facades\Route;

// Standalone Public Form URL (separate from Document Request /portal/{token})
Route::prefix('/forms/{token}')->middleware('throttle:60,1')->group(function () {
    Route::get('/', [PublicFormController::class, 'show'])->name('portal-form.public.show');
    Route::post('/', [PublicFormController::class, 'submit'])->name('portal-form.public.submit');
});

Route::middleware(['auth', 'org', 'app.access:forms'])
    ->prefix('/app/forms')
    ->name('forms.')
    ->group(function () {
        Route::get('/', [FormBuilderController::class, 'overview'])->name('overview');
        Route::get('/list', [FormBuilderController::class, 'index'])->name('index');
        Route::get('/create', [FormBuilderController::class, 'create'])->name('create');
        Route::post('/', [FormBuilderController::class, 'store'])->name('store');
        Route::get('/templates', [FormBuilderController::class, 'templates'])->name('templates');
        Route::post('/templates', [FormBuilderController::class, 'storeTemplate'])->name('templates.store');
        Route::delete('/templates/{template}', [FormBuilderController::class, 'destroyTemplate'])->name('templates.destroy');
        Route::get('/submissions', [FormBuilderController::class, 'submissions'])->name('submissions.index');
        Route::get('/submissions/export', [FormBuilderController::class, 'exportSubmissions'])->name('submissions.export');
        Route::get('/submissions/{submission}', [FormBuilderController::class, 'showSubmission'])->name('submissions.show');
        Route::get('/submissions/{submission}/export', [FormBuilderController::class, 'exportSubmission'])->name('submissions.export-single');
        Route::delete('/submissions/{submission}', [FormBuilderController::class, 'destroySubmission'])->name('submissions.destroy');
        Route::get('/analytics', [FormBuilderController::class, 'analytics'])->name('analytics');
        Route::get('/integrations', [FormBuilderController::class, 'integrations'])->name('integrations');
        Route::get('/notifications', [FormBuilderController::class, 'notifications'])->name('notifications');
        Route::get('/settings', [FormBuilderController::class, 'settings'])->name('settings');
        Route::put('/settings', [FormBuilderController::class, 'updateSettings'])->name('settings.update');
        Route::get('/{form}/edit', [FormBuilderController::class, 'edit'])->name('edit');
        Route::put('/{form}', [FormBuilderController::class, 'update'])->name('update');
        Route::post('/{form}/duplicate', [FormBuilderController::class, 'duplicate'])->name('duplicate');
        Route::post('/{form}/public-link', [FormBuilderController::class, 'generatePublicLink'])->name('public-link.generate');
        Route::delete('/{form}/public-link', [FormBuilderController::class, 'revokePublicLink'])->name('public-link.revoke');
        Route::delete('/{form}', [FormBuilderController::class, 'destroy'])->name('destroy');
    });
