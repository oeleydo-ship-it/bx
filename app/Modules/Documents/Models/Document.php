<?php

namespace App\Modules\Documents\Models;

use App\Core\Models\Organization;
use App\Models\User;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Document extends Model
{
    use HasUuids, SoftDeletes;

    protected $fillable = [
        'organization_id',
        'folder_id',
        'owner_id',
        'name',
        'original_filename',
        'mime_type',
        'extension',
        'size_bytes',
        'storage_disk',
        'storage_path',
        'checksum_sha256',
        'scan_status',
        'description',
        'is_starred',
        'source',
        'source_reference_id',
        'current_version',
        'last_accessed_at',
    ];

    protected function casts(): array
    {
        return [
            'size_bytes' => 'integer',
            'is_starred' => 'boolean',
            'current_version' => 'integer',
            'last_accessed_at' => 'datetime',
        ];
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function folder(): BelongsTo
    {
        return $this->belongsTo(Folder::class);
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }

    public function versions(): HasMany
    {
        return $this->hasMany(DocumentVersion::class)->orderByDesc('version_number');
    }

    public function tags(): BelongsToMany
    {
        return $this->belongsToMany(Tag::class, 'document_tags');
    }

    public function shares(): HasMany
    {
        return $this->hasMany(DocumentShare::class);
    }

    public function accessLogs(): HasMany
    {
        return $this->hasMany(DocumentAccessLog::class);
    }

    public function isPreviewable(): bool
    {
        return str_starts_with($this->mime_type, 'image/')
            || $this->mime_type === 'application/pdf'
            || str_starts_with($this->mime_type, 'text/');
    }
}
