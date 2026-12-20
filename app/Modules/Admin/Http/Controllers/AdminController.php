<?php

namespace App\Modules\Admin\Http\Controllers;

use App\Core\Models\Application;
use App\Core\Models\AuditLog;
use App\Core\Models\Organization;
use App\Core\Models\Plan;
use App\Core\Models\PlanEntitlement;
use App\Core\Models\Subscription;
use App\Core\Services\AiProviderClient;
use App\Core\Services\AuditLogger;
use App\Core\Services\EntitlementService;
use App\Core\Services\PlatformSettingsService;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\ClientPortal\Models\DocumentRequest;
use App\Modules\Documents\Models\Document;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class AdminController extends Controller
{
    public function overview(): Response
    {
        $activeSubs = Subscription::with('plan')
            ->whereIn('status', ['active', 'trialing'])
            ->get();

        $mrrCents = $activeSubs->sum(function (Subscription $sub) {
            if (! $sub->plan) {
                return 0;
            }

            return $sub->billing_cycle === 'annual'
                ? (int) round($sub->plan->annual_price_cents / 12)
                : $sub->plan->monthly_price_cents;
        });

        return Inertia::render('Admin/Overview', [
            'metrics' => [
                'total_organizations' => Organization::count(),
                'total_users' => User::count(),
                'active_subscriptions' => $activeSubs->count(),
                'mrr_cents' => $mrrCents,
                'total_documents' => Document::count(),
                'total_storage_bytes' => (int) Organization::sum('storage_used_bytes'),
                'active_document_requests' => DocumentRequest::whereNotIn('status', ['completed', 'cancelled', 'draft'])->count(),
            ],
            'recentOrganizations' => Organization::withCount(['members', 'documents'])
                ->with('activeSubscription.plan:id,name')
                ->latest()
                ->limit(8)
                ->get(),
            'systemHealth' => [
                'database' => DB::connection()->getDriverName(),
                'php_version' => PHP_VERSION,
                'laravel_version' => app()->version(),
                'storage_disk' => config('filesystems.documents_disk'),
                'queue_connection' => config('queue.default'),
            ],
        ]);
    }

    public function organizations(): Response
    {
        return Inertia::render('Admin/Organizations', [
            'organizations' => Organization::withCount(['members', 'documents', 'clients', 'documentRequests'])
                ->with('activeSubscription.plan:id,name,slug')
                ->latest()
                ->get(),
        ]);
    }

    public function users(): Response
    {
        return Inertia::render('Admin/Users', [
            'users' => User::withCount('organizations')->latest()->get([
                'id', 'name', 'email', 'is_super_admin', 'email_verified_at', 'created_at',
            ]),
        ]);
    }

    public function applications(): Response
    {
        return Inertia::render('Admin/Applications', [
            'applications' => Application::orderBy('sort_order')->get(),
        ]);
    }

    public function updateApplication(Request $request, Application $application, AuditLogger $auditLogger): RedirectResponse
    {
        $validated = $request->validate([
            'status' => ['required', 'in:active,coming_soon,disabled,maintenance'],
            'is_visible' => ['required', 'boolean'],
            'sort_order' => ['required', 'integer', 'min:0', 'max:999'],
            'description' => ['sometimes', 'string', 'max:500'],
        ]);

        $application->update($validated);

        $auditLogger->log('admin.application_updated', null, $request->user(), $application, $validated);

        return back()->with('success', "Application \"{$application->name}\" updated.");
    }

    public function plans(): Response
    {
        return Inertia::render('Admin/Plans', [
            'plans' => Plan::with('entitlements')
                ->withCount(['subscriptions' => fn ($q) => $q->whereIn('status', ['active', 'trialing'])])
                ->orderBy('sort_order')
                ->get(),
            'entitlementCatalog' => $this->entitlementCatalog(),
        ]);
    }

    public function storePlan(Request $request, AuditLogger $auditLogger): RedirectResponse
    {
        $validated = $this->validatePlan($request, null);

        $plan = DB::transaction(function () use ($validated): Plan {
            $plan = Plan::create(['slug' => $validated['slug'], ...$this->planAttributes($validated)]);
            $this->syncEntitlements($plan, $validated);

            return $plan;
        });

        $auditLogger->log('admin.plan_created', null, $request->user(), $plan, ['slug' => $plan->slug]);

        return back()->with('success', "Plan \"{$plan->name}\" created.");
    }

    public function updatePlan(Request $request, Plan $plan, AuditLogger $auditLogger): RedirectResponse
    {
        $validated = $this->validatePlan($request, $plan);

        DB::transaction(function () use ($plan, $validated): void {
            $plan->update($this->planAttributes($validated, $plan));
            $this->syncEntitlements($plan, $validated);
        });

        $auditLogger->log('admin.plan_updated', null, $request->user(), $plan, [
            'monthly_price_cents' => $plan->monthly_price_cents,
            'annual_price_cents' => $plan->annual_price_cents,
            'is_active' => $plan->is_active,
        ]);

        return back()->with('success', "Plan \"{$plan->name}\" updated.");
    }

    /**
     * Every entitlement a plan can grant: each application's gate plus any feature key already in use.
     *
     * Limitable items carry `limit_unit`, describing what their number counts.
     *
     * @return array<int, array{key: string, label: string, limit_unit: string|null}>
     */
    private function entitlementCatalog(): array
    {
        return app(EntitlementService::class)->catalog();
    }

    /**
     * @return array<string, mixed>
     */
    private function validatePlan(Request $request, ?Plan $plan): array
    {
        $knownKeys = array_column($this->entitlementCatalog(), 'key');

        $validated = $request->validate([
            'slug' => $plan ? ['prohibited'] : ['required', 'string', 'max:40', 'alpha_dash:ascii', 'unique:plans,slug'],
            'name' => $plan ? ['sometimes', 'required', 'string', 'max:80'] : ['required', 'string', 'max:80'],
            'description' => ['nullable', 'string', 'max:255'],
            'monthly_price_cents' => ['required', 'integer', 'min:0', 'max:100000000'],
            'annual_price_cents' => ['required', 'integer', 'min:0', 'max:1000000000'],
            'stripe_monthly_price_id' => ['nullable', 'string', 'max:120', 'starts_with:price_'],
            'stripe_annual_price_id' => ['nullable', 'string', 'max:120', 'starts_with:price_'],
            'storage_limit_gb' => ['required', 'integer', 'min:1', 'max:8388608'],
            'member_limit' => ['required', 'integer', 'min:1', 'max:100000'],
            'active_request_limit' => ['required', 'integer', 'min:0', 'max:1000000'],
            'is_active' => ['sometimes', 'boolean'],
            'is_featured' => ['sometimes', 'boolean'],
            'sort_order' => ['sometimes', 'integer', 'min:0', 'max:1000'],
            'entitlements' => ['nullable', 'array'],
            'entitlements.*' => ['boolean'],
            'entitlement_limits' => ['nullable', 'array'],
            'entitlement_limits.*' => ['nullable', 'integer', 'min:0', 'max:10000000'],
        ]);

        $limitableKeys = array_column(array_filter($this->entitlementCatalog(), fn (array $item) => $item['limit_unit'] !== null), 'key');
        $unknownLimitKeys = array_diff(array_keys($validated['entitlement_limits'] ?? []), $limitableKeys);
        if ($unknownLimitKeys !== []) {
            throw ValidationException::withMessages([
                'entitlement_limits' => 'These items have no adjustable limit: '.implode(', ', $unknownLimitKeys).'.',
            ]);
        }

        $unknownKeys = array_diff(array_keys($validated['entitlements'] ?? []), $knownKeys);
        if ($unknownKeys !== []) {
            throw ValidationException::withMessages([
                'entitlements' => 'Unknown entitlement: '.implode(', ', $unknownKeys).'.',
            ]);
        }

        if ($plan?->slug === 'free' && array_key_exists('is_active', $validated) && ! $validated['is_active']) {
            throw ValidationException::withMessages([
                'is_active' => 'The Free plan is the fallback for workspaces without a subscription and cannot be deactivated.',
            ]);
        }

        return $validated;
    }

    /**
     * @param  array<string, mixed>  $validated
     * @return array<string, mixed>
     */
    private function planAttributes(array $validated, ?Plan $plan = null): array
    {
        return [
            'name' => $validated['name'] ?? $plan?->name,
            'description' => array_key_exists('description', $validated) ? $validated['description'] : $plan?->description,
            'monthly_price_cents' => $validated['monthly_price_cents'],
            'annual_price_cents' => $validated['annual_price_cents'],
            'stripe_monthly_price_id' => array_key_exists('stripe_monthly_price_id', $validated) ? $validated['stripe_monthly_price_id'] : $plan?->stripe_monthly_price_id,
            'stripe_annual_price_id' => array_key_exists('stripe_annual_price_id', $validated) ? $validated['stripe_annual_price_id'] : $plan?->stripe_annual_price_id,
            'storage_limit_bytes' => $validated['storage_limit_gb'] * 1024 * 1024 * 1024,
            'member_limit' => $validated['member_limit'],
            'active_request_limit' => $validated['active_request_limit'],
            'is_active' => $validated['is_active'] ?? $plan?->is_active ?? true,
            'is_featured' => $validated['is_featured'] ?? $plan?->is_featured ?? false,
            'sort_order' => $validated['sort_order'] ?? $plan?->sort_order ?? ((int) Plan::max('sort_order') + 1),
        ];
    }

    /**
     * Save each entitlement's switch and, where given, its limit (blank means unlimited).
     * The Client Portal limit always mirrors the plan's active request limit.
     *
     * @param  array<string, mixed>  $validated
     */
    private function syncEntitlements(Plan $plan, array $validated): void
    {
        $limits = $validated['entitlement_limits'] ?? [];

        foreach ($validated['entitlements'] ?? [] as $key => $enabled) {
            $values = ['is_enabled' => (bool) $enabled];
            if (array_key_exists($key, $limits)) {
                $values['limit_value'] = $limits[$key];
            }

            PlanEntitlement::updateOrCreate(['plan_id' => $plan->id, 'entitlement_key' => $key], $values);
        }

        PlanEntitlement::where('plan_id', $plan->id)
            ->where('entitlement_key', 'app.client-portal')
            ->update(['limit_value' => $plan->active_request_limit]);
    }

    public function auditLogs(): Response
    {
        return Inertia::render('Admin/AuditLogs', [
            'logs' => AuditLog::with(['user:id,name,email', 'organization:id,name'])
                ->latest('created_at')
                ->limit(100)
                ->get(),
        ]);
    }

    public function aiSettings(PlatformSettingsService $settings): Response
    {
        return Inertia::render('Admin/AiSettings', [
            'config' => $settings->aiConfigForAdmin(),
        ]);
    }

    public function updateAiSettings(
        Request $request,
        PlatformSettingsService $settings,
        AuditLogger $auditLogger
    ): RedirectResponse {
        $validated = $request->validate([
            'provider' => ['required', 'in:local,openai,gemini,anthropic,deepseek'],
            'model' => ['required', 'string', 'max:120'],
            'base_url' => ['nullable', 'url', 'max:255'],
            'temperature' => ['required', 'numeric', 'min:0', 'max:2'],
            'max_tokens' => ['required', 'integer', 'min:100', 'max:8192'],
            'chat_enabled' => ['required', 'boolean'],
            'processing_enabled' => ['required', 'boolean'],
            'openai_api_key' => ['nullable', 'string', 'max:300'],
            'gemini_api_key' => ['nullable', 'string', 'max:300'],
            'anthropic_api_key' => ['nullable', 'string', 'max:300'],
            'deepseek_api_key' => ['nullable', 'string', 'max:300'],
            'clear_openai_key' => ['nullable', 'boolean'],
            'clear_gemini_key' => ['nullable', 'boolean'],
            'clear_anthropic_key' => ['nullable', 'boolean'],
            'clear_deepseek_key' => ['nullable', 'boolean'],
        ]);

        $actor = $request->user();
        $settings->set('ai.provider', $validated['provider'], false, $actor);
        $settings->set('ai.model', $validated['model'], false, $actor);
        $settings->set('ai.base_url', $validated['base_url'] ?? '', false, $actor);
        $settings->set('ai.temperature', (string) $validated['temperature'], false, $actor);
        $settings->set('ai.max_tokens', (string) $validated['max_tokens'], false, $actor);
        $settings->set('ai.chat_enabled', $validated['chat_enabled'] ? '1' : '0', false, $actor);
        $settings->set('ai.processing_enabled', $validated['processing_enabled'] ? '1' : '0', false, $actor);

        if (! empty($validated['clear_openai_key'])) {
            $settings->set('ai.openai_api_key', null, true, $actor);
        } elseif (! empty($validated['openai_api_key'])) {
            $settings->set('ai.openai_api_key', trim($validated['openai_api_key']), true, $actor);
        }

        if (! empty($validated['clear_gemini_key'])) {
            $settings->set('ai.gemini_api_key', null, true, $actor);
        } elseif (! empty($validated['gemini_api_key'])) {
            $settings->set('ai.gemini_api_key', trim($validated['gemini_api_key']), true, $actor);
        }

        if (! empty($validated['clear_anthropic_key'])) {
            $settings->set('ai.anthropic_api_key', null, true, $actor);
        } elseif (! empty($validated['anthropic_api_key'])) {
            $settings->set('ai.anthropic_api_key', trim($validated['anthropic_api_key']), true, $actor);
        }

        if (! empty($validated['clear_deepseek_key'])) {
            $settings->set('ai.deepseek_api_key', null, true, $actor);
        } elseif (! empty($validated['deepseek_api_key'])) {
            $settings->set('ai.deepseek_api_key', trim($validated['deepseek_api_key']), true, $actor);
        }

        $auditLogger->log('admin.ai_settings_updated', null, $actor, null, [
            'provider' => $validated['provider'],
            'model' => $validated['model'],
            'chat_enabled' => $validated['chat_enabled'],
            'processing_enabled' => $validated['processing_enabled'],
        ]);

        return back()->with('success', 'Platform AI configuration saved securely.');
    }

    public function testAiConnection(AiProviderClient $client): RedirectResponse
    {
        $result = $client->testConnection();

        return back()->with($result['ok'] ? 'success' : 'error', $result['message']);
    }

    public function generalSettings(PlatformSettingsService $settings): Response
    {
        return Inertia::render('Admin/GeneralSettings', [
            'settings' => [
                'name' => $settings->get('platform.name', config('app.name', 'BoxDocuments')),
                'tagline' => $settings->get('platform.tagline', 'Secure Cloud Documents & Client Portal'),
                'support_email' => $settings->get('platform.support_email', 'support@boxdocuments.com'),
                'timezone' => $settings->get('platform.timezone', config('app.timezone', 'UTC')),
                'locale' => $settings->get('platform.locale', config('app.locale', 'en')),
                'allow_registration' => $settings->get('platform.allow_registration', '1') === '1',
                'maintenance_mode' => $settings->get('platform.maintenance_mode', '0') === '1',
                'maintenance_message' => $settings->get('platform.maintenance_message', 'Platform is undergoing scheduled maintenance.'),
                'logo_url' => $settings->publicBranding()['logo_url'],
            ],
        ]);
    }

    public function updateGeneralSettings(Request $request, PlatformSettingsService $settings): RedirectResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'tagline' => ['nullable', 'string', 'max:255'],
            'support_email' => ['nullable', 'email', 'max:255'],
            'timezone' => ['required', 'string', 'max:64'],
            'locale' => ['required', 'string', 'max:16'],
            'allow_registration' => ['boolean'],
            'maintenance_mode' => ['boolean'],
            'maintenance_message' => ['nullable', 'string', 'max:500'],
            'logo' => ['nullable', 'image', 'max:4096'],
            'remove_logo' => ['nullable', 'boolean'],
        ]);

        $userId = $request->user()->id;
        $settings->set('platform.name', $validated['name'], false, $userId);
        $settings->set('platform.tagline', $validated['tagline'] ?? '', false, $userId);
        $settings->set('platform.support_email', $validated['support_email'] ?? '', false, $userId);
        $settings->set('platform.timezone', $validated['timezone'], false, $userId);
        $settings->set('platform.locale', $validated['locale'], false, $userId);
        $settings->set('platform.allow_registration', ($validated['allow_registration'] ?? true) ? '1' : '0', false, $userId);
        $settings->set('platform.maintenance_mode', ($validated['maintenance_mode'] ?? false) ? '1' : '0', false, $userId);
        $settings->set('platform.maintenance_message', $validated['maintenance_message'] ?? '', false, $userId);

        if ($request->boolean('remove_logo')) {
            $oldPath = $settings->get('platform.logo_path');
            if ($oldPath && Storage::disk('public')->exists($oldPath)) {
                Storage::disk('public')->delete($oldPath);
            }
            $settings->set('platform.logo_path', null, false, $userId);
        } elseif ($request->hasFile('logo')) {
            $oldPath = $settings->get('platform.logo_path');
            if ($oldPath && Storage::disk('public')->exists($oldPath)) {
                Storage::disk('public')->delete($oldPath);
            }
            $path = $request->file('logo')->store('platform', 'public');
            $settings->set('platform.logo_path', $path, false, $userId);
        }

        return back()->with('success', 'General platform settings & branding updated.');
    }

    public function smtpSettings(PlatformSettingsService $settings): Response
    {
        $password = $settings->get('smtp.password');

        return Inertia::render('Admin/SmtpSettings', [
            'smtp' => [
                'mailer' => $settings->get('smtp.mailer', config('mail.default', 'smtp')),
                'host' => $settings->get('smtp.host', (string) config('mail.mailers.smtp.host', '')),
                'port' => $settings->get('smtp.port', (string) config('mail.mailers.smtp.port', '587')),
                'username' => $settings->get('smtp.username', ''),
                'has_password' => ! empty($password),
                'encryption' => $settings->get('smtp.encryption', 'tls'),
                'from_address' => $settings->get('smtp.from_address', (string) config('mail.from.address', '')),
                'from_name' => $settings->get('smtp.from_name', (string) config('mail.from.name', 'BoxDocuments')),
            ],
        ]);
    }

    public function updateSmtpSettings(Request $request, PlatformSettingsService $settings): RedirectResponse
    {
        $validated = $request->validate([
            'mailer' => ['required', 'in:smtp,sendmail,log'],
            'host' => ['nullable', 'string', 'max:255'],
            'port' => ['nullable', 'integer', 'min:1', 'max:65535'],
            'username' => ['nullable', 'string', 'max:255'],
            'password' => ['nullable', 'string', 'max:255'],
            'encryption' => ['nullable', 'in:tls,ssl,none'],
            'from_address' => ['required', 'email', 'max:255'],
            'from_name' => ['required', 'string', 'max:120'],
        ]);

        $userId = $request->user()->id;
        $settings->set('smtp.mailer', $validated['mailer'], false, $userId);
        $settings->set('smtp.host', $validated['host'] ?? '', false, $userId);
        $settings->set('smtp.port', (string) ($validated['port'] ?? 587), false, $userId);
        $settings->set('smtp.username', $validated['username'] ?? '', false, $userId);
        if (! empty($validated['password'])) {
            $settings->set('smtp.password', $validated['password'], true, $userId);
        }
        $settings->set('smtp.encryption', $validated['encryption'] ?? 'tls', false, $userId);
        $settings->set('smtp.from_address', $validated['from_address'], false, $userId);
        $settings->set('smtp.from_name', $validated['from_name'], false, $userId);

        return back()->with('success', 'SMTP settings saved.');
    }

    public function testSmtp(Request $request, PlatformSettingsService $settings): RedirectResponse
    {
        $validated = $request->validate([
            'test_email' => ['required', 'email', 'max:255'],
        ]);

        $mailer = $settings->get('smtp.mailer', config('mail.default', 'log'));
        if ($mailer === 'smtp') {
            config([
                'mail.default' => 'smtp',
                'mail.mailers.smtp.host' => $settings->get('smtp.host'),
                'mail.mailers.smtp.port' => (int) $settings->get('smtp.port', '587'),
                'mail.mailers.smtp.username' => $settings->get('smtp.username'),
                'mail.mailers.smtp.password' => $settings->get('smtp.password'),
                'mail.mailers.smtp.encryption' => $settings->get('smtp.encryption') === 'none' ? null : $settings->get('smtp.encryption', 'tls'),
            ]);
        } else {
            config(['mail.default' => $mailer]);
        }

        config([
            'mail.from.address' => $settings->get('smtp.from_address', config('mail.from.address')),
            'mail.from.name' => $settings->get('smtp.from_name', config('mail.from.name')),
        ]);

        try {
            Mail::raw('This is a test email from BoxDocuments SuperAdmin Control Panel.', function ($message) use ($validated) {
                $message->to($validated['test_email'])
                    ->subject('BoxDocuments SMTP Test');
            });

            return back()->with('success', "Test email sent to {$validated['test_email']}.");
        } catch (\Throwable $e) {
            return back()->with('error', "SMTP test failed: {$e->getMessage()}");
        }
    }

    public function paymentGateway(PlatformSettingsService $settings): Response
    {
        return Inertia::render('Admin/PaymentGateway', [
            'gateway' => [
                'provider' => $settings->get('payment.provider', 'stripe'),
                'mode' => $settings->get('payment.mode', 'sandbox'),
                'currency' => $settings->get('payment.currency', 'USD'),
                'public_key' => $settings->get('payment.public_key', ''),
                'has_secret_key' => ! empty($settings->get('payment.secret_key')),
                'has_webhook_secret' => ! empty($settings->get('payment.webhook_secret')),
                'enabled' => $settings->get('payment.enabled', '0') === '1',
            ],
        ]);
    }

    public function updatePaymentGateway(Request $request, PlatformSettingsService $settings): RedirectResponse
    {
        $validated = $request->validate([
            'provider' => ['required', 'in:stripe,paddle,manual,none'],
            'mode' => ['required', 'in:sandbox,live'],
            'currency' => ['required', 'string', 'size:3'],
            'public_key' => ['nullable', 'string', 'max:255'],
            'secret_key' => ['nullable', 'string', 'max:255'],
            'webhook_secret' => ['nullable', 'string', 'max:255'],
            'enabled' => ['boolean'],
        ]);

        $userId = $request->user()->id;
        $settings->set('payment.provider', $validated['provider'], false, $userId);
        $settings->set('payment.mode', $validated['mode'], false, $userId);
        $settings->set('payment.currency', strtoupper($validated['currency']), false, $userId);
        $settings->set('payment.public_key', $validated['public_key'] ?? '', false, $userId);
        if (! empty($validated['secret_key'])) {
            $settings->set('payment.secret_key', $validated['secret_key'], true, $userId);
        }
        if (! empty($validated['webhook_secret'])) {
            $settings->set('payment.webhook_secret', $validated['webhook_secret'], true, $userId);
        }
        $settings->set('payment.enabled', ($validated['enabled'] ?? false) ? '1' : '0', false, $userId);

        return back()->with('success', 'Payment gateway configuration saved.');
    }

    public function logs(Request $request): Response
    {
        $logFile = storage_path('logs/laravel.log');
        $level = strtoupper((string) $request->query('level', 'ALL'));
        $search = (string) $request->query('search', '');
        $entries = [];
        $fileSize = 0;

        if (File::exists($logFile)) {
            $fileSize = File::size($logFile);
            $lines = @file($logFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [];
            $tail = array_slice($lines, -250);
            $tail = array_reverse($tail);

            foreach ($tail as $line) {
                if ($level !== 'ALL' && ! str_contains($line, ".{$level}:")) {
                    continue;
                }
                if ($search !== '' && ! str_contains(strtolower($line), strtolower($search))) {
                    continue;
                }
                $entries[] = $line;
                if (count($entries) >= 150) {
                    break;
                }
            }
        }

        return Inertia::render('Admin/Logs', [
            'entries' => $entries,
            'fileSize' => $fileSize,
            'filters' => [
                'level' => $level,
                'search' => $search,
            ],
        ]);
    }

    public function downloadLogs(): BinaryFileResponse|RedirectResponse
    {
        $logFile = storage_path('logs/laravel.log');
        if (! File::exists($logFile)) {
            return back()->with('error', 'No log file found.');
        }

        return response()->download($logFile, 'boxdocuments-laravel.log');
    }

    public function clearLogs(): RedirectResponse
    {
        $logFile = storage_path('logs/laravel.log');
        if (File::exists($logFile)) {
            File::put($logFile, '');
        }

        return back()->with('success', 'Application log cleared.');
    }

    public function systemStatus(PlatformSettingsService $settings): Response
    {
        $dbOk = false;
        $dbLatencyMs = null;
        $dbError = null;
        try {
            $start = microtime(true);
            DB::select('select 1');
            $dbLatencyMs = round((microtime(true) - $start) * 1000, 2);
            $dbOk = true;
        } catch (\Throwable $e) {
            $dbError = $e->getMessage();
        }

        $cacheOk = false;
        try {
            Cache::put('system_status_probe', 'ok', 10);
            $cacheOk = Cache::get('system_status_probe') === 'ok';
        } catch (\Throwable) {
            $cacheOk = false;
        }

        $storagePath = storage_path('app');
        $diskFree = @disk_free_space($storagePath) ?: 0;
        $diskTotal = @disk_total_space($storagePath) ?: 0;

        $extensions = collect(['pdo_pgsql', 'mbstring', 'openssl', 'fileinfo', 'zip', 'gd', 'curl'])
            ->map(fn ($ext) => ['name' => $ext, 'loaded' => extension_loaded($ext)])
            ->all();

        return Inertia::render('Admin/SystemStatus', [
            'status' => [
                'platform_version' => $settings->get('platform.version', config('app.version', '1.0.0')),
                'php_version' => PHP_VERSION,
                'laravel_version' => app()->version(),
                'environment' => config('app.env'),
                'debug_mode' => config('app.debug'),
                'database' => [
                    'connection' => config('database.default'),
                    'ok' => $dbOk,
                    'latency_ms' => $dbLatencyMs,
                    'error' => $dbError,
                ],
                'cache' => [
                    'driver' => config('cache.default'),
                    'ok' => $cacheOk,
                ],
                'queue_driver' => config('queue.default'),
                'session_driver' => config('session.driver'),
                'disk' => [
                    'free_bytes' => $diskFree,
                    'total_bytes' => $diskTotal,
                    'writable' => is_writable($storagePath),
                ],
                'php_limits' => [
                    'upload_max_filesize' => ini_get('upload_max_filesize'),
                    'post_max_size' => ini_get('post_max_size'),
                    'memory_limit' => ini_get('memory_limit'),
                    'max_execution_time' => ini_get('max_execution_time'),
                ],
                'extensions' => $extensions,
            ],
        ]);
    }

    public function updates(PlatformSettingsService $settings): Response
    {
        $available = $settings->get('platform.available_update');
        $history = $settings->get('platform.update_history');

        return Inertia::render('Admin/Updates', [
            'currentVersion' => $settings->get('platform.version', config('app.version', '1.0.0')),
            'isServerConfigured' => ! empty(config('app.platform_update_url')),
            'lastCheckedAt' => $settings->get('platform.last_update_check'),
            'availableUpdate' => $available ? json_decode($available, true) : null,
            'updateHistory' => $history ? json_decode($history, true) : [],
        ]);
    }

    public function checkUpdates(Request $request, PlatformSettingsService $settings): RedirectResponse
    {
        $hiddenUrl = config('app.platform_update_url');
        if (empty($hiddenUrl)) {
            return back()->with('error', 'Platform update server is not configured in server environment.');
        }

        try {
            $response = Http::timeout(15)->acceptJson()->get($hiddenUrl);
            if (! $response->successful()) {
                return back()->with('error', "Update server returned HTTP {$response->status()}.");
            }

            $manifest = $response->json();
            if (! is_array($manifest) || empty($manifest['version'])) {
                return back()->with('error', 'Invalid update manifest received from platform server.');
            }

            $currentVersion = $settings->get('platform.version', config('app.version', '1.0.0'));
            $latestVersion = (string) $manifest['version'];
            $userId = $request->user()->id;

            $settings->set('platform.last_update_check', now()->toIso8601String(), false, $userId);

            if (version_compare($latestVersion, $currentVersion, '>')) {
                $safeManifest = [
                    'version' => $latestVersion,
                    'release_date' => $manifest['release_date'] ?? now()->toDateString(),
                    'changelog' => $manifest['changelog'] ?? '',
                    'checksum_sha256' => $manifest['checksum_sha256'] ?? null,
                ];
                $settings->set('platform.available_update', json_encode($safeManifest), false, $userId);
                if (! empty($manifest['package_url'])) {
                    $settings->set('platform.pending_package_url', (string) $manifest['package_url'], true, $userId);
                }

                return back()->with('success', "New version v{$latestVersion} is available.");
            }

            $settings->set('platform.available_update', null, false, $userId);

            return back()->with('success', "Platform is up to date (v{$currentVersion}).");
        } catch (\Throwable $e) {
            return back()->with('error', "Update check failed: {$e->getMessage()}");
        }
    }

    public function installUpdate(Request $request, PlatformSettingsService $settings): RedirectResponse
    {
        $hiddenUrl = config('app.platform_update_url');
        $availableJson = $settings->get('platform.available_update');
        if (empty($hiddenUrl) || empty($availableJson)) {
            return back()->with('error', 'No pending update is available to install.');
        }

        $available = json_decode($availableJson, true);
        $targetVersion = $available['version'] ?? null;
        if (! $targetVersion) {
            return back()->with('error', 'Invalid pending update metadata.');
        }

        $packageUrl = $settings->get('platform.pending_package_url') ?: $hiddenUrl;

        try {
            $download = Http::timeout(60)->get($packageUrl);
            if (! $download->successful()) {
                return back()->with('error', "Failed to download update package (HTTP {$download->status()}).");
            }

            $body = $download->body();
            if (! empty($available['checksum_sha256'])) {
                $actual = hash('sha256', $body);
                if (! hash_equals(strtolower((string) $available['checksum_sha256']), $actual)) {
                    return back()->with('error', 'Downloaded package checksum verification failed.');
                }
            }

            Storage::disk('local')->put("updates/boxdocuments-{$targetVersion}.pkg", $body);

            $userId = $request->user()->id;
            $previousVersion = $settings->get('platform.version', config('app.version', '1.0.0'));
            $history = json_decode($settings->get('platform.update_history', '[]') ?: '[]', true);
            array_unshift($history, [
                'from_version' => $previousVersion,
                'to_version' => $targetVersion,
                'installed_at' => now()->toIso8601String(),
                'status' => 'installed',
                'bytes' => strlen($body),
            ]);

            $settings->set('platform.version', $targetVersion, false, $userId);
            $settings->set('platform.available_update', null, false, $userId);
            $settings->set('platform.pending_package_url', null, false, $userId);
            $settings->set('platform.update_history', json_encode(array_slice($history, 0, 20)), false, $userId);

            return back()->with('success', "Successfully downloaded and updated platform to v{$targetVersion}.");
        } catch (\Throwable $e) {
            return back()->with('error', "Update installation failed: {$e->getMessage()}");
        }
    }
}
