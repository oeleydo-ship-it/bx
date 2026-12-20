<?php

namespace App\Modules\Documents\Models;

use App\Models\User;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ExpiryReminderNote extends Model
{
    use HasUuids;

    protected $fillable = [
        'expiry_reminder_id',
        'user_id',
        'entry_type',
        'content',
        'metadata',
    ];

    protected function casts(): array
    {
        return [
            'metadata' => 'array',
        ];
    }

    public function reminder(): BelongsTo
    {
        return $this->belongsTo(ExpiryReminder::class, 'expiry_reminder_id');
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }
}
