<?php

namespace App\Modules\ClientPortal\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class DocumentRequestItem extends Model
{
    use HasUuids;

    protected $fillable = [
        'document_request_id',
        'name',
        'description',
        'is_required',
        'allowed_extensions',
        'max_file_size_mb',
        'allow_multiple',
        'status',
        'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'is_required' => 'boolean',
            'allowed_extensions' => 'array',
            'max_file_size_mb' => 'integer',
            'allow_multiple' => 'boolean',
            'sort_order' => 'integer',
        ];
    }

    public function request(): BelongsTo
    {
        return $this->belongsTo(DocumentRequest::class, 'document_request_id');
    }

    public function submissions(): HasMany
    {
        return $this->hasMany(DocumentSubmission::class)->orderByDesc('version_number');
    }
}
