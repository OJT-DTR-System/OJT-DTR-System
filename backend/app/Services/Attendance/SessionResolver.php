<?php

declare(strict_types=1);

namespace App\Services\Attendance;

use App\Enums\AttendanceArrangement;
use App\Enums\AttendanceSession;
use App\Models\WorkSchedule;
use Carbon\CarbonImmutable;

class SessionResolver
{
    /**
     * Resolve the eligible attendance session for an Asia/Manila timestamp,
     * schedule version, and intern arrangement. Returns null outside valid windows.
     */
    public function resolve(
        CarbonImmutable $manilaTime,
        WorkSchedule $schedule,
        AttendanceArrangement $arrangement = AttendanceArrangement::FullDay,
    ): ?AttendanceSession {
        $localTime = $manilaTime->setTimezone('Asia/Manila');

        // Reject scans on non-working days configured in the schedule.
        if (! in_array($localTime->isoWeekday(), $schedule->workingDaysList(), true)) {
            return null;
        }

        $date = $localTime->toDateString();
        $amInOpens = $this->parseWindowTime($date, $schedule->morning_in_opens);
        $amOutOpens = $this->parseWindowTime($date, $schedule->morning_out_opens);
        $amOutCloses = $this->parseWindowTime($date, $schedule->morning_out_closes);
        $pmInOpens = $this->parseWindowTime($date, $schedule->afternoon_in_opens);
        $pmOutOpens = $this->parseWindowTime($date, $schedule->afternoon_out_opens);
        $dayCloses = $this->parseWindowTime($date, $schedule->day_closes);

        // Each window opens at *_opens (inclusive) and closes at its end boundary (exclusive); day_closes is inclusive.
        // Any gap between morning_out_closes and afternoon_in_opens is a closed lunch break.
        $session = match (true) {
            $localTime->greaterThanOrEqualTo($amInOpens) && $localTime->lessThan($amOutOpens) => AttendanceSession::MorningIn,
            $localTime->greaterThanOrEqualTo($amOutOpens) && $localTime->lessThan($amOutCloses) => AttendanceSession::MorningOut,
            $localTime->greaterThanOrEqualTo($pmInOpens) && $localTime->lessThan($pmOutOpens) => AttendanceSession::AfternoonIn,
            $localTime->greaterThanOrEqualTo($pmOutOpens) && $localTime->lessThanOrEqualTo($dayCloses) => AttendanceSession::AfternoonOut,
            default => null,
        };

        if ($session === null) {
            return null;
        }

        // Enforce per-date arrangement (Full Day, Morning Only, Afternoon Only).
        if (! in_array($session, AttendanceSession::requiredForArrangement($arrangement), true)) {
            return null;
        }

        return $session;
    }

    /**
     * Combine an Asia/Manila date string and schedule time string into an immutable timestamp.
     */
    private function parseWindowTime(string $manilaDate, string $time): CarbonImmutable
    {
        return CarbonImmutable::parse("{$manilaDate} {$time}", 'Asia/Manila');
    }
}
