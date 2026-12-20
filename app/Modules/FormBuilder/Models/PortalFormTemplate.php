<?php

namespace App\Modules\FormBuilder\Models;

use App\Core\Models\Organization;
use App\Models\User;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PortalFormTemplate extends Model
{
    use HasUuids;

    protected $fillable = [
        'organization_id',
        'created_by',
        'name',
        'description',
        'category',
        'submit_button_label',
        'fields',
    ];

    protected function casts(): array
    {
        return [
            'fields' => 'array',
        ];
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
