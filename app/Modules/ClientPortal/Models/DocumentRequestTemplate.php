<?php

namespace App\Modules\ClientPortal\Models;

use App\Core\Models\Organization;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class DocumentRequestTemplate extends Model
{
    use HasUuids;

    protected $fillable = [
        'organization_id',
        'name',
        'description',
        'default_due_days',
        'reminder_enabled',
        'is_system',
    ];

    protected function casts(): array
    {
        return [
            'default_due_days' => 'integer',
            'reminder_enabled' => 'boolean',
            'is_system' => 'boolean',
        ];
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(DocumentRequestTemplateItem::class, 'template_id')->orderBy('sort_order');
    }
}
