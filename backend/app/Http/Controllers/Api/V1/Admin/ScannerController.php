<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ScanQrRequest;
use App\Http\Resources\ScanResultResource;
use App\Http\Resources\WorkScheduleResource;
use App\Services\Attendance\ScannerKioskService;
use App\Services\Attendance\ScanService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Laravel\Sanctum\PersonalAccessToken;

class ScannerController extends Controller
{
    public function __construct(
        private readonly ScanService $scanService,
        private readonly ScannerKioskService $kioskService,
    ) {}

    /**
     * Exchange a one-time activation token from the URL fragment for a device-bound kiosk token.
     */
    public function claim(Request $request): JsonResponse
    {
        $currentToken = $request->user()->currentAccessToken();

        $payload = $this->kioskService->claimLink(
            admin: $request->user(),
            claimToken: $currentToken instanceof PersonalAccessToken ? $currentToken : null,
            ipAddress: $request->ip(),
        );

        return response()->json(['data' => $payload]);
    }

    /**
     * Lightweight heartbeat confirming the kiosk token remains active and unrevoked.
     */
    public function status(Request $request): JsonResponse
    {
        return response()->json([
            'data' => $this->kioskService->getActiveTokenStatus($request->user()),
        ]);
    }

    /**
     * Return today's active work schedule, recent QR scans, and kiosk session expiry in one payload.
     */
    public function bootstrap(Request $request): JsonResponse
    {
        $payload = $this->scanService->bootstrap();
        $tokenStatus = $this->kioskService->getActiveTokenStatus($request->user());

        return response()->json([
            'data' => [
                'active_schedule' => $payload['active_schedule'] !== null
                    ? new WorkScheduleResource($payload['active_schedule'])
                    : null,
                'recent_scans' => ScanResultResource::collection($payload['recent_scans']),
                'session_expires_at' => $tokenStatus['expires_at'],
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
