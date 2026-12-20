<?php

namespace App\Providers;

use App\Modules\ClientPortal\Models\DocumentRequest;
use App\Modules\Documents\Models\Document;
use App\Modules\WorkflowAutomation\Services\WorkflowEngine;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\ServiceProvider;
use Throwable;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        $this->registerWorkflowTriggers();
    }

    /**
     * Start Workflow Automation runs from existing model events, after the surrounding transaction commits,
     * so an upload or status change that rolls back never starts a run and a workflow error never breaks it.
     */
    private function registerWorkflowTriggers(): void
    {
        $runSafely = function (callable $callback): void {
            DB::afterCommit(function () use ($callback): void {
                try {
                    $callback(app(WorkflowEngine::class));
                } catch (Throwable $exception) {
                    Log::warning('Workflow trigger skipped', ['error' => $exception->getMessage()]);
                }
            });
        };

        Document::created(function (Document $document) use ($runSafely): void {
            $runSafely(fn (WorkflowEngine $engine) => $engine->handleDocumentCreated($document));
        });

        DocumentRequest::updated(function (DocumentRequest $documentRequest) use ($runSafely): void {
            if ($documentRequest->wasChanged('status') && $documentRequest->status === DocumentRequest::STATUS_COMPLETED) {
                $runSafely(fn (WorkflowEngine $engine) => $engine->handleRequestCompleted($documentRequest));
            }
        });
    }
}
