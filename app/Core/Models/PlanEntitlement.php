<?php

namespace App\Core\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PlanEntitlement extends Model
{
    protected $fillable = [
        'plan_id',
        'entitlement_key',
        'limit_value',
        'is_enabled',
    ];

    protected function casts(): array
    {
        return [
            'limit_value' => 'integer',
            'is_enabled' => 'boolean',
        ];
    }

    public function plan(): BelongsTo
    {
        return $this->belongsTo(Plan::class);
    }
}
