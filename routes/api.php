<?php

use App\Core\Services\ApplicationRegistry;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    Route::get('/health', fn () => response()->json([
        'status' => 'ok',
        'service' => 'BoxDocuments API v1',
        'timestamp' => now()->toIso8601String(),
    ]));

    Route::middleware(['auth:sanctum', 'org'])->group(function () {
        Route::get('/me', fn (Request $request) => response()->json([
            'user' => $request->user()->only(['id', 'name', 'email', 'is_super_admin']),
            'organization' => $request->attributes->get('currentOrganization')?->only(['id', 'name', 'slug']),
        ]));

        Route::get('/applications', function (Request $request, ApplicationRegistry $registry) {
            return response()->json(
                $registry->getLauncherApps(
                    $request->attributes->get('currentOrganization'),
                    $request->user()
                )
            );
        });

        // Module API routes loaded dynamically when present
        foreach ([
            app_path('Modules/Documents/Routes/api.php'),
            app_path('Modules/ClientPortal/Routes/api.php'),
        ] as $moduleApiRoutes) {
            if (file_exists($moduleApiRoutes)) {
                require $moduleApiRoutes;
            }
        }
    });
});
