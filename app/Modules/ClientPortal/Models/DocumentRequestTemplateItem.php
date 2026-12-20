<?php

namespace App\Modules\ClientPortal\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DocumentRequestTemplateItem extends Model
{
    use HasUuids;

    protected $fillable = [
        'template_id',
        'name',
        'description',
        'is_required',
        'allowed_extensions',
        'max_file_size_mb',
        'allow_multiple',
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

    public function template(): BelongsTo
    {
        return $this->belongsTo(DocumentRequestTemplate::class, 'template_id');
    }
}
