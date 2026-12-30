<?php

declare(strict_types=1);

use App\Http\Controllers\Api\V1\Admin\ScannerController;
use Illuminate\Support\Facades\Route;

// Dedicated standalone scanner kiosk endpoints (/scanner/{code}) — accessible via secret kiosk code or admin auth.
Route::prefix('scanner')
    ->middleware(['throttle:scanner-access', 'scanner.access'])
    ->group(function (): void {
        Route::get('/status', [ScannerController::class, 'status']);
        Route::get('/bootstrap', [ScannerController::class, 'bootstrap']);
        Route::post('/scan', [ScannerController::class, 'scan'])->middleware('throttle:scanner-scan');
        Route::post('/scans/{scan}/photo', [ScannerController::class, 'uploadPhoto'])->middleware('throttle:scanner-scan');
        Route::get('/recent', [ScannerController::class, 'recent']);
    });
