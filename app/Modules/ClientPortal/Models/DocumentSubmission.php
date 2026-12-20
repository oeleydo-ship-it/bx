<?php

namespace App\Modules\ClientPortal\Models;

use App\Modules\Documents\Models\Document;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class DocumentSubmission extends Model
{
    use HasUuids;

    protected $fillable = [
        'document_request_item_id',
        'document_id',
        'version_number',
        'uploaded_by_name',
        'uploaded_by_email',
        'status',
        'submitted_at',
    ];

    protected function casts(): array
    {
        return [
            'version_number' => 'integer',
            'submitted_at' => 'datetime',
        ];
    }

    public function item(): BelongsTo
    {
        return $this->belongsTo(DocumentRequestItem::class, 'document_request_item_id');
    }

    public function document(): BelongsTo
    {
        return $this->belongsTo(Document::class);
    }

    public function reviews(): HasMany
    {
        return $this->hasMany(DocumentReview::class)->orderByDesc('created_at');
    }
}
