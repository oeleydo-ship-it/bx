<?php

use App\Core\Http\Controllers\AiChatController;
use App\Core\Http\Controllers\Auth\AuthController;
use App\Core\Http\Controllers\BillingController;
use App\Core\Http\Controllers\DashboardController;
use App\Core\Http\Controllers\OrganizationController;
use App\Core\Http\Controllers\ProfileController;
use App\Core\Http\Controllers\RoleController;
use App\Core\Http\Controllers\SetupController;
use App\Shared\Billing\StripeWebhookController;
use Illuminate\Support\Facades\Route;

// Verified Stripe Webhooks (CSRF-exempt in bootstrap/app.php)
Route::post('/webhooks/stripe', [StripeWebhookController::class, 'handle'])->name('webhooks.stripe');

// First-run setup: creates the Super Admin account on a fresh installation
Route::get('/setup', [SetupController::class, 'show'])->name('setup.show');
Route::post('/setup', [SetupController::class, 'store'])->middleware('throttle:10,1')->name('setup.store');

// Public landing redirects to dashboard or login
Route::get('/', function () {
    return auth()->check()
        ? redirect()->route('dashboard')
        : redirect()->route('login');
})->name('home');

// Guest authentication routes
Route::middleware('guest')->group(function () {
    Route::get('/login', [AuthController::class, 'showLogin'])->name('login');
    Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:10,1');
    Route::get('/register', [AuthController::class, 'showRegister'])->name('register');
    Route::post('/register', [AuthController::class, 'register'])->middleware('throttle:10,1');
    Route::get('/forgot-password', [AuthController::class, 'showForgotPassword'])->name('password.request');
    Route::post('/forgot-password', [AuthController::class, 'sendResetLink'])->name('password.email');
    Route::get('/reset-password/{token}', [AuthController::class, 'showResetPassword'])->name('password.reset');
    Route::post('/reset-password', [AuthController::class, 'resetPassword'])->name('password.update');
});

// Authenticated routes (without requiring an org yet)
Route::middleware('auth')->group(function () {
    Route::post('/logout', [AuthController::class, 'logout'])->name('logout');

    Route::get('/email/verify', [AuthController::class, 'verificationNotice'])->name('verification.notice');
    Route::get('/email/verify/{id}/{hash}', [AuthController::class, 'verifyEmail'])
        ->middleware(['signed', 'throttle:6,1'])
        ->name('verification.verify');
    Route::post('/email/verification-notification', [AuthController::class, 'resendVerification'])
        ->middleware('throttle:6,1')
        ->name('verification.send');

    Route::get('/organizations/create', [OrganizationController::class, 'create'])->name('organizations.create');
    Route::post('/organizations', [OrganizationController::class, 'store'])->name('organizations.store');
    Route::post('/organizations/{organization}/switch', [OrganizationController::class, 'switch'])->name('organizations.switch');
    Route::get('/invitations/{token}', [OrganizationController::class, 'acceptInvitation'])->name('invitations.accept');
});

// Core Platform authenticated + organization-scoped routes
Route::middleware(['auth', 'org'])->group(function () {
    // Main Application Launcher Dashboard, Unified Search & Workspace AI Assistant
    Route::get('/dashboard', [DashboardController::class, 'index'])->name('dashboard');
    Route::get('/search', [DashboardController::class, 'search'])->name('search');
    Route::get('/ai-chat/briefing', [AiChatController::class, 'briefing'])->name('ai-chat.briefing');
    Route::post('/ai-chat/message', [AiChatController::class, 'message'])->name('ai-chat.message');

    // Notifications
    Route::get('/notifications', [DashboardController::class, 'notifications'])->name('notifications.index');
    Route::post('/notifications/{id}/read', [DashboardController::class, 'markNotificationRead'])->name('notifications.read');
    Route::post('/notifications/read-all', [DashboardController::class, 'markAllNotificationsRead'])->name('notifications.read-all');

    // User Settings
    Route::get('/settings/profile', [ProfileController::class, 'edit'])->name('settings.profile');
    Route::put('/settings/profile', [ProfileController::class, 'update'])->name('settings.profile.update');
    Route::put('/settings/password', [ProfileController::class, 'updatePassword'])->name('settings.password.update');
    Route::post('/settings/two-factor/initiate', [ProfileController::class, 'initiateTwoFactor'])->name('settings.2fa.initiate');
    Route::post('/settings/two-factor/confirm', [ProfileController::class, 'confirmTwoFactor'])->name('settings.2fa.confirm');
    Route::delete('/settings/two-factor', [ProfileController::class, 'disableTwoFactor'])->name('settings.2fa.disable');
    Route::delete('/settings/sessions/{sessionId}', [ProfileController::class, 'revokeSession'])->name('settings.sessions.destroy');

    // Organization Settings
    Route::prefix('/settings/organization')->name('organization.')->group(function () {
        Route::get('/', [OrganizationController::class, 'settings'])->name('settings');
        Route::put('/', [OrganizationController::class, 'updateSettings'])->name('settings.update');
        Route::get('/members', [OrganizationController::class, 'members'])->name('members');
        Route::post('/invitations', [OrganizationController::class, 'invite'])->name('invite');
        Route::put('/members/{member}', [OrganizationController::class, 'updateMemberRole'])->name('members.update');
        Route::delete('/members/{member}', [OrganizationController::class, 'removeMember'])->name('members.destroy');
        Route::get('/roles', [RoleController::class, 'index'])->name('roles');
        Route::post('/roles', [RoleController::class, 'store'])->name('roles.store');
        Route::put('/roles/{role}', [RoleController::class, 'update'])->name('roles.update');
        Route::delete('/roles/{role}', [RoleController::class, 'destroy'])->name('roles.destroy');
        Route::get('/audit-logs', [OrganizationController::class, 'auditLogs'])->name('audit-logs');
        Route::get('/billing', [BillingController::class, 'index'])->name('billing');
        Route::post('/billing/subscribe', [BillingController::class, 'subscribe'])->name('billing.subscribe');
        Route::post('/billing/cancel', [BillingController::class, 'cancel'])->name('billing.cancel');
    });

});

// Modular Application Routes (loaded when present)
foreach ([
    app_path('Modules/Documents/Routes/web.php'),
    app_path('Modules/ClientPortal/Routes/web.php'),
    app_path('Modules/FormBuilder/Routes/web.php'),
    app_path('Modules/PdfTools/Routes/web.php'),
    app_path('Modules/AiProcessing/Routes/web.php'),
    app_path('Modules/DigitalSignatures/Routes/web.php'),
    app_path('Modules/DocumentGenerator/Routes/web.php'),
    app_path('Modules/RenewalReminders/Routes/web.php'),
    app_path('Modules/WorkflowAutomation/Routes/web.php'),
    app_path('Modules/Admin/Routes/web.php'),
] as $moduleRoutes) {
    if (file_exists($moduleRoutes)) {
        require $moduleRoutes;
    }
}
