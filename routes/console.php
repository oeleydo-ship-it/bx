<?php

use App\Modules\ClientPortal\Services\DocumentRequestService;
use App\Modules\Documents\Services\ExpiryReminderService;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('portal:send-reminders', function (DocumentRequestService $service) {
    $count = $service->processDueReminders();
    $this->info("Processed automated reminders: {$count} sent.");
})->purpose('Send due automated document request reminders');

Artisan::command('reminders:process-expiries', function (ExpiryReminderService $service) {
    $count = $service->processDueReminders();
    $this->info("Processed document expiry & renewal reminders: {$count} sent.");
})->purpose('Send due document expiry and subscription renewal reminders');

Schedule::command('portal:send-reminders')->dailyAt('09:00');
Schedule::command('reminders:process-expiries')->dailyAt('08:30');
