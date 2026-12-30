<?php

declare(strict_types=1);

use App\Http\Controllers\Api\V1\Admin\IdTemplateController;
use App\Http\Controllers\Api\V1\InternPhotoController;
use App\Http\Controllers\Api\V1\OfficeController;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    Route::get('/health', function () {
        DB::connection()->getPdo();

        return response()->json([
            'status' => 'ok',
            'database' => app()->isLocal() ? DB::connection()->getDatabaseName() : 'connected',
        ]);
    });

    Route::get('/id-templates/logo/{filename}', [IdTemplateController::class, 'serveLogo'])
        ->where('filename', '[A-Za-z0-9._-]+');

    Route::get('/intern-photos/{internProfile}', [InternPhotoController::class, 'show'])
        ->middleware('signed')
        ->name('api.v1.intern-photos.show');

    Route::get('/offices', [OfficeController::class, 'index']);

    require __DIR__.'/api/v1-auth.php';
    require __DIR__.'/api/v1-admin.php';
    require __DIR__.'/api/v1-intern.php';
    require __DIR__.'/api/v1-scanner.php';
});
