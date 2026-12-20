<?php

namespace App\Modules\WorkflowAutomation\Models;

use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class WorkflowStep extends Model
{
    protected $fillable = [
        'workflow_id',
        'position',
        'name',
        'approver_id',
        'due_in_days',
    ];

    protected function casts(): array
    {
        return [
            'position' => 'integer',
            'due_in_days' => 'integer',
        ];
    }

    public function workflow(): BelongsTo
    {
        return $this->belongsTo(Workflow::class);
    }

    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approver_id');
    }
}
