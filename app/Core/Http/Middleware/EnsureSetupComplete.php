<?php

namespace App\Core\Http\Middleware;

use App\Core\Services\FirstRunSetup;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Sends every visitor to the first-run setup page until a Super Admin account exists.
 */
class EnsureSetupComplete
{
    /**
     * Paths that must keep working before setup: the setup page itself and machine callbacks.
     *
     * @var array<int, string>
     */
    private const ALLOWED_PATHS = ['setup', 'setup/*', 'up', 'webhooks/*'];

    public function __construct(private readonly FirstRunSetup $setup) {}

    public function handle(Request $request, Closure $next): Response
    {
        if ($this->setup->isComplete() || $request->is(...self::ALLOWED_PATHS)) {
            return $next($request);
        }

        if ($request->expectsJson()) {
            return response()->json(['message' => 'This BoxDocuments installation has not been set up yet.'], 503);
        }

        return redirect()->route('setup.show');
    }
}
