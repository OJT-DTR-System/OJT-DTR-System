<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ScanQrRequest;
use App\Http\Resources\ScanResultResource;
use App\Http\Resources\WorkScheduleResource;
use App\Services\Attendance\ScanService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class ScannerController extends Controller
{
    public function __construct(
        private readonly ScanService $scanService,
    ) {}

    /**
     * Return today's active work schedule and recent QR scans in one bootstrap payload.
     */
    public function bootstrap(): JsonResponse
    {
        $payload = $this->scanService->bootstrap();

        return response()->json([
            'data' => [
                'active_schedule' => $payload['active_schedule'] !== null
                    ? new WorkScheduleResource($payload['active_schedule'])
                    : null,
                'recent_scans' => ScanResultResource::collection($payload['recent_scans']),
            ],
        ]);
    }

    /**
     * Process an intern QR scan at the admin kiosk.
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
