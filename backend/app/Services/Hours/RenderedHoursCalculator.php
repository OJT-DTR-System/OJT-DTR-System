<?php

declare(strict_types=1);

namespace App\Services\Hours;

use App\Enums\AttendanceArrangement;
use App\Enums\AttendanceSession;
use App\Models\AttendanceDay;
use App\Models\AttendanceScan;
use App\Models\WorkSchedule;
use App\Services\Attendance\CreditedTimeResolver;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;

class RenderedHoursCalculator
{
    public function __construct(
        private readonly CreditedTimeResolver $creditedTimeResolver = new CreditedTimeResolver,
    ) {}

    /**
     * Calculate valid rendered minutes for a day's scans under a schedule and arrangement.
     *
     * Uses credited timestamps (early AM In -> morning_in_opens, late AM Out -> morning_out_opens,
     * early PM In -> afternoon_start) so lunch breaks are never counted, morning and afternoon
     * blocks stay independent, and the daily total is capped at max_minutes_per_day (D3).
     *
     * @param  iterable<int|string, AttendanceScan>  $scans
     */
    public function calculate(
        iterable $scans,
        WorkSchedule $schedule,
        AttendanceArrangement $arrangement = AttendanceArrangement::FullDay,
    ): int {
        $effective = AttendanceDay::resolveEffectiveScans($scans);

        $morningMinutes = 0;
        if (
            $arrangement !== AttendanceArrangement::AfternoonOnly
            && isset($effective[AttendanceSession::MorningIn->value], $effective[AttendanceSession::MorningOut->value])
        ) {
            $morningMinutes = $this->wholeMinutesBetween(
                $this->creditedTimeResolver->credit($effective[AttendanceSession::MorningIn->value], $schedule),
                $this->creditedTimeResolver->credit($effective[AttendanceSession::MorningOut->value], $schedule),
            );
        }

        $afternoonMinutes = 0;
        if (
            $arrangement !== AttendanceArrangement::MorningOnly
            && isset($effective[AttendanceSession::AfternoonIn->value], $effective[AttendanceSession::AfternoonOut->value])
        ) {
            $afternoonMinutes = $this->wholeMinutesBetween(
                $this->creditedTimeResolver->credit($effective[AttendanceSession::AfternoonIn->value], $schedule),
                $this->creditedTimeResolver->credit($effective[AttendanceSession::AfternoonOut->value], $schedule),
            );
        }

        // Never bridge across lunch; sum only paired blocks and enforce the daily cap.
        $total = $morningMinutes + $afternoonMinutes;

        if ($schedule->max_minutes_per_day !== null) {
            $total = min($total, $schedule->max_minutes_per_day);
        }

        return $total;
    }

    /**
     * Calculate whole minutes between two timestamps at DTR minute resolution (seconds floored to :00);
     * clamps negative spans to zero.
     */
    private function wholeMinutesBetween(CarbonInterface $in, CarbonInterface $out): int
    {
        $inMinute = CarbonImmutable::instance($in)->startOfMinute();
        $outMinute = CarbonImmutable::instance($out)->startOfMinute();
        $diffSeconds = $outMinute->getTimestamp() - $inMinute->getTimestamp();

        return $diffSeconds > 0 ? intdiv($diffSeconds, 60) : 0;
    }
}
