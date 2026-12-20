<?php

namespace App\Modules\DocumentGenerator\Models;

use App\Core\Models\Organization;
use App\Models\User;
use App\Modules\ClientPortal\Models\Client;
use App\Modules\Documents\Models\Document;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class GeneratedDocument extends Model
{
    use HasUuids;

    protected $fillable = [
        'organization_id',
        'template_id',
        'document_id',
        'client_id',
        'created_by',
        'title',
        'format',
        'field_values',
    ];

    protected function casts(): array
    {
        return [
            'field_values' => 'array',
        ];
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function template(): BelongsTo
    {
        return $this->belongsTo(GeneratorTemplate::class, 'template_id');
    }

    public function document(): BelongsTo
    {
        return $this->belongsTo(Document::class);
    }

    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
