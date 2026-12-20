<?php

use App\Modules\Documents\Http\Controllers\DocumentsController;
use App\Modules\Documents\Http\Controllers\DocumentShareController;
use App\Modules\Documents\Http\Controllers\ExpiryReminderController;
use App\Modules\Documents\Http\Controllers\WopiController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

// Collabora Online (CODE) WOPI Host endpoints (authenticated via signed short-lived access_token)
Route::prefix('/wopi/files/{document}')->group(function () {
    Route::get('/', [WopiController::class, 'checkFileInfo'])->name('wopi.check-file-info');
    Route::get('/contents', [WopiController::class, 'getFile'])->name('wopi.get-file');
    Route::post('/contents', [WopiController::class, 'putFile'])->name('wopi.put-file');
});

// Public external share links (never expose underlying object storage path)
Route::prefix('/s/{token}')->middleware('throttle:60,1')->group(function () {
    Route::get('/', [DocumentShareController::class, 'showPublic'])->name('shares.public.show');
    Route::post('/unlock', [DocumentShareController::class, 'unlockPublic'])->name('shares.public.unlock');
    Route::get('/preview', [DocumentShareController::class, 'previewPublic'])->name('shares.public.preview');
    Route::get('/download', [DocumentShareController::class, 'downloadPublic'])->name('shares.public.download');
});

// Documents Application routes
Route::middleware(['auth', 'org', 'app.access:documents'])
    ->prefix('/app/documents')
    ->name('documents.')
    ->group(function () {
        Route::get('/', [DocumentsController::class, 'overview'])->name('overview');
        Route::get('/files', fn (Request $r) => app(DocumentsController::class)->index($r, 'files'))->name('files');
        Route::get('/recent', fn (Request $r) => app(DocumentsController::class)->index($r, 'recent'))->name('recent');
        Route::get('/shared-with-me', fn (Request $r) => app(DocumentsController::class)->index($r, 'shared-with-me'))->name('shared-with-me');
        Route::get('/shared-by-me', fn (Request $r) => app(DocumentsController::class)->index($r, 'shared-by-me'))->name('shared-by-me');
        Route::get('/starred', fn (Request $r) => app(DocumentsController::class)->index($r, 'starred'))->name('starred');
        Route::get('/folders', fn (Request $r) => app(DocumentsController::class)->index($r, 'folders'))->name('folders');
        Route::get('/trash', fn (Request $r) => app(DocumentsController::class)->index($r, 'trash'))->name('trash');
        Route::delete('/trash/empty', [DocumentsController::class, 'emptyTrash'])->name('trash.empty');
        Route::get('/storage', [DocumentsController::class, 'storage'])->name('storage');
        Route::get('/expiries', [ExpiryReminderController::class, 'index'])->name('expiries.index');
        Route::post('/expiries', [ExpiryReminderController::class, 'store'])->name('expiries.store')->middleware('permission:renewals.manage');
        Route::post('/expiries/{reminder}/renew', [ExpiryReminderController::class, 'markRenewed'])->name('expiries.renew')->middleware('permission:renewals.manage');
        Route::delete('/expiries/{reminder}', [ExpiryReminderController::class, 'destroy'])->name('expiries.destroy')->middleware('permission:renewals.delete');
        Route::get('/settings', [DocumentsController::class, 'settings'])->name('settings');
        Route::put('/settings', [DocumentsController::class, 'updateSettings'])->name('settings.update');

        // Actions
        Route::post('/upload', [DocumentsController::class, 'upload'])->name('upload');
        Route::post('/folders', [DocumentsController::class, 'createFolder'])->name('folders.store');
        Route::put('/folders/{folder}', [DocumentsController::class, 'updateFolder'])->name('folders.update');
        Route::delete('/folders/{folder}', [DocumentsController::class, 'destroyFolder'])->name('folders.destroy');
        Route::post('/folders/{id}/restore', [DocumentsController::class, 'restoreFolder'])->name('folders.restore');

        Route::post('/bulk', [DocumentsController::class, 'bulkAction'])->name('bulk');
        Route::post('/items/{document}/tags', [DocumentsController::class, 'attachTag'])->name('tags.attach');
        Route::delete('/items/{document}/tags/{tag}', [DocumentsController::class, 'detachTag'])->name('tags.detach');

        Route::put('/items/{document}', [DocumentsController::class, 'updateDocument'])->name('update');
        Route::post('/items/{document}/duplicate', [DocumentsController::class, 'duplicate'])->name('duplicate');
        Route::delete('/items/{document}', [DocumentsController::class, 'destroy'])->name('destroy');
        Route::post('/items/{id}/restore', [DocumentsController::class, 'restore'])->name('restore');
        Route::delete('/items/{id}/force', [DocumentsController::class, 'forceDestroy'])->name('force-destroy');

        Route::get('/items/{document}/view', [DocumentsController::class, 'show'])->name('show');
        Route::get('/items/{document}/download', [DocumentsController::class, 'download'])->name('download');
        Route::get('/items/{document}/preview', [DocumentsController::class, 'preview'])->name('preview');
        Route::get('/items/{document}/office', [DocumentsController::class, 'officeViewer'])->name('office');

        Route::post('/items/{document}/versions', [DocumentsController::class, 'uploadVersion'])->name('versions.store');
        Route::post('/items/{document}/versions/{version}/restore', [DocumentsController::class, 'restoreVersion'])->name('versions.restore');

        Route::post('/items/{document}/shares', [DocumentShareController::class, 'store'])->name('shares.store');
        Route::delete('/shares/{share}', [DocumentShareController::class, 'revoke'])->name('shares.revoke');
    });
