<?php

use App\Modules\RenewalReminders\Http\Controllers\RenewalReminderController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth', 'org', 'app.access:renewal-reminders'])
    ->prefix('/app/renewals')
    ->name('renewals.')
    ->group(function () {
        Route::get('/', [RenewalReminderController::class, 'index'])->name('index');
        Route::get('/create', [RenewalReminderController::class, 'create'])->name('create')->middleware('permission:renewals.manage');
        Route::post('/', [RenewalReminderController::class, 'store'])->name('store')->middleware('permission:renewals.manage');

        Route::get('/{reminder}', [RenewalReminderController::class, 'show'])->name('show');
        Route::put('/{reminder}', [RenewalReminderController::class, 'update'])->name('update')->middleware('permission:renewals.manage');
        Route::patch('/{reminder}/status', [RenewalReminderController::class, 'updateStatus'])->name('status.update')->middleware('permission:renewals.manage');
        Route::put('/{reminder}/checklist', [RenewalReminderController::class, 'updateChecklist'])->name('checklist.update')->middleware('permission:renewals.manage');

        Route::post('/{reminder}/notes', [RenewalReminderController::class, 'storeNote'])->name('notes.store')->middleware('permission:renewals.manage');
        Route::delete('/{reminder}/notes/{note}', [RenewalReminderController::class, 'destroyNote'])->name('notes.destroy')->middleware('permission:renewals.manage');

        Route::post('/{reminder}/documents', [RenewalReminderController::class, 'attachDocument'])->name('documents.store')->middleware('permission:renewals.manage');
        Route::post('/{reminder}/documents/{document}/primary', [RenewalReminderController::class, 'setPrimaryDocument'])->name('documents.primary')->middleware('permission:renewals.manage');
        Route::delete('/{reminder}/documents/{document}', [RenewalReminderController::class, 'detachDocument'])->name('documents.destroy')->middleware('permission:renewals.manage');
        Route::get('/{reminder}/documents/{document}/preview', [RenewalReminderController::class, 'previewDocument'])->name('documents.preview');
        Route::get('/{reminder}/documents/{document}/download', [RenewalReminderController::class, 'downloadDocument'])->name('documents.download');

        Route::post('/{reminder}/renew', [RenewalReminderController::class, 'markRenewed'])->name('renew')->middleware('permission:renewals.manage');
        Route::post('/{reminder}/dismiss', [RenewalReminderController::class, 'dismiss'])->name('dismiss')->middleware('permission:renewals.manage');
        Route::post('/{reminder}/notify', [RenewalReminderController::class, 'sendNow'])->name('notify')->middleware('permission:renewals.manage');
        Route::delete('/{reminder}', [RenewalReminderController::class, 'destroy'])->name('destroy')->middleware('permission:renewals.delete');
    });
