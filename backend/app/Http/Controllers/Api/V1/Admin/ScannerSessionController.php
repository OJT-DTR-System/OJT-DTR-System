<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\CreateScannerSessionRequest;
use App\Http\Requests\Admin\RevokeScannerSessionRequest;
use App\Http\Resources\ScannerSessionResource;
use App\Services\Attendance\ScannerKioskService;
use Illuminate\Http\JsonResponse;

class ScannerSessionController extends Controller
{
    public function __construct(
        private readonly ScannerKioskService $kioskService,
    ) {}

    /**
     * Inspect the current pending or active dedicated scanner kiosk session.
     */
    public function show(): ScannerSessionResource
    {
        return new ScannerSessionResource($this->kioskService->getSessionStatus());
    }

    /**
     * Generate a new time-bounded one-time scanner activation link.
     */
    public function store(CreateScannerSessionRequest $request): JsonResponse
    {
        $rawDuration = $request->validated('duration_days');

        $payload = $this->kioskService->generateLink(
            admin: $request->user(),
            durationDays: $rawDuration !== null ? (int) $rawDuration : null,
            ipAddress: $request->ip(),
        );

        return (new ScannerSessionResource($payload))
            ->response()
            ->setStatusCode(201);
    }

    /**
     * End scanning immediately by revoking any pending or active kiosk token.
     */
    public function destroy(RevokeScannerSessionRequest $request): ScannerSessionResource
    {
        $payload = $this->kioskService->revokeSession(
            admin: $request->user(),
            reason: $request->validated('reason'),
            ipAddress: $request->ip(),
        );

        return new ScannerSessionResource($payload);
    }
}
