<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Resources\ScannerSessionResource;
use App\Services\Attendance\ScannerKioskService;

class ScannerSessionController extends Controller
{
    public function __construct(
        private readonly ScannerKioskService $kioskService,
    ) {}

    /**
     * Return the fixed, always-active scanner kiosk status for admin views.
     */
    public function show(): ScannerSessionResource
    {
        return new ScannerSessionResource($this->kioskService->getSessionStatus());
    }
}
