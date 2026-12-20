<?php

namespace App\Core\Http\Controllers;

use App\Core\Services\AuditLogger;
use App\Core\Services\TotpService;
use App\Http\Controllers\Controller;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rules\Password;
use Inertia\Inertia;
use Inertia\Response;

class ProfileController extends Controller
{
    public function edit(Request $request, TotpService $totp): Response
    {
        $user = $request->user();
        $pendingSecret = session('two_factor_pending_secret');
        $provisioningUri = $pendingSecret
            ? $totp->provisioningUri($user->email, $pendingSecret)
            : null;

        $sessions = DB::table('sessions')
            ->where('user_id', $user->id)
            ->orderByDesc('last_activity')
            ->get()
            ->map(fn ($s) => [
                'id' => $s->id,
                'ip_address' => $s->ip_address,
                'user_agent' => $s->user_agent,
                'last_active' => date('Y-m-d H:i:s', $s->last_activity),
                'is_current' => $s->id === $request->session()->getId(),
            ]);

        return Inertia::render('Settings/Profile', [
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'appearance' => $user->appearance,
                'notification_preferences' => $user->notification_preferences ?? [
                    'email_submissions' => true,
                    'email_shares' => true,
                    'email_reminders' => true,
                ],
                'two_factor_enabled' => $user->two_factor_confirmed_at !== null,
            ],
            'twoFactorSetup' => $pendingSecret ? [
                'secret' => $pendingSecret,
                'uri' => $provisioningUri,
            ] : null,
            'sessions' => $sessions,
        ]);
    }

    public function update(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'appearance' => ['nullable', 'in:light,dark,system'],
            'notification_preferences' => ['nullable', 'array'],
        ]);

        $request->user()->update($validated);

        return back()->with('success', 'Profile preferences updated.');
    }

    public function updatePassword(Request $request, AuditLogger $auditLogger): RedirectResponse
    {
        $validated = $request->validate([
            'current_password' => ['required', 'current_password'],
            'password' => ['required', 'confirmed', Password::defaults()],
        ]);

        $request->user()->update([
            'password' => Hash::make($validated['password']),
        ]);

        $auditLogger->log('auth.password_updated', $request->user()->currentOrganization, $request->user());

        return back()->with('success', 'Password updated successfully.');
    }

    public function initiateTwoFactor(TotpService $totp): RedirectResponse
    {
        session(['two_factor_pending_secret' => $totp->generateSecret()]);

        return back()->with('success', 'Two-factor setup secret generated. Enter the 6-digit code from your authenticator app to confirm.');
    }

    public function confirmTwoFactor(Request $request, TotpService $totp, AuditLogger $auditLogger): RedirectResponse
    {
        $request->validate(['code' => ['required', 'string', 'size:6']]);

        $secret = session('two_factor_pending_secret');
        if (! $secret || ! $totp->verify($secret, $request->string('code'))) {
            return back()->withErrors(['code' => 'Invalid 6-digit authenticator code.']);
        }

        $request->user()->update([
            'two_factor_secret' => Crypt::encryptString($secret),
            'two_factor_confirmed_at' => now(),
        ]);

        session()->forget('two_factor_pending_secret');
        $auditLogger->log('auth.two_factor_enabled', $request->user()->currentOrganization, $request->user());

        return back()->with('success', 'Two-factor authentication is now enabled.');
    }

    public function disableTwoFactor(Request $request, AuditLogger $auditLogger): RedirectResponse
    {
        $request->validate(['password' => ['required', 'current_password']]);

        $request->user()->update([
            'two_factor_secret' => null,
            'two_factor_confirmed_at' => null,
        ]);

        $auditLogger->log('auth.two_factor_disabled', $request->user()->currentOrganization, $request->user());

        return back()->with('success', 'Two-factor authentication disabled.');
    }

    public function revokeSession(Request $request, string $sessionId): RedirectResponse
    {
        DB::table('sessions')
            ->where('id', $sessionId)
            ->where('user_id', $request->user()->id)
            ->delete();

        return back()->with('success', 'Session revoked.');
    }
}
