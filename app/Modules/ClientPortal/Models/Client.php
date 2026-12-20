<?php

namespace App\Modules\ClientPortal\Models;

use App\Core\Models\Organization;
use App\Modules\Documents\Models\Folder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Client extends Model
{
    use HasUuids, SoftDeletes;

    protected $fillable = [
        'organization_id',
        'name',
        'type',
        'email',
        'phone',
        'company_name',
        'contact_person',
        'status',
        'notes',
        'tags',
        'documents_folder_id',
    ];

    protected function casts(): array
    {
        return [
            'tags' => 'array',
        ];
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function documentsFolder(): BelongsTo
    {
        return $this->belongsTo(Folder::class, 'documents_folder_id');
    }

    public function documentRequests(): HasMany
    {
        return $this->hasMany(DocumentRequest::class);
    }
}
