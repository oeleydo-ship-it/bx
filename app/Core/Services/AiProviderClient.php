<?php

namespace App\Core\Services;

use Illuminate\Support\Facades\Http;

class AiProviderClient
{
    /** DeepSeek's lowest-cost general model (V4.1 Flash). */
    public const DEEPSEEK_DEFAULT_MODEL = 'deepseek-flash';

    public function __construct(
        private readonly PlatformSettingsService $settings
    ) {}

    public function isExternalConfigured(): bool
    {
        $cfg = $this->settings->aiConfig();

        return match ($cfg['provider']) {
            'openai' => $cfg['openai_api_key'] !== '',
            'gemini' => $cfg['gemini_api_key'] !== '',
            'anthropic' => $cfg['anthropic_api_key'] !== '',
            'deepseek' => $cfg['deepseek_api_key'] !== '',
            default => false,
        };
    }

    public function activeProviderLabel(): string
    {
        $cfg = $this->settings->aiConfig();
        if (! $this->isExternalConfigured()) {
            return 'boxdocs-local';
        }

        return "{$cfg['provider']}:{$cfg['model']}";
    }

    /**
     * Send a prompt to the configured external AI provider (OpenAI, Gemini, Anthropic or DeepSeek).
     * Returns null when local mode is active or if the request fails so callers can gracefully fall back.
     * Pass $maxTokens to cap the reply below the configured limit, e.g. for connection tests.
     */
    public function complete(string $systemPrompt, string $userPrompt, ?int $maxTokens = null): ?string
    {
        $cfg = $this->settings->aiConfig();
        if (! $this->isExternalConfigured()) {
            return null;
        }
        if ($maxTokens !== null) {
            $cfg['max_tokens'] = min($cfg['max_tokens'], $maxTokens);
        }

        try {
            return match ($cfg['provider']) {
                'openai' => $this->callOpenAi($cfg, $systemPrompt, $userPrompt),
                'gemini' => $this->callGemini($cfg, $systemPrompt, $userPrompt),
                'anthropic' => $this->callAnthropic($cfg, $systemPrompt, $userPrompt),
                'deepseek' => $this->callDeepSeek($cfg, $systemPrompt, $userPrompt),
                default => null,
            };
        } catch (\Throwable) {
            return null;
        }
    }

    /**
     * Test connectivity to the currently configured AI provider.
     *
     * @return array{ok: bool, provider: string, message: string}
     */
    public function testConnection(): array
    {
        $cfg = $this->settings->aiConfig();
        if ($cfg['provider'] === 'local') {
            return [
                'ok' => true,
                'provider' => 'local',
                'message' => 'BoxDocuments Built-in Local AI engine is active and ready (no external API key required).',
            ];
        }

        if (! $this->isExternalConfigured()) {
            return [
                'ok' => false,
                'provider' => $cfg['provider'],
                'message' => "API key for {$cfg['provider']} is not configured yet.",
            ];
        }

        $reply = $this->complete(
            'You are a connectivity test.',
            'Reply with exactly: OK',
            16
        );

        if ($reply !== null && trim($reply) !== '') {
            return [
                'ok' => true,
                'provider' => "{$cfg['provider']} ({$cfg['model']})",
                'message' => 'Connection verified! Model replied: '.mb_substr(trim($reply), 0, 80),
            ];
        }

        return [
            'ok' => false,
            'provider' => $cfg['provider'],
            'message' => "Could not connect to {$cfg['provider']} ({$cfg['model']}). Check your API key, model name, and base URL.",
        ];
    }

    private function callOpenAi(array $cfg, string $systemPrompt, string $userPrompt): ?string
    {
        $base = rtrim($cfg['base_url'] ?: 'https://api.openai.com/v1', '/');
        $res = Http::withToken($cfg['openai_api_key'])
            ->timeout(25)
            ->post("{$base}/chat/completions", [
                'model' => $cfg['model'] ?: 'gpt-4o-mini',
                'temperature' => $cfg['temperature'],
                'max_tokens' => $cfg['max_tokens'],
                'messages' => [
                    ['role' => 'system', 'content' => $systemPrompt],
                    ['role' => 'user', 'content' => $userPrompt],
                ],
            ]);

        if (! $res->successful()) {
            return null;
        }

        return $res->json('choices.0.message.content');
    }

    /**
     * DeepSeek's OpenAI-compatible endpoint, tuned for low cost: the cheap Flash model by default,
     * "thinking" turned off (it bills extra reasoning tokens), and the stable system prompt sent
     * first so DeepSeek's automatic prefix cache can bill repeated prompts at the cache-hit rate.
     *
     * @param  array<string, mixed>  $cfg
     */
    private function callDeepSeek(array $cfg, string $systemPrompt, string $userPrompt): ?string
    {
        $res = Http::withToken($cfg['deepseek_api_key'])
            ->timeout(25)
            ->post('https://api.deepseek.com/chat/completions', [
                'model' => $cfg['model'] ?: self::DEEPSEEK_DEFAULT_MODEL,
                'thinking' => ['type' => 'disabled'],
                'temperature' => $cfg['temperature'],
                'max_tokens' => $cfg['max_tokens'],
                'stream' => false,
                'messages' => [
                    ['role' => 'system', 'content' => $systemPrompt],
                    ['role' => 'user', 'content' => $userPrompt],
                ],
            ]);

        if (! $res->successful()) {
            return null;
        }

        return $res->json('choices.0.message.content');
    }

    private function callGemini(array $cfg, string $systemPrompt, string $userPrompt): ?string
    {
        $model = $cfg['model'] ?: 'gemini-2.0-flash';
        $url = "https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent?key=".urlencode($cfg['gemini_api_key']);

        $res = Http::timeout(25)->post($url, [
            'systemInstruction' => [
                'parts' => [['text' => $systemPrompt]],
            ],
            'contents' => [[
                'parts' => [['text' => $userPrompt]],
            ]],
            'generationConfig' => [
                'temperature' => $cfg['temperature'],
                'maxOutputTokens' => $cfg['max_tokens'],
            ],
        ]);

        if (! $res->successful()) {
            return null;
        }

        return $res->json('candidates.0.content.parts.0.text');
    }

    private function callAnthropic(array $cfg, string $systemPrompt, string $userPrompt): ?string
    {
        $res = Http::withHeaders([
            'x-api-key' => $cfg['anthropic_api_key'],
            'anthropic-version' => '2023-06-01',
        ])->timeout(25)->post('https://api.anthropic.com/v1/messages', [
            'model' => $cfg['model'] ?: 'claude-3-5-sonnet-latest',
            'max_tokens' => $cfg['max_tokens'],
            'temperature' => $cfg['temperature'],
            'system' => $systemPrompt,
            'messages' => [
                ['role' => 'user', 'content' => $userPrompt],
            ],
        ]);

        if (! $res->successful()) {
            return null;
        }

        return $res->json('content.0.text');
    }
}
