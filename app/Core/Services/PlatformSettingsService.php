<?php

namespace App\Core\Services;

use App\Core\Models\PlatformSetting;
use App\Models\User;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Storage;

class PlatformSettingsService
{
    public function get(string $key, ?string $default = null): ?string
    {
        $setting = PlatformSetting::where('key', $key)->first();
        if (! $setting || $setting->value === null) {
            return $default;
        }

        if ($setting->is_encrypted) {
            try {
                return Crypt::decryptString($setting->value);
            } catch (\Throwable) {
                return $default;
            }
        }

        return $setting->value;
    }

    public function set(string $key, ?string $value, bool $encrypt = false, User|int|null $actor = null): void
    {
        $stored = $value;
        if ($encrypt && $value !== null && $value !== '') {
            $stored = Crypt::encryptString($value);
        }

        $userId = $actor instanceof User ? $actor->id : $actor;

        PlatformSetting::updateOrCreate(
            ['key' => $key],
            [
                'value' => $stored,
                'is_encrypted' => $encrypt,
                'updated_by' => $userId,
            ]
        );
    }

    public function aiConfig(): array
    {
        return [
            'provider' => $this->get('ai.provider', 'deepseek') ?? 'deepseek',
            'model' => $this->get('ai.model', AiProviderClient::DEEPSEEK_DEFAULT_MODEL) ?? AiProviderClient::DEEPSEEK_DEFAULT_MODEL,
            'base_url' => $this->get('ai.base_url', '') ?? '',
            'temperature' => (float) ($this->get('ai.temperature', '0.2') ?? '0.2'),
            'max_tokens' => (int) ($this->get('ai.max_tokens', '800') ?? '800'),
            'chat_enabled' => $this->get('ai.chat_enabled', '1') === '1',
            'processing_enabled' => $this->get('ai.processing_enabled', '1') === '1',
            'openai_api_key' => $this->get('ai.openai_api_key', '') ?? '',
            'gemini_api_key' => $this->get('ai.gemini_api_key', '') ?? '',
            'anthropic_api_key' => $this->get('ai.anthropic_api_key', '') ?? '',
            'deepseek_api_key' => $this->get('ai.deepseek_api_key', '') ?? '',
        ];
    }

    public function aiConfigForAdmin(): array
    {
        $cfg = $this->aiConfig();

        return [
            'provider' => $cfg['provider'],
            'model' => $cfg['model'],
            'base_url' => $cfg['base_url'],
            'temperature' => $cfg['temperature'],
            'max_tokens' => $cfg['max_tokens'],
            'chat_enabled' => $cfg['chat_enabled'],
            'processing_enabled' => $cfg['processing_enabled'],
            'has_openai_key' => $cfg['openai_api_key'] !== '',
            'openai_key_masked' => $this->maskKey($cfg['openai_api_key']),
            'has_gemini_key' => $cfg['gemini_api_key'] !== '',
            'gemini_key_masked' => $this->maskKey($cfg['gemini_api_key']),
            'has_anthropic_key' => $cfg['anthropic_api_key'] !== '',
            'anthropic_key_masked' => $this->maskKey($cfg['anthropic_api_key']),
            'has_deepseek_key' => $cfg['deepseek_api_key'] !== '',
            'deepseek_key_masked' => $this->maskKey($cfg['deepseek_api_key']),
        ];
    }

    private function maskKey(string $key): ?string
    {
        if ($key === '') {
            return null;
        }
        if (strlen($key) <= 8) {
            return str_repeat('•', strlen($key));
        }

        return substr($key, 0, 4).str_repeat('•', 8).substr($key, -4);
    }

    /**
     * The Stripe secret key: the one saved in Payment Gateway settings, else STRIPE_SECRET from .env.
     */
    public function stripeSecretKey(): string
    {
        return (string) ($this->get('payment.secret_key') ?: config('services.stripe.secret', ''));
    }

    /**
     * The Stripe webhook signing secret: the one saved in Payment Gateway settings, else STRIPE_WEBHOOK_SECRET.
     */
    public function stripeWebhookSecret(): string
    {
        return (string) ($this->get('payment.webhook_secret') ?: config('services.stripe.webhook_secret', ''));
    }

    /**
     * How payment receipts are branded: the name customers see instead of the Stripe account's company name.
     *
     * @return array{enabled: bool, business_name: string, support_email: string}
     */
    public function receiptSettings(): array
    {
        $appName = (string) $this->publicBranding()['name'];

        return [
            'enabled' => $this->get('payment.receipts_enabled', '1') === '1',
            'business_name' => (string) ($this->get('payment.receipt_name') ?: $appName),
            'support_email' => (string) ($this->get('payment.receipt_support_email') ?: $this->get('smtp.from_address', (string) config('mail.from.address', ''))),
        ];
    }

    /**
     * Point Laravel's mailer at the SMTP / Email settings saved in the Super Admin panel, when there are any.
     */
    public function applyMailSettings(): void
    {
        $mailer = $this->get('smtp.mailer');

        if ($mailer === null || $mailer === '') {
            return;
        }

        if ($mailer === 'smtp') {
            config([
                'mail.default' => 'smtp',
                'mail.mailers.smtp.host' => $this->get('smtp.host'),
                'mail.mailers.smtp.port' => (int) $this->get('smtp.port', '587'),
                'mail.mailers.smtp.username' => $this->get('smtp.username'),
                'mail.mailers.smtp.password' => $this->get('smtp.password'),
                'mail.mailers.smtp.encryption' => $this->get('smtp.encryption') === 'none' ? null : $this->get('smtp.encryption', 'tls'),
            ]);
        } else {
            config(['mail.default' => $mailer]);
        }

        config([
            'mail.from.address' => $this->get('smtp.from_address', config('mail.from.address')),
            'mail.from.name' => $this->get('smtp.from_name', config('mail.from.name')),
        ]);
    }

    public function publicBranding(): array
    {
        $logoPath = $this->get('platform.logo_path');
        $logoUrl = $logoPath && Storage::disk('public')->exists($logoPath)
            ? Storage::disk('public')->url($logoPath)
            : null;

        return [
            'name' => $this->get('platform.name', config('app.name', 'BoxDocuments')),
            'tagline' => $this->get('platform.tagline', 'Secure Cloud Documents & Client Portal'),
            'logo_url' => $logoUrl,
            'version' => $this->get('platform.version', config('app.version', '1.0.0')),
        ];
    }
}
