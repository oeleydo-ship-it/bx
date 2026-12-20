<?php

namespace App\Modules\WorkflowAutomation\Models;

use App\Core\Models\Organization;
use App\Models\User;
use App\Modules\Documents\Models\Folder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Workflow extends Model
{
    use HasUuids;

    public const STATUS_DRAFT = 'draft';

    public const STATUS_ACTIVE = 'active';

    public const STATUS_PAUSED = 'paused';

    public const STATUSES = [self::STATUS_DRAFT, self::STATUS_ACTIVE, self::STATUS_PAUSED];

    public const TRIGGER_MANUAL = 'manual';

    public const TRIGGER_DOCUMENT_UPLOADED = 'document_uploaded';

    public const TRIGGER_REQUEST_COMPLETED = 'request_completed';

    public const TRIGGERS = [self::TRIGGER_MANUAL, self::TRIGGER_DOCUMENT_UPLOADED, self::TRIGGER_REQUEST_COMPLETED];

    protected $fillable = [
        'organization_id',
        'created_by',
        'updated_by',
        'name',
        'description',
        'status',
        'trigger_type',
        'condition_folder_id',
        'condition_extensions',
    ];

    protected function casts(): array
    {
        return [
            'condition_extensions' => 'array',
        ];
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function steps(): HasMany
    {
        return $this->hasMany(WorkflowStep::class)->orderBy('position');
    }

    public function runs(): HasMany
    {
        return $this->hasMany(WorkflowRun::class);
    }

    public function conditionFolder(): BelongsTo
    {
        return $this->belongsTo(Folder::class, 'condition_folder_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function isActive(): bool
    {
        return $this->status === self::STATUS_ACTIVE;
    }
}
