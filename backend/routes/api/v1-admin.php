<?php

declare(strict_types=1);

use App\Http\Controllers\Api\V1\Admin\ArrangementController;
use App\Http\Controllers\Api\V1\Admin\AttendanceController;
use App\Http\Controllers\Api\V1\Admin\AuditLogController;
use App\Http\Controllers\Api\V1\Admin\BackupController;
use App\Http\Controllers\Api\V1\Admin\CorrectionRequestController;
use App\Http\Controllers\Api\V1\Admin\DashboardController;
use App\Http\Controllers\Api\V1\Admin\HolidayController;
use App\Http\Controllers\Api\V1\Admin\IdTemplateController;
use App\Http\Controllers\Api\V1\Admin\InternController;
use App\Http\Controllers\Api\V1\Admin\LeaveRequestController;
use App\Http\Controllers\Api\V1\Admin\NotificationController;
use App\Http\Controllers\Api\V1\Admin\OfficeController;
use App\Http\Controllers\Api\V1\Admin\QrCodeController;
use App\Http\Controllers\Api\V1\Admin\RegistrationController;
use App\Http\Controllers\Api\V1\Admin\ReportController;
use App\Http\Controllers\Api\V1\Admin\ScannerController;
use App\Http\Controllers\Api\V1\Admin\ScannerSessionController;
use App\Http\Controllers\Api\V1\Admin\ScanPhotoController;
use App\Http\Controllers\Api\V1\Admin\ScheduleController;
use Illuminate\Support\Facades\Route;

