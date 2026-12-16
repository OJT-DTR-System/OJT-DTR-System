<?php

declare(strict_types=1);

use App\Http\Controllers\Api\V1\Admin\ScannerController;
use Illuminate\Support\Facades\Route;

// Dedicated standalone scanner kiosk endpoints (/scanner) isolated from full admin APIs.
Route::prefix('scanner')
    ->middleware(['auth:sanctum', 'approved', 'role:admin'])
    ->group(function (): void {
        // One-time exchange of URL claim fragment for a device-bound scanner:kiosk token.
        Route::post('/claim', [ScannerController::class, 'claim'])
            ->middleware(['ability:scanner:claim', 'throttle:scanner-claim']);

        // Active kiosk operations permitted only for scanner:kiosk (or full admin) tokens.
        Route::middleware('ability:scanner:kiosk')->group(function (): void {
            Route::get('/status', [ScannerController::class, 'status']);
            Route::get('/bootstrap', [ScannerController::class, 'bootstrap']);
            Route::post('/scan', [ScannerController::class, 'scan']);
            Route::get('/recent', [ScannerController::class, 'recent']);
        });
    });
