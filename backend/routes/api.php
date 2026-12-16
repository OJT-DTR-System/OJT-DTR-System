<?php

declare(strict_types=1);

use App\Http\Controllers\Api\V1\Admin\IdTemplateController;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    Route::get('/health', function () {
        return response()->json([
            'status' => 'ok',
            'database' => DB::connection()->getDatabaseName(),
        ]);
    });

    Route::get('/id-templates/logo/{filename}', [IdTemplateController::class, 'serveLogo'])
        ->where('filename', '[A-Za-z0-9._-]+');

    require __DIR__.'/api/v1-auth.php';
    require __DIR__.'/api/v1-admin.php';
    require __DIR__.'/api/v1-intern.php';
    require __DIR__.'/api/v1-scanner.php';
});
