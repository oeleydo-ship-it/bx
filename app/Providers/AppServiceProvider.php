<?php

namespace App\Providers;

use App\Core\Services\DatabaseRequirement;
use App\Modules\ClientPortal\Models\DocumentRequest;
use App\Modules\Documents\Models\Document;
use App\Modules\WorkflowAutomation\Services\WorkflowEngine;
use Illuminate\Console\Events\CommandStarting;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\ServiceProvider;
use RuntimeException;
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
        $this->guardDatabaseCommands();
    }

    /**
     * Refuse to migrate or seed a production database that is not PostgreSQL.
     */
    private function guardDatabaseCommands(): void
    {
        Event::listen(function (CommandStarting $event): void {
            if (! in_array($event->command, DatabaseRequirement::GUARDED_COMMANDS, true)) {
                return;
            }

            if ($problem = app(DatabaseRequirement::class)->problem()) {
                throw new RuntimeException($problem);
            }
        });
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
