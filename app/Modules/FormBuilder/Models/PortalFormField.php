<?php

namespace App\Modules\FormBuilder\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PortalFormField extends Model
{
    use HasUuids;

    public const VALID_TYPES = [
        'text',
        'textarea',
        'email',
        'phone',
        'number',
        'url',
        'date',
        'time',
        'select',
        'radio',
        'checkbox',
        'toggle',
        'rating',
        'file_upload',
        'signature',
        'heading',
        'divider',
    ];

    protected $fillable = [
        'portal_form_id',
        'field_key',
        'type',
        'label',
        'placeholder',
        'help_text',
        'default_value',
        'is_required',
        'width',
        'sort_order',
        'options',
        'validation_rules',
        'upload_config',
        'conditional_logic',
    ];

    protected function casts(): array
    {
        return [
            'is_required' => 'boolean',
            'sort_order' => 'integer',
            'options' => 'array',
            'validation_rules' => 'array',
            'upload_config' => 'array',
            'conditional_logic' => 'array',
        ];
    }

    public function form(): BelongsTo
    {
        return $this->belongsTo(PortalForm::class, 'portal_form_id');
    }
}
