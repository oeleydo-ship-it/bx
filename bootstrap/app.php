<?php

use App\Core\Http\Middleware\EnsureApplicationAccess;
use App\Core\Http\Middleware\EnsureOrganizationSelected;
use App\Core\Http\Middleware\EnsurePermission;
use App\Core\Http\Middleware\EnsureSetupComplete;
use App\Core\Http\Middleware\EnsureSuperAdmin;
use App\Core\Http\Middleware\EnsureSupportedDatabase;
use App\Http\Middleware\HandleInertiaRequests;
use Illuminate\Contracts\Auth\Middleware\AuthenticatesRequests;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->prepend(EnsureSupportedDatabase::class);

        $middleware->web(append: [
            HandleInertiaRequests::class,
            EnsureSetupComplete::class,
        ]);

        // Check first-run setup before sign-in, so a fresh installation goes straight to /setup.
        $middleware->prependToPriorityList(AuthenticatesRequests::class, EnsureSetupComplete::class);

        $middleware->alias([
            'org' => EnsureOrganizationSelected::class,
            'app.access' => EnsureApplicationAccess::class,
            'superadmin' => EnsureSuperAdmin::class,
            'permission' => EnsurePermission::class,
        ]);

        $middleware->validateCsrfTokens(except: [
            'webhooks/stripe',
            'wopi/*',
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->dontFlash(['access_key', 'secret_key']);
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
