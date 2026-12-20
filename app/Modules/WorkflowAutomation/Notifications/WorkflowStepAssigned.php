<?php

namespace App\Modules\WorkflowAutomation\Notifications;

use Illuminate\Notifications\Notification;

/**
 * In-app only: approvals are reviewed in the Workflow Automation queue, and nothing is emailed.
 */
class WorkflowStepAssigned extends Notification
{
    public function __construct(
        public readonly string $runId,
        public readonly string $workflowName,
        public readonly string $subjectName,
        public readonly string $stepName,
    ) {}

    /**
     * @return array<int, string>
     */
    public function via(object $notifiable): array
    {
        return ['database'];
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(object $notifiable): array
    {
        return [
            'event_type' => 'workflow.step_assigned',
            'title' => "Approval needed: {$this->subjectName}",
            'body' => "{$this->workflowName} is waiting for your decision on \"{$this->stepName}\".",
            'action_url' => "/app/workflow-automation/runs/{$this->runId}",
        ];
    }
}
