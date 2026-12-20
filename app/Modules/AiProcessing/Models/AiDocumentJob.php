<?php

namespace App\Modules\AiProcessing\Models;

use App\Core\Models\Organization;
use App\Models\User;
use App\Modules\Documents\Models\Document;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AiDocumentJob extends Model
{
    use HasUuids;

    protected $fillable = [
        'organization_id',
        'document_id',
        'user_id',
        'job_type',
        'status',
        'extracted_text',
        'summary',
        'structured_data',
        'classification',
        'pages_processed',
        'provider',
        'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'structured_data' => 'array',
            'pages_processed' => 'integer',
            'completed_at' => 'datetime',
        ];
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function document(): BelongsTo
    {
        return $this->belongsTo(Document::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
