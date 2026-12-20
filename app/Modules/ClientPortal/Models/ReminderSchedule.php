<?php

namespace App\Modules\ClientPortal\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ReminderSchedule extends Model
{
    use HasUuids;

    protected $fillable = [
        'document_request_id',
        'days_offset',
        'is_enabled',
    ];

    protected function casts(): array
    {
        return [
            'days_offset' => 'integer',
            'is_enabled' => 'boolean',
        ];
    }

    public function request(): BelongsTo
    {
        return $this->belongsTo(DocumentRequest::class, 'document_request_id');
    }
}
