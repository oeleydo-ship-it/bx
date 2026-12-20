<?php

namespace App\Modules\WorkflowAutomation\Models;

use App\Models\User;
use App\Modules\ClientPortal\Models\DocumentRequest;
use App\Modules\Documents\Models\Document;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class WorkflowRun extends Model
{
    use HasUuids;

    public const STATUS_IN_PROGRESS = 'in_progress';

    public const STATUS_APPROVED = 'approved';

    public const STATUS_REJECTED = 'rejected';

    public const STATUS_CANCELLED = 'cancelled';

    public const STATUS_FAILED = 'failed';

    protected $fillable = [
        'organization_id',
        'workflow_id',
        'workflow_name',
        'document_id',
        'document_request_id',
        'subject_name',
        'trigger',
        'status',
        'current_position',
        'started_by',
        'active_key',
        'error',
        'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'current_position' => 'integer',
            'completed_at' => 'datetime',
        ];
    }

    public function workflow(): BelongsTo
    {
        return $this->belongsTo(Workflow::class);
    }

    public function document(): BelongsTo
    {
        return $this->belongsTo(Document::class)->withTrashed();
    }

    public function documentRequest(): BelongsTo
    {
        return $this->belongsTo(DocumentRequest::class);
    }

    public function starter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'started_by');
    }

    public function steps(): HasMany
    {
        return $this->hasMany(WorkflowRunStep::class)->orderBy('position');
    }

    public function events(): HasMany
    {
        return $this->hasMany(WorkflowRunEvent::class)->orderBy('id');
    }

    public function isOpen(): bool
    {
        return $this->status === self::STATUS_IN_PROGRESS;
    }

    /**
     * The key that stops two open runs of one workflow for the same document or request.
     */
    public static function activeKeyFor(string $workflowId, ?string $documentId, ?string $documentRequestId): string
    {
        return $documentId !== null
            ? "{$workflowId}:document:{$documentId}"
            : "{$workflowId}:request:{$documentRequestId}";
    }
}
