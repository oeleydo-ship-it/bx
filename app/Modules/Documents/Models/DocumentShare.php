<?php

namespace App\Modules\Documents\Models;

use App\Core\Models\Organization;
use App\Models\User;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class DocumentShare extends Model
{
    use HasUuids;

    protected $fillable = [
        'document_id',
        'organization_id',
        'created_by',
        'shared_with_user_id',
        'token_hash',
        'password_hash',
        'permission',
        'allow_download',
        'expires_at',
        'revoked_at',
    ];

    protected $hidden = [
        'token_hash',
        'password_hash',
    ];

    protected function casts(): array
    {
        return [
            'allow_download' => 'boolean',
            'expires_at' => 'datetime',
            'revoked_at' => 'datetime',
            'last_viewed_at' => 'datetime',
        ];
    }

    public function document(): BelongsTo
    {
        return $this->belongsTo(Document::class);
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function recipient(): BelongsTo
    {
        return $this->belongsTo(User::class, 'shared_with_user_id');
    }

    /**
     * Opens, previews and downloads made through this share link.
     */
    public function accessLogs(): HasMany
    {
        return $this->hasMany(DocumentAccessLog::class, 'share_id');
    }

    public function isActive(): bool
    {
        if ($this->revoked_at !== null) {
            return false;
        }
        if ($this->expires_at !== null && $this->expires_at->isPast()) {
            return false;
        }

        return true;
    }
}
