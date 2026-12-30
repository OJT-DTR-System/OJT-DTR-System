<?php

declare(strict_types=1);

use App\Http\Controllers\Api\V1\Admin\IdTemplateController;
use App\Http\Controllers\Api\V1\Intern\CorrectionRequestController;
use App\Http\Controllers\Api\V1\Intern\DashboardController;
use App\Http\Controllers\Api\V1\Intern\DtrController;
use App\Http\Controllers\Api\V1\Intern\LeaveRequestController;
use App\Http\Controllers\Api\V1\Intern\NotificationController;
use App\Http\Controllers\Api\V1\Intern\PhotoController;
use App\Http\Controllers\Api\V1\Intern\QrCodeController;
use Illuminate\Support\Facades\Route;

Route::prefix('intern')
    ->middleware(['auth:sanctum', 'approved', 'password.changed', 'role:intern', 'ability:session:web'])
    ->group(function (): void {
        // Intern in-app notifications (static read-all path before parameterized {notification}).
        Route::get('/me/notifications', [NotificationController::class, 'index']);
        Route::post('/me/notifications/read-all', [NotificationController::class, 'markAllAsRead']);
        Route::post('/me/notifications/{notification}/read', [NotificationController::class, 'markAsRead']);

        Route::get('/me/qr', [QrCodeController::class, 'show']);
        Route::get('/me/dashboard', [DashboardController::class, 'show']);
        Route::get('/me/dtr', [DtrController::class, 'index']);
        Route::get('/me/correction-requests', [CorrectionRequestController::class, 'index']);
        Route::post('/me/correction-requests', [CorrectionRequestController::class, 'store']);
        Route::delete('/me/correction-requests/{correctionRequest}', [CorrectionRequestController::class, 'destroy']);
        Route::get('/me/leave-requests', [LeaveRequestController::class, 'index']);
        Route::post('/me/leave-requests', [LeaveRequestController::class, 'store']);
        Route::post('/me/photo', [PhotoController::class, 'store']);
        Route::get('/id-template', [IdTemplateController::class, 'show']);
    });
