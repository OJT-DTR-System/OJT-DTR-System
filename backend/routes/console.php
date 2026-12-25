<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Monthly scheduled check for announced Philippine holidays via Nager.Date (Decision D5).
Schedule::command('holidays:detect')
    ->monthlyOn(1, '02:00')
    ->timezone('Asia/Manila')
    ->withoutOverlapping();

// Daily weekday database backup during office hours (default 5:15 PM Asia/Manila, max 5 stored).
Schedule::command('dtr:backup --trigger=scheduled')
    ->weekdays()
    ->at((string) config('backup.schedule_time', '17:15'))
    ->timezone('Asia/Manila')
    ->withoutOverlapping();
