<?php

declare(strict_types=1);

use App\Http\Controllers\Api\V1\Admin\ScannerController;
use Illuminate\Support\Facades\Route;

// Dedicated standalone scanner kiosk endpoints (/scanner) — permanent availability with admin auth and scan rate limiting.
Route::prefix('scanner')
    ->middleware(['auth:sanctum', 'approved', 'role:admin', 'ability:admin:full'])
    ->group(function (): void {
        Route::get('/status', [ScannerController::class, 'status']);
        Route::get('/bootstrap', [ScannerController::class, 'bootstrap']);
        Route::post('/scan', [ScannerController::class, 'scan'])->middleware('throttle:scanner-scan');
        Route::get('/recent', [ScannerController::class, 'recent']);
    });
