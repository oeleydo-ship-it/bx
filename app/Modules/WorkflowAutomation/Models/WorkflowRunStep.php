<?php

namespace App\Modules\WorkflowAutomation\Models;

use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class WorkflowRunStep extends Model
{
    public const STATUS_PENDING = 'pending';

    public const STATUS_WAITING = 'waiting';

    public const STATUS_APPROVED = 'approved';

    public const STATUS_REJECTED = 'rejected';

    public const STATUS_SKIPPED = 'skipped';

    protected $fillable = [
        'workflow_run_id',
        'position',
        'name',
        'approver_id',
        'approver_name',
        'due_in_days',
        'status',
        'activated_at',
        'due_at',
        'decided_by',
        'decided_at',
        'comment',
    ];

    protected function casts(): array
    {
        return [
            'position' => 'integer',
            'due_in_days' => 'integer',
            'activated_at' => 'datetime',
            'due_at' => 'datetime',
            'decided_at' => 'datetime',
        ];
    }

    public function run(): BelongsTo
    {
        return $this->belongsTo(WorkflowRun::class, 'workflow_run_id');
    }

    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approver_id');
    }
}
