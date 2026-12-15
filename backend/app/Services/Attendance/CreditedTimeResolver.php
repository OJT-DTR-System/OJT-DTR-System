<?php

declare(strict_types=1);

namespace App\Services\Attendance;

use App\Enums\AttendanceSession;
use App\Enums\ScanMethod;
use App\Models\AttendanceScan;
use App\Models\WorkSchedule;
use Carbon\CarbonImmutable;

class CreditedTimeResolver
{
    /**
     * Derive the official credited Asia/Manila timestamp for a scan without altering raw recorded_at.
     *
     * Early AM In credits from morning_in_opens, late AM Out caps at morning_out_opens,
     * early PM In credits from afternoon_start, and PM Out credits at actual time.
     */
    public function credit(AttendanceScan $scan, WorkSchedule $schedule): CarbonImmutable
    {
        return $this->creditTimestamp(
            CarbonImmutable::instance($scan->recorded_at),
            $scan->scan_type,
            $schedule,
        );
    }

    /**
     * Derive the official credited Asia/Manila timestamp for a raw timestamp, session, and schedule.
     */
    public function creditTimestamp(
        CarbonImmutable $recordedAt,
        AttendanceSession $session,
        WorkSchedule $schedule,
    ): CarbonImmutable {
        $localTime = $recordedAt->setTimezone('Asia/Manila');
        $date = $localTime->toDateString();

        return match ($session) {
            AttendanceSession::MorningIn => $this->maxTime(
                $localTime,
                $this->parseScheduleTime($date, $schedule->morning_in_opens),
            ),
            AttendanceSession::MorningOut => $this->minTime(
                $localTime,
                $this->parseScheduleTime($date, $schedule->morning_out_opens),
            ),
            AttendanceSession::AfternoonIn => $this->maxTime(
                $localTime,
                $this->parseScheduleTime($date, $schedule->afternoon_start ?? $schedule->afternoon_in_opens),
            ),
            AttendanceSession::AfternoonOut => $localTime,
        };
    }

    /**
     * Check whether a scan is a late Morning Out QR scan (scanned after morning_out_closes).
     *
     * Informational indicator only: hours still count up to morning_out_opens and manual corrections clear it.
     */
    public function isLateOutScan(AttendanceScan $scan, WorkSchedule $schedule): bool
    {
        return $this->isLateOutTimestamp(
            CarbonImmutable::instance($scan->recorded_at),
            $scan->scan_type,
            $schedule,
            $scan->method,
        );
    }

    /**
     * Check whether a raw timestamp represents a late Morning Out QR scan under the given schedule.
     */
    public function isLateOutTimestamp(
        CarbonImmutable $recordedAt,
        AttendanceSession $session,
        WorkSchedule $schedule,
        ScanMethod $method = ScanMethod::Qr,
    ): bool {
        if ($session !== AttendanceSession::MorningOut || $method !== ScanMethod::Qr) {
            return false;
        }

        $localTime = $recordedAt->setTimezone('Asia/Manila');
        $morningOutCloses = $this->parseScheduleTime(
            $localTime->toDateString(),
            $schedule->morning_out_closes ?? $schedule->morning_out_opens,
        );

        return $localTime->greaterThan($morningOutCloses);
    }

    private function parseScheduleTime(string $manilaDate, string $time): CarbonImmutable
    {
        return CarbonImmutable::parse("{$manilaDate} {$time}", 'Asia/Manila');
    }

    private function maxTime(CarbonImmutable $a, CarbonImmutable $b): CarbonImmutable
    {
        return $a->greaterThanOrEqualTo($b) ? $a : $b;
    }

    private function minTime(CarbonImmutable $a, CarbonImmutable $b): CarbonImmutable
    {
        return $a->lessThanOrEqualTo($b) ? $a : $b;
    }
}
