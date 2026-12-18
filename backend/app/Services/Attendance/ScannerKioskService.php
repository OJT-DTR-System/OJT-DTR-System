<?php

declare(strict_types=1);

namespace App\Services\Attendance;

use App\Enums\ScanMethod;
use App\Models\AttendanceScan;
use Carbon\CarbonImmutable;

class ScannerKioskService
{
    /**
     * Return the fixed, always-active kiosk scanner status (no expiry) with latest QR scan timestamp.
     *
     * @return array{
     *     status: 'active',
     *     created_at: null,
     *     expires_at: null,
     *     last_used_at: ?CarbonImmutable,
     *     created_by_name: null
     * }
     */
    public function getSessionStatus(): array
    {
        $lastScan = AttendanceScan::query()
            ->where('method', ScanMethod::Qr)
            ->where('is_voided', false)
            ->latest('recorded_at')
            ->latest('id')
            ->first(['recorded_at']);

        return [
            'status' => 'active',
            'created_at' => null,
            'expires_at' => null,
            'last_used_at' => $lastScan?->recorded_at
                ? CarbonImmutable::instance($lastScan->recorded_at)
                : null,
            'created_by_name' => null,
        ];
    }
}
