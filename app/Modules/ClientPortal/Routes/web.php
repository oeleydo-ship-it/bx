<?php

use App\Modules\ClientPortal\Http\Controllers\ClientPortalController;
use App\Modules\ClientPortal\Http\Controllers\ExternalPortalController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

// External Branded Client Upload Portal (high-entropy revocable token auth, rate limited)
Route::prefix('/portal/{token}')->middleware('throttle:60,1')->group(function () {
    Route::get('/', [ExternalPortalController::class, 'show'])->name('portal.show');
    Route::post('/otp/send', [ExternalPortalController::class, 'sendOtp'])->name('portal.otp.send');
    Route::post('/otp/verify', [ExternalPortalController::class, 'verifyOtp'])->name('portal.otp.verify');
    Route::post('/items/{item}/upload', [ExternalPortalController::class, 'upload'])->name('portal.upload');
    Route::post('/form-submit', [ExternalPortalController::class, 'submitForm'])->name('portal.form-submit');
});

// Client Portal Application routes (entitlement & permission gated)
Route::middleware(['auth', 'org', 'app.access:client-portal'])
    ->prefix('/app/client-portal')
    ->name('client-portal.')
    ->group(function () {
        Route::get('/', [ClientPortalController::class, 'overview'])->name('overview');

        // Clients
        Route::get('/clients', [ClientPortalController::class, 'clients'])->name('clients.index');
        Route::post('/clients', [ClientPortalController::class, 'storeClient'])->name('clients.store');
        Route::get('/clients/{client}', [ClientPortalController::class, 'showClient'])->name('clients.show');
        Route::put('/clients/{client}', [ClientPortalController::class, 'updateClient'])->name('clients.update');

        // Document Requests
        Route::get('/requests', [ClientPortalController::class, 'requests'])->name('requests.index');
        Route::post('/requests', [ClientPortalController::class, 'storeRequest'])->name('requests.store');
        Route::get('/requests/{documentRequest}', [ClientPortalController::class, 'showRequest'])->name('requests.show');
        Route::post('/requests/{documentRequest}/portal-link', [ClientPortalController::class, 'regeneratePortalLink'])->name('requests.portal-link');
        Route::post('/requests/{documentRequest}/cancel', [ClientPortalController::class, 'cancelRequest'])->name('requests.cancel');
        Route::post('/requests/{documentRequest}/remind', [ClientPortalController::class, 'sendReminderNow'])->name('requests.remind');
        Route::post('/requests/{documentRequest}/toggle-reminders', [ClientPortalController::class, 'toggleReminders'])->name('requests.toggle-reminders');
        Route::get('/requests/{documentRequest}/download-zip', [ClientPortalController::class, 'downloadZip'])->name('requests.download-zip');
        Route::delete('/tokens/{token}', [ClientPortalController::class, 'revokePortalLink'])->name('tokens.revoke');

        // Submissions & Reviews
        Route::get('/submissions', fn (Request $r) => app(ClientPortalController::class)->reviews($r, 'all'))->name('submissions');
        Route::get('/pending-reviews', fn (Request $r) => app(ClientPortalController::class)->reviews($r, 'pending'))->name('pending-reviews');
        Route::post('/submissions/{submission}/review', [ClientPortalController::class, 'reviewSubmission'])->name('submissions.review');

        // Templates, Reminders, Activity
        Route::get('/templates', [ClientPortalController::class, 'templates'])->name('templates.index');
        Route::post('/templates', [ClientPortalController::class, 'storeTemplate'])->name('templates.store');
        Route::delete('/templates/{template}', [ClientPortalController::class, 'destroyTemplate'])->name('templates.destroy');
        Route::get('/reminders', [ClientPortalController::class, 'reminders'])->name('reminders');
        Route::get('/activity', [ClientPortalController::class, 'activity'])->name('activity');
        Route::redirect('/settings', '/app/client-portal/collection-settings')->name('settings');
        Route::get('/collection-settings', [ClientPortalController::class, 'collectionSettings'])->name('collection-settings');
        Route::put('/collection-settings', [ClientPortalController::class, 'updateCollectionSettings'])->name('collection-settings.update');
    });
