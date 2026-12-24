<?php

declare(strict_types=1);

namespace App\Services\Attendance;

use App\Enums\AttendanceArrangement;
use App\Enums\AttendanceSession;
use App\Models\AttendanceScan;
use App\Models\WorkSchedule;
use Carbon\CarbonImmutable;

class SessionResolver
{
    /**
     * Resolve the next eligible attendance session strictly in sequence
     * (Morning In -> Morning Out -> Afternoon In -> Afternoon Out) for an Asia/Manila timestamp,
     * schedule version, intern arrangement, and existing effective scans.
     *
     * @param  array<string, AttendanceScan>  $effectiveScans
     */
    public function resolve(
        CarbonImmutable $manilaTime,
        WorkSchedule $schedule,
        AttendanceArrangement $arrangement = AttendanceArrangement::FullDay,
        array $effectiveScans = [],
    ): ?AttendanceSession {
        $localTime = $manilaTime->setTimezone('Asia/Manila');

        // Reject scans on non-working days configured in the schedule.
        if (! in_array($localTime->isoWeekday(), $schedule->workingDaysList(), true)) {
            return null;
        }

        $date = $localTime->toDateString();
        $lunchStart = $this->parseWindowTime($date, $schedule->morning_out_opens);
        $afternoonInOpens = $this->parseWindowTime($date, $schedule->afternoon_in_opens);
        $afternoonOutOpens = $this->parseWindowTime($date, $schedule->afternoon_out_opens);
        $dayCloses = $this->parseWindowTime($date, $schedule->day_closes);

        // Reject scans strictly after day_closes.
        if ($localTime->greaterThan($dayCloses)) {
            return null;
        }

        // Morning-absent exception for Full Day (TC-56): if no morning scan exists at or after lunch start
        // (morning_out_opens), morning stays blank and scans fill Afternoon In, then Afternoon Out.
        $hasMorningIn = isset($effectiveScans[AttendanceSession::MorningIn->value]);
        $hasMorningOut = isset($effectiveScans[AttendanceSession::MorningOut->value]);

        if ($arrangement === AttendanceArrangement::FullDay && ! $hasMorningIn && ! $hasMorningOut) {
            if ($localTime->lessThan($lunchStart)) {
                return AttendanceSession::MorningIn;
            }

            if (! isset($effectiveScans[AttendanceSession::AfternoonIn->value])) {
                return AttendanceSession::AfternoonIn;
            }

            if (! isset($effectiveScans[AttendanceSession::AfternoonOut->value])) {
                return AttendanceSession::AfternoonOut;
            }

            return null;
        }

        // Pick the first missing session in required sequence for the intern's arrangement.
        $nextSession = null;
        foreach (AttendanceSession::requiredForArrangement($arrangement) as $required) {
            if (! isset($effectiveScans[$required->value])) {
                $nextSession = $required;
                break;
            }
        }

        if ($nextSession === null) {
            return null;
        }

        // Allow Afternoon In starting from lunch/afternoon_in_opens (e.g. 12:00) so interns who
        // time out at lunch can scan in for the afternoon after the duplicate-scan gap.
        $afternoonEarliestOpen = $lunchStart->lessThan($afternoonInOpens) ? $lunchStart : $afternoonInOpens;

        return match ($nextSession) {
            AttendanceSession::MorningIn => $localTime->lessThan($lunchStart) ? AttendanceSession::MorningIn : null,
            AttendanceSession::MorningOut => AttendanceSession::MorningOut,
            AttendanceSession::AfternoonIn => $localTime->greaterThanOrEqualTo($afternoonEarliestOpen) && $localTime->lessThan($afternoonOutOpens)
                ? AttendanceSession::AfternoonIn
                : null,
            AttendanceSession::AfternoonOut => AttendanceSession::AfternoonOut,
        };
    }

    /**
     * Combine an Asia/Manila date string and schedule time string into an immutable timestamp.
     */
    private function parseWindowTime(string $manilaDate, string $time): CarbonImmutable
    {
        return CarbonImmutable::parse("{$manilaDate} {$time}", 'Asia/Manila');
    }
}
