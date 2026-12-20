<?php

declare(strict_types=1);

namespace App\Services\Attendance;

use App\Enums\ScanMethod;
use App\Models\AttendanceScan;
use Carbon\CarbonImmutable;

class ScannerKioskService
{
    /**
     * Resolve the secret scanner kiosk code (from SCANNER_KIOSK_CODE or deterministic APP_KEY HMAC).
     */
    public function getKioskCode(): string
    {
        $configured = trim((string) config('scanner.kiosk_code', ''));
        if ($configured !== '') {
            return $configured;
        }

        return substr(
            hash_hmac('sha256', 'dswd-ojt-scanner-kiosk-v1', (string) config('app.key')),
            0,
            24,
        );
    }

    /**
     * Constant-time check for a provided scanner access code.
     */
    public function isValidKioskCode(?string $code): bool
    {
        $trimmed = trim((string) $code);
        if ($trimmed === '') {
            return false;
        }

        return hash_equals($this->getKioskCode(), $trimmed);
    }

    /**
     * Return the fixed, always-active kiosk scanner status (no expiry) with latest QR scan timestamp.
     *
     * @return array{
     *     status: 'active',
     *     kiosk_code: string,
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
            'kiosk_code' => $this->getKioskCode(),
            'created_at' => null,
            'expires_at' => null,
            'last_used_at' => $lastScan?->recorded_at
                ? CarbonImmutable::instance($lastScan->recorded_at)
                : null,
            'created_by_name' => null,
        ];
    }
}
