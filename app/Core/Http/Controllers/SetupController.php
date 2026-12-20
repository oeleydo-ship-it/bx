<?php

namespace App\Core\Http\Controllers;

use App\Core\Models\Plan;
use App\Core\Services\FirstRunSetup;
use App\Core\Services\OrganizationService;
use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rules\Password;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Creates the first Super Admin account on a fresh installation.
 */
class SetupController extends Controller
{
    public function show(FirstRunSetup $setup): Response|RedirectResponse
    {
        if ($setup->isComplete()) {
            return redirect()->route('login');
        }

        return Inertia::render('Setup/Welcome', [
            'appName' => config('app.name'),
        ]);
    }

    public function store(Request $request, FirstRunSetup $setup, OrganizationService $organizations): RedirectResponse
    {
        if ($setup->isComplete()) {
            return redirect()->route('login');
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'confirmed', Password::min(10)->letters()->mixedCase()->numbers()],
            'organization_name' => ['nullable', 'string', 'max:255'],
        ]);

        $lock = Cache::lock('first-run-setup', 15);

        if (! $lock->get()) {
            return back()->with('error', 'Setup is already in progress. Please wait a moment and try again.');
        }

        try {
            if ($setup->isComplete()) {
                return redirect()->route('login');
            }

            $setup->ensurePlatformData();

            $admin = DB::transaction(function () use ($validated, $organizations): User {
                $admin = new User;
                $admin->forceFill([
                    'name' => trim($validated['name']),
                    'email' => strtolower(trim($validated['email'])),
                    'password' => Hash::make($validated['password']),
                    'email_verified_at' => now(),
                    'is_super_admin' => true,
                ])->save();

                if (! empty($validated['organization_name'])) {
                    $planSlug = Plan::where('slug', 'business')->exists() ? 'business' : 'starter';
                    $organizations->create($admin, ['name' => trim($validated['organization_name'])], $planSlug);
                }

                return $admin;
            });
        } finally {
            $lock->release();
        }

        $setup->markComplete();
        Auth::login($admin);
        $request->session()->regenerate();

        return redirect()->route('admin.overview')->with('success', 'Your Super Admin account is ready.');
    }
}
