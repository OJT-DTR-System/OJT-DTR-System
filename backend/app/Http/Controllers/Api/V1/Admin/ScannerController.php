<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ScanQrRequest;
use App\Http\Resources\ScanResultResource;
use App\Http\Resources\WorkScheduleResource;
use App\Services\Attendance\ScanService;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class ScannerController extends Controller
{
    public function __construct(
        private readonly ScanService $scanService,
    ) {}

    /**
     * Confirm the fixed scanner kiosk is always active with no expiry and return server time.
     */
    public function status(): JsonResponse
    {
        $serverNow = CarbonImmutable::now('Asia/Manila');

        return response()->json([
            'data' => [
                'active' => true,
                'expires_at' => null,
                'server_time' => $serverNow->toIso8601String(),
                'server_timestamp_ms' => $serverNow->getTimestampMs(),
            ],
        ]);
    }

    /**
     * Return today's active work schedule, recent QR scans, and authoritative server time in one payload.
     */
    public function bootstrap(): JsonResponse
    {
        $payload = $this->scanService->bootstrap();
        $serverNow = $payload['server_time'];

        return response()->json([
            'data' => [
                'active_schedule' => $payload['active_schedule'] !== null
                    ? new WorkScheduleResource($payload['active_schedule'])
                    : null,
                'recent_scans' => ScanResultResource::collection($payload['recent_scans']),
                'session_expires_at' => null,
                'server_time' => $serverNow->toIso8601String(),
                'server_timestamp_ms' => $serverNow->getTimestampMs(),
            ],
        ]);
    }

    /**
     * Process an intern QR scan at the attendance kiosk.
     */
    public function scan(ScanQrRequest $request): ScanResultResource
    {
        $result = $this->scanService->process(
            token: (string) $request->validated('token'),
            admin: $request->user(),
        );

        return new ScanResultResource($result);
    }

    public function recent(): AnonymousResourceCollection
    {
        return ScanResultResource::collection($this->scanService->recentToday());
    }
}
