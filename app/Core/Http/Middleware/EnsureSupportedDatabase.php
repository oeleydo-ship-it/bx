<?php

namespace App\Core\Http\Middleware;

use App\Core\Services\DatabaseRequirement;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Stops a production installation that points at an unsupported database before any page touches it.
 */
class EnsureSupportedDatabase
{
    public function __construct(private readonly DatabaseRequirement $requirement) {}

    public function handle(Request $request, Closure $next): Response
    {
        $problem = $this->requirement->problem();

        if ($problem === null || $request->is('up')) {
            return $next($request);
        }

        if ($request->expectsJson()) {
            return response()->json(['message' => $problem], 503);
        }

        return response(
            '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Database configuration required</title>'
            .'<meta name="viewport" content="width=device-width, initial-scale=1"></head>'
            .'<body style="font-family:system-ui,sans-serif;max-width:560px;margin:80px auto;padding:0 20px;color:#191823">'
            .'<h1 style="font-size:22px">Database configuration required</h1>'
            .'<p style="line-height:1.6;color:#5B5966">'.e($problem).'</p></body></html>',
            503,
        );
    }
}