Route::prefix('admin')
    ->middleware(['auth:sanctum', 'approved', 'password.changed', 'role:admin', 'ability:admin:full'])
    ->group(function (): void {
        Route::get('/dashboard', [DashboardController::class, 'show']);

        // Admin in-app notifications (static read-all path before parameterized {notification}).
        Route::get('/notifications', [NotificationController::class, 'index']);
        Route::post('/notifications/read-all', [NotificationController::class, 'markAllAsRead']);
        Route::post('/notifications/{notification}/read', [NotificationController::class, 'markAsRead']);

        Route::get('/registrations', [RegistrationController::class, 'index']);
        Route::post('/registrations/{user}/approve', [RegistrationController::class, 'approve']);
        Route::post('/registrations/{user}/reject', [RegistrationController::class, 'reject']);

        Route::get('/interns', [InternController::class, 'index']);
        Route::get('/interns/{intern}', [InternController::class, 'show']);
        Route::patch('/interns/{intern}', [InternController::class, 'update']);
        Route::patch('/interns/{intern}/office', [InternController::class, 'updateOffice']);
        Route::patch('/interns/{intern}/status', [InternController::class, 'updateStatus']);
        Route::post('/interns/{intern}/reset-password', [InternController::class, 'resetPassword']);
        Route::post('/interns/{intern}/photo', [InternController::class, 'updatePhoto']);
        Route::get('/interns/{intern}/id-card', [QrCodeController::class, 'idCard']);
        Route::post('/interns/{intern}/qr/replace', [QrCodeController::class, 'replace']);
        Route::post('/interns/{intern}/qr/revoke', [QrCodeController::class, 'revoke']);

        Route::get('/scanner/session', [ScannerSessionController::class, 'show']);
        Route::get('/scanner/bootstrap', [ScannerController::class, 'bootstrap']);
        Route::post('/scanner/scan', [ScannerController::class, 'scan'])->middleware('throttle:scanner-scan');
        Route::post('/scanner/scans/{scan}/photo', [ScannerController::class, 'uploadPhoto'])->middleware('throttle:scanner-scan');
        Route::get('/scanner/recent', [ScannerController::class, 'recent']);
        Route::get('/scanner/failed-scans', [ScannerController::class, 'failedScans']);

        Route::get('/attendance', [AttendanceController::class, 'index']);
        Route::get('/attendance/missing', [AttendanceController::class, 'missing']);
        Route::get('/attendance/photos', [ScanPhotoController::class, 'index']);
        Route::get('/attendance/photos/{scan}/image', [ScanPhotoController::class, 'image']);
        Route::post('/attendance/photos/{scan}/flag', [ScanPhotoController::class, 'flag']);
        Route::post('/attendance/manual', [AttendanceController::class, 'storeManual']);
        Route::get('/attendance/import-logbook/template', [AttendanceController::class, 'downloadLogbookTemplate']);
        Route::post('/attendance/import-logbook', [AttendanceController::class, 'importLogbook']);
        Route::get('/attendance/correction-requests', [CorrectionRequestController::class, 'index']);
        Route::post('/attendance/correction-requests/bulk-approve', [CorrectionRequestController::class, 'bulkApprove']);
        Route::post('/attendance/correction-requests/{correctionRequest}/approve', [CorrectionRequestController::class, 'approve']);
        Route::post('/attendance/correction-requests/{correctionRequest}/reject', [CorrectionRequestController::class, 'reject']);
        Route::post('/attendance/{scan}/correct', [AttendanceController::class, 'correct']);

        Route::get('/schedules', [ScheduleController::class, 'index']);
        Route::post('/schedules', [ScheduleController::class, 'store']);
        Route::patch('/schedules/{schedule}', [ScheduleController::class, 'update']);

        Route::get('/arrangements', [ArrangementController::class, 'index']);
        Route::post('/arrangements', [ArrangementController::class, 'store']);

        // Holiday management and Nager.Date candidate review (static paths before {holiday}).
        Route::get('/holidays', [HolidayController::class, 'index']);
        Route::post('/holidays', [HolidayController::class, 'store']);
        Route::get('/holidays/candidates', [HolidayController::class, 'candidates']);
        Route::post('/holidays/detect', [HolidayController::class, 'detect']);
        Route::post('/holidays/candidates/{candidate}/confirm', [HolidayController::class, 'confirmCandidate']);
        Route::post('/holidays/candidates/{candidate}/dismiss', [HolidayController::class, 'dismissCandidate']);
        Route::patch('/holidays/{holiday}', [HolidayController::class, 'update']);
        Route::delete('/holidays/{holiday}', [HolidayController::class, 'destroy']);

        // ID card template customization, logo upload, and preview data.
        Route::get('/id-template', [IdTemplateController::class, 'show']);
        Route::put('/id-template', [IdTemplateController::class, 'update']);
        Route::post('/id-template/logo', [IdTemplateController::class, 'uploadLogo']);
        Route::delete('/id-template/logo', [IdTemplateController::class, 'removeLogo']);
        Route::post('/id-template/reset', [IdTemplateController::class, 'reset']);
        Route::get('/id-template/preview', [IdTemplateController::class, 'preview']);

        // Official DTR exports (PDF and Excel) for single or multiple interns.
        Route::get('/reports/dtr', [ReportController::class, 'dtr']);

        // Admin-managed DSWD offices/divisions (no hard delete; deactivate instead).
        Route::get('/offices', [OfficeController::class, 'index']);
        Route::post('/offices', [OfficeController::class, 'store']);
        Route::patch('/offices/{office}', [OfficeController::class, 'update']);

        // Append-only audit log: read-only endpoint only (no update or delete routes).
        Route::get('/audit-logs', [AuditLogController::class, 'index']);

        // Leave / excused absence requests.
        Route::get('/leave-requests', [LeaveRequestController::class, 'index']);
        Route::post('/leave-requests/{leaveRequest}/approve', [LeaveRequestController::class, 'approve']);
        Route::post('/leave-requests/{leaveRequest}/reject', [LeaveRequestController::class, 'reject']);
        Route::get('/leave-requests/{leaveRequest}/document', [LeaveRequestController::class, 'document']);

        // Local database backups: list, manual trigger, and private ZIP download.
        Route::get('/backups', [BackupController::class, 'index']);
        Route::post('/backups', [BackupController::class, 'store']);
        Route::get('/backups/{filename}/download', [BackupController::class, 'download'])
            ->where('filename', '[A-Za-z0-9._-]+');
    });
