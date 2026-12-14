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
