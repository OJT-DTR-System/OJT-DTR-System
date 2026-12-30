<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\CorrectAttendanceScanRequest;
use App\Http\Requests\Admin\ImportLogbookRequest;
use App\Http\Requests\Admin\ListAdminAttendanceRequest;
use App\Http\Requests\Admin\ListMissingAttendanceRequest;
use App\Http\Requests\Admin\StoreManualAttendanceRequest;
use App\Http\Resources\AdminAttendanceDayResource;
use App\Models\AttendanceScan;
use App\Models\User;
use App\Services\Attendance\AdminAttendanceService;
use App\Services\Attendance\LogbookTemplateExporter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class AttendanceController extends Controller
{
    public function __construct(
        private readonly AdminAttendanceService $adminAttendanceService,
        private readonly LogbookTemplateExporter $logbookTemplateExporter,
    ) {}

    /**
     * List daily attendance records with optional search, date, status, and intern filters.
     */
    public function index(ListAdminAttendanceRequest $request): AnonymousResourceCollection
    {
        $days = $this->adminAttendanceService->list($request->validated());

        return AdminAttendanceDayResource::collection($days);
    }

    /**
     * List interns with incomplete or absent attendance for a given date.
     */
    public function missing(ListMissingAttendanceRequest $request): JsonResponse
    {
        $payload = $this->adminAttendanceService->missing($request->validated());

        return response()->json(['data' => $payload]);
    }

    /**
     * Record a manual attendance scan on behalf of an approved intern.
     */
    public function storeManual(StoreManualAttendanceRequest $request): JsonResponse
    {
        /** @var User $admin */
        $admin = $request->user();

        $day = $this->adminAttendanceService->recordManual(
            admin: $admin,
            data: $request->validated(),
            ipAddress: $request->ip(),
        );

        return (new AdminAttendanceDayResource($day))
            ->response()
            ->setStatusCode(201);
    }

    /**
     * Append an immutable correction or void record referencing an existing scan.
     */
    public function correct(CorrectAttendanceScanRequest $request, AttendanceScan $scan): JsonResponse
    {
        /** @var User $admin */
        $admin = $request->user();

        $day = $this->adminAttendanceService->correct(
            scan: $scan,
            admin: $admin,
            data: $request->validated(),
            ipAddress: $request->ip(),
        );

        return (new AdminAttendanceDayResource($day))
            ->response()
            ->setStatusCode(200);
    }

    /**
     * Download the Excel (.xlsx) template for physical logbook attendance imports.
     */
    public function downloadLogbookTemplate(): BinaryFileResponse
    {
        return $this->logbookTemplateExporter->download();
    }

    /**
     * Validate (dry_run) or bulk-import physical logbook attendance rows from an Excel or CSV file.
     */
    public function importLogbook(ImportLogbookRequest $request): JsonResponse
    {
        /** @var User $admin */
        $admin = $request->user();
        $defaultReason = trim((string) ($request->validated('default_reason') ?? ''));

        $result = $this->adminAttendanceService->importLogbook(
            admin: $admin,
            file: $request->file('file'),
            dryRun: (bool) $request->boolean('dry_run', false),
            defaultReason: $defaultReason !== '' ? $defaultReason : 'Physical logbook import',
            ipAddress: $request->ip(),
        );

        return response()->json(['data' => $result], 200);
    }
}
