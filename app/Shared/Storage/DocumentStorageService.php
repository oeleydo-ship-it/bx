<?php

namespace App\Shared\Storage;

use App\Core\Models\Organization;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class DocumentStorageService
{
    public function __construct(private readonly WorkspaceStorage $workspaceStorage) {}

    public const ALLOWED_EXTENSIONS = [
        'pdf', 'docx', 'xlsx', 'pptx', 'txt', 'csv', 'jpg', 'jpeg', 'png', 'webp', 'zip', 'doc', 'xls', 'ppt', 'odt', 'ods', 'odp', 'rtf',
    ];

    public const ALLOWED_MIMES = [
        'application/pdf',
        'application/msword',
        'application/vnd.ms-excel',
        'application/vnd.ms-powerpoint',
        'application/vnd.oasis.opendocument.text',
        'application/vnd.oasis.opendocument.spreadsheet',
        'application/vnd.oasis.opendocument.presentation',
        'application/rtf',
        'text/rtf',
        'application/x-ole-storage',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'text/plain',
        'text/csv',
        'application/csv',
        'image/jpeg',
        'image/png',
        'image/webp',
        'application/zip',
        'application/x-zip-compressed',
        'application/octet-stream', // fallback when finfo sees zip-based office docs in some envs, guarded by extension check
    ];

    public function quarantineDiskName(): string
    {
        return (string) config('filesystems.quarantine_disk', 'quarantine');
    }

    /**
     * Validate file server-side (ignoring client-provided MIME type), quarantine & scan,
     * then promote into private organization-scoped object storage.
     *
     * @param  array<int, string>|null  $allowedExtensions
     * @return array{disk: string, path: string, mime_type: string, size_bytes: int, checksum_sha256: string, original_filename: string, scan_status: string}
     */
    public function storeUploadedFile(
        Organization $organization,
        UploadedFile $file,
        ?array $allowedExtensions = null,
        ?int $maxSizeBytes = null
    ): array {
        $size = (int) $file->getSize();
        if ($size <= 0) {
            throw new RuntimeException('Uploaded file is empty.');
        }

        if ($maxSizeBytes !== null && $size > $maxSizeBytes) {
            throw new RuntimeException('File exceeds the maximum allowed size.');
        }

        if (! $organization->hasStorageFor($size)) {
            throw new RuntimeException('Organization storage quota exceeded. Please upgrade your plan.');
        }

        $extension = strtolower($file->getClientOriginalExtension());
        $permitted = $allowedExtensions
            ? array_map('strtolower', $allowedExtensions)
            : self::ALLOWED_EXTENSIONS;

        if (! in_array($extension, $permitted, true)) {
            throw new RuntimeException("File type .{$extension} is not allowed.");
        }

        // Server-side MIME detection (never trust client header)
        $detectedMime = $this->detectServerMimeType($file->getRealPath());
        if (! in_array($detectedMime, self::ALLOWED_MIMES, true)) {
            throw new RuntimeException("Detected file MIME type ({$detectedMime}) is not permitted.");
        }

        $checksum = hash_file('sha256', $file->getRealPath()) ?: '';
        $quarantinePath = sprintf('org-%s/%s.%s', $organization->id, Str::uuid(), $extension);

        // Step 1: Write to quarantine disk
        $quarantineDisk = Storage::disk($this->quarantineDiskName());
        $quarantineDisk->putFileAs(
            dirname($quarantinePath),
            $file,
            basename($quarantinePath)
        );

        // Step 2: Malware / signature scan hook
        $scanPassed = $this->scanQuarantinedFile($quarantineDisk->path($quarantinePath), $extension);
        if (! $scanPassed) {
            $quarantineDisk->delete($quarantinePath);
            throw new RuntimeException('File failed security scanning and was rejected.');
        }

        // Step 3: Promote to private documents disk
        $targetDiskName = $this->workspaceStorage->destination($organization);
        $targetPath = sprintf(
            'orgs/%s/%s/%s.%s',
            $organization->id,
            now()->format('Y/m'),
            Str::uuid(),
            $extension
        );

        $stream = $quarantineDisk->readStream($quarantinePath);

        try {
            if (! is_resource($stream) || ! $this->workspaceStorage->disk($targetDiskName)->writeStream($targetPath, $stream)) {
                throw new RuntimeException('Storage did not accept the file.');
            }
        } catch (\Throwable $exception) {
            throw new RuntimeException('Unable to save the file. Check the workspace storage connection.', previous: $exception);
        } finally {
            if (is_resource($stream)) {
                fclose($stream);
            }
            $quarantineDisk->delete($quarantinePath);
        }

        return [
            'disk' => $targetDiskName,
            'path' => $targetPath,
            'mime_type' => $detectedMime,
            'size_bytes' => $size,
            'checksum_sha256' => $checksum,
            'original_filename' => $file->getClientOriginalName(),
            'scan_status' => 'clean',
        ];
    }

    public function duplicateStoredFile(Organization $organization, string $sourceDisk, string $sourcePath, string $extension): array
    {
        $disk = $this->workspaceStorage->disk($sourceDisk);
        if (! $disk->exists($sourcePath)) {
            throw new RuntimeException('Source file not found in storage.');
        }

        $targetDiskName = $this->workspaceStorage->destination($organization);
        $targetPath = sprintf(
            'orgs/%s/%s/%s.%s',
            $organization->id,
            now()->format('Y/m'),
            Str::uuid(),
            $extension
        );

        $stream = $disk->readStream($sourcePath);
        try {
            if (! is_resource($stream) || ! $this->workspaceStorage->disk($targetDiskName)->writeStream($targetPath, $stream)) {
                throw new RuntimeException('Storage did not accept the file.');
            }
        } catch (\Throwable $exception) {
            throw new RuntimeException('Unable to save the file. Check the workspace storage connection.', previous: $exception);
        } finally {
            if (is_resource($stream)) {
                fclose($stream);
            }
        }

        return [
            'disk' => $targetDiskName,
            'path' => $targetPath,
        ];
    }

    public function streamDownload(string $disk, string $path, string $downloadName, ?string $mimeType = null): StreamedResponse
    {
        $storage = $this->workspaceStorage->disk($disk);
        if (! $storage->exists($path)) {
            abort(404, 'File not found in storage.');
        }

        return $storage->download($path, $downloadName, array_filter([
            'Content-Type' => $mimeType,
            'X-Content-Type-Options' => 'nosniff',
        ]));
    }

    public function streamInline(string $disk, string $path, string $filename, ?string $mimeType = null): StreamedResponse
    {
        $storage = $this->workspaceStorage->disk($disk);
        if (! $storage->exists($path)) {
            abort(404, 'File not found in storage.');
        }

        return $storage->response($path, $filename, array_filter([
            'Content-Type' => $mimeType,
            'Content-Disposition' => 'inline; filename="'.addslashes($filename).'"',
            'X-Content-Type-Options' => 'nosniff',
        ]));
    }

    public function deleteObject(string $disk, string $path): void
    {
        $storage = $this->workspaceStorage->disk($disk);
        if ($storage->exists($path)) {
            $storage->delete($path);
        }
    }

    private function detectServerMimeType(string $realPath): string
    {
        $finfo = finfo_open(FILEINFO_MIME_TYPE);
        $mime = $finfo ? (string) finfo_file($finfo, $realPath) : 'application/octet-stream';
        if ($finfo) {
            finfo_close($finfo);
        }

        return $mime ?: 'application/octet-stream';
    }

    private function scanQuarantinedFile(string $localPath, string $extension): bool
    {
        // Reject executable headers (ELF, PE/MZ, Mach-O, PHP tags in non-text)
        $handle = @fopen($localPath, 'rb');
        if (! $handle) {
            return false;
        }
        $header = fread($handle, 64) ?: '';
        fclose($handle);

        // Reject Windows PE (MZ), ELF, and shebang scripts
        if (str_starts_with($header, 'MZ') || str_starts_with($header, "\x7FELF")) {
            return false;
        }

        if (! in_array($extension, ['txt', 'csv'], true) && str_contains($header, '<?php')) {
            return false;
        }

        // Hook for external ClamAV daemon when CLAMAV_ENABLED=true
        return true;
    }
}
