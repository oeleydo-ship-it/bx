<?php

namespace App\Shared\Storage;

use App\Core\Models\Organization;
use App\Core\Models\PlatformSetting;
use App\Core\Services\PlatformSettingsService;
use Aws\CommandInterface;
use Aws\Middleware;
use Illuminate\Filesystem\AwsS3V3Adapter;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

class WorkspaceStorage
{
    public const LOCAL = 'documents_local';

    public const ENTITLEMENT = 'storage.external';

    public function __construct(private readonly PlatformSettingsService $settings) {}

    /** @return array{profile: ?string, default: string} */
    public function policy(): array
    {
        $policy = $this->settings->get('storage.policy');
        if ($policy !== null) {
            return json_decode($policy, true, flags: JSON_THROW_ON_ERROR);
        }

        $disk = config('filesystems.documents_disk', self::LOCAL);

        return ['profile' => $disk === self::LOCAL ? null : $disk, 'default' => $disk === self::LOCAL ? 'local' : 'external'];
    }

    public function allowsExternal(Organization $organization): bool
    {
        return $organization->currentPlan()?->hasEntitlement(self::ENTITLEMENT) ?? false;
    }

    public function destination(Organization $organization): string
    {
        $policy = $this->policy();
        $choice = $organization->settings['documents']['storage_mode'] ?? 'default';
        $mode = $choice === 'default' ? $policy['default'] : $choice;
        if ($mode === 'local' || ! $policy['profile'] || ! $this->allowsExternal($organization)) {
            return self::LOCAL;
        }

        return $policy['profile'];
    }

    /** @return array<string, string> */
    public function labels(): array
    {
        $labels = PlatformSetting::where('key', 'like', 'storage.label.%')->pluck('value', 'key')
            ->mapWithKeys(fn (string $label, string $key): array => [substr($key, strlen('storage.label.')) => $label])
            ->all();
        $legacy = config('filesystems.documents_disk');
        if ($legacy && $legacy !== self::LOCAL) {
            $labels[$legacy] = 'Environment · '.$legacy;
        }

        return $labels;
    }

    public function disk(string $name): FilesystemAdapter
    {
        if (str_starts_with($name, 'cloud_') && ! config("filesystems.disks.{$name}")) {
            $value = $this->settings->get("storage.profile.{$name}");
            if (! $value) {
                throw new RuntimeException('The document storage connection is unavailable.');
            }
            $profile = json_decode($value, true, flags: JSON_THROW_ON_ERROR);
            config(["filesystems.disks.{$name}" => [
                'driver' => 's3',
                'key' => $profile['access_key'],
                'secret' => $profile['secret_key'],
                'bucket' => $profile['bucket'],
                'region' => $profile['region'],
                'endpoint' => $profile['endpoint'],
                'use_path_style_endpoint' => $profile['path_style'],
                'visibility' => 'private',
                'throw' => true,
                'http' => ['connect_timeout' => 5, 'timeout' => 120],
            ]]);
        }

        $disk = Storage::disk($name);
        if ($disk instanceof AwsS3V3Adapter && str_starts_with($name, 'cloud_')) {
            $handlers = $disk->getClient()->getHandlerList();
            if (! $handlers->hasMiddleware('workspace-private-bucket')) {
                // Bucket-owner enforced S3 and R2 reject object ACL headers. Use the private bucket policy.
                $handlers->appendInit(Middleware::mapCommand(function (CommandInterface $command): CommandInterface {
                    unset($command['ACL']);

                    return $command;
                }), 'workspace-private-bucket');
            }
        }

        return $disk;
    }
}
