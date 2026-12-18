<?php

declare(strict_types=1);

use App\Http\Controllers\Api\V1\Admin\ScannerController;
use Illuminate\Support\Facades\Route;

// Dedicated standalone scanner kiosk endpoints (/scanner) — always ready, fixed URL, no expiry.
Route::prefix('scanner')
    ->group(function (): void {
        Route::get('/status', [ScannerController::class, 'status']);
        Route::get('/bootstrap', [ScannerController::class, 'bootstrap']);
        Route::post('/scan', [ScannerController::class, 'scan']);
        Route::get('/recent', [ScannerController::class, 'recent']);
    });
