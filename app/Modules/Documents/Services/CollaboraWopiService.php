<?php

namespace App\Modules\Documents\Services;

use App\Models\User;
use App\Modules\Documents\Models\Document;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

class CollaboraWopiService
{
    public const OFFICE_EXTENSIONS = [
        'docx', 'doc', 'odt', 'rtf',
        'xlsx', 'xls', 'ods', 'csv',
        'pptx', 'ppt', 'odp',
    ];

    public function isOfficeDocument(Document $document): bool
    {
        return in_array(strtolower($document->extension), self::OFFICE_EXTENSIONS, true);
    }

    public function isEnabled(): bool
    {
        return (bool) config('services.collabora.enabled', true)
            && ! empty(config('services.collabora.url'));
    }

    public function collaboraUrl(): string
    {
        return rtrim((string) config('services.collabora.url', 'http://localhost:9980'), '/');
    }

    public function wopiHost(): string
    {
        return rtrim((string) config('services.collabora.wopi_host', config('app.url', 'http://host.docker.internal:8090')), '/');
    }

    /**
     * Issue a short-lived, high-entropy, tenant-scoped WOPI access token stored in cache.
     *
     * @return array{token: string, ttl_ms: int}
     */
    public function issueToken(Document $document, User $user, bool $canWrite): array
    {
        $ttlMinutes = max(10, (int) config('services.collabora.token_ttl_minutes', 120));
        $expiresAt = now()->addMinutes($ttlMinutes);
        $plainToken = Str::random(64);

        Cache::put(
            $this->cacheKey($plainToken),
            [
                'document_id' => $document->id,
                'organization_id' => $document->organization_id,
                'user_id' => $user->id,
                'user_name' => $user->name,
                'can_write' => $canWrite,
            ],
            $expiresAt
        );

        return [
            'token' => $plainToken,
            'ttl_ms' => $expiresAt->getTimestampMs(),
        ];
    }

    /**
     * Validate a WOPI access token against the requested document and return its payload.
     *
     * @return array{document_id: string, organization_id: string, user_id: int, user_name: string, can_write: bool}|null
     */
    public function validateToken(string $plainToken, Document $document): ?array
    {
        if ($plainToken === '') {
            return null;
        }

        $payload = Cache::get($this->cacheKey($plainToken));
        if (! is_array($payload)) {
            return null;
        }

        if (
            ($payload['document_id'] ?? null) !== $document->id
            || ($payload['organization_id'] ?? null) !== $document->organization_id
        ) {
            return null;
        }

        return $payload;
    }

    /**
     * Query Collabora Online /hosting/discovery XML (cached 10 minutes) to get the exact action URL
     * for a given extension and mode ('view' or 'edit').
     *
     * @return array{reachable: bool, action_url: string}
     */
    public function resolveActionUrl(string $extension, string $mode = 'view'): array
    {
        $ext = strtolower($extension);
        $baseUrl = $this->collaboraUrl();

        $discoveryMap = Cache::get('collabora_discovery_map');

        if (! is_array($discoveryMap) || empty($discoveryMap)) {
            $discoveryMap = null;
            try {
                $response = Http::timeout(4)->get("{$baseUrl}/hosting/discovery");
                if ($response->successful()) {
                    $xml = @simplexml_load_string($response->body());
                    if ($xml) {
                        $map = [];
                        foreach ($xml->xpath('//action') ?: [] as $action) {
                            $attrs = $action->attributes();
                            $aExt = strtolower((string) ($attrs['ext'] ?? ''));
                            $aName = strtolower((string) ($attrs['name'] ?? ''));
                            $urlSrc = (string) ($attrs['urlsrc'] ?? '');
                            if ($aExt !== '' && $aName !== '' && $urlSrc !== '') {
                                $map["{$aExt}:{$aName}"] = $urlSrc;
                            }
                        }

                        if (! empty($map)) {
                            $discoveryMap = $map;
                            Cache::put('collabora_discovery_map', $map, now()->addMinutes(10));
                        }
                    }
                }
            } catch (\Throwable) {
                $discoveryMap = null;
            }
        }

        if (is_array($discoveryMap) && ! empty($discoveryMap)) {
            $url = $discoveryMap["{$ext}:{$mode}"]
                ?? $discoveryMap["{$ext}:edit"]
                ?? $discoveryMap["{$ext}:view"]
                ?? null;

            if ($url) {
                return ['reachable' => true, 'action_url' => $url];
            }
        }

        return [
            'reachable' => is_array($discoveryMap) && ! empty($discoveryMap),
            'action_url' => "{$baseUrl}/browser/dist/cool.html?",
        ];
    }

    /**
     * Build the complete WOPI iframe launch configuration for React.
     */
    public function buildLaunchConfig(Document $document, User $user, string $mode = 'view'): array
    {
        $canWrite = $mode === 'edit'
            && $user->hasPermissionIn($document->organization, 'documents.edit');

        $issued = $this->issueToken($document, $user, $canWrite);
        $discovery = $this->resolveActionUrl($document->extension, $canWrite ? 'edit' : 'view');

        $wopiSrc = "{$this->wopiHost()}/wopi/files/{$document->id}";
        $cleanActionUrl = rtrim($discovery['action_url'], '&?');
        $separator = str_contains($cleanActionUrl, '?') ? '&' : '?';
        $iframeActionUrl = $cleanActionUrl.$separator.'WOPISrc='.urlencode($wopiSrc);

        return [
            'enabled' => $this->isEnabled(),
            'reachable' => $discovery['reachable'],
            'collabora_url' => $this->collaboraUrl(),
            'wopi_src' => $wopiSrc,
            'action_url' => $iframeActionUrl,
            'access_token' => $issued['token'],
            'access_token_ttl' => $issued['ttl_ms'],
            'can_write' => $canWrite,
            'mode' => $canWrite ? 'edit' : 'view',
        ];
    }

    private function cacheKey(string $plainToken): string
    {
        return 'wopi_token_'.hash('sha256', $plainToken);
    }
}
