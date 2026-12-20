<?php

use App\Modules\Admin\Http\Controllers\AdminController;
use App\Modules\Admin\Http\Controllers\StorageSettingsController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth', 'superadmin'])
    ->prefix('/admin')
    ->name('admin.')
    ->group(function () {
        Route::get('/', [AdminController::class, 'overview'])->name('overview');
        Route::get('/organizations', [AdminController::class, 'organizations'])->name('organizations');
        Route::get('/users', [AdminController::class, 'users'])->name('users');
        Route::get('/applications', [AdminController::class, 'applications'])->name('applications');
        Route::put('/applications/{application}', [AdminController::class, 'updateApplication'])->name('applications.update');
        Route::get('/plans', [AdminController::class, 'plans'])->name('plans');
        Route::post('/plans', [AdminController::class, 'storePlan'])->name('plans.store');
        Route::put('/plans/{plan}', [AdminController::class, 'updatePlan'])->name('plans.update');
        Route::get('/ai-settings', [AdminController::class, 'aiSettings'])->name('ai-settings');
        Route::put('/ai-settings', [AdminController::class, 'updateAiSettings'])->name('ai-settings.update');
        Route::post('/ai-settings/test', [AdminController::class, 'testAiConnection'])->name('ai-settings.test');

        Route::get('/settings/storage', [StorageSettingsController::class, 'index'])->name('settings.storage');
        Route::post('/settings/storage/profiles', [StorageSettingsController::class, 'store'])->name('settings.storage.store');
        Route::put('/settings/storage', [StorageSettingsController::class, 'update'])->name('settings.storage.update');
        Route::put('/plans/{plan}/storage', [StorageSettingsController::class, 'plan'])->name('plans.storage');

        // Platform Configuration
        Route::get('/settings/general', [AdminController::class, 'generalSettings'])->name('settings.general');
        Route::post('/settings/general', [AdminController::class, 'updateGeneralSettings'])->name('settings.general.update');
        Route::get('/settings/smtp', [AdminController::class, 'smtpSettings'])->name('settings.smtp');
        Route::put('/settings/smtp', [AdminController::class, 'updateSmtpSettings'])->name('settings.smtp.update');
        Route::post('/settings/smtp/test', [AdminController::class, 'testSmtp'])->name('settings.smtp.test');
        Route::get('/settings/payment-gateway', [AdminController::class, 'paymentGateway'])->name('settings.payment-gateway');
        Route::put('/settings/payment-gateway', [AdminController::class, 'updatePaymentGateway'])->name('settings.payment-gateway.update');

        // Operations, Logs, System Status & Hidden-URL Updates
        Route::get('/logs', [AdminController::class, 'logs'])->name('logs');
        Route::get('/logs/download', [AdminController::class, 'downloadLogs'])->name('logs.download');
        Route::delete('/logs', [AdminController::class, 'clearLogs'])->name('logs.clear');
        Route::get('/audit-logs', [AdminController::class, 'auditLogs'])->name('audit-logs');
        Route::get('/system-status', [AdminController::class, 'systemStatus'])->name('system-status');
        Route::get('/updates', [AdminController::class, 'updates'])->name('updates');
        Route::post('/updates/check', [AdminController::class, 'checkUpdates'])->name('updates.check');
        Route::post('/updates/install', [AdminController::class, 'installUpdate'])->name('updates.install');
    });
