<?php

declare(strict_types=1);

namespace App\Services\Attendance;

use App\Enums\AttendanceArrangement;
use App\Enums\AttendanceSession;
use App\Enums\AttendanceStatus;
use App\Models\AttendanceDay;
use App\Models\AttendanceScan;
use App\Models\InternProfile;
use App\Services\Hours\OjtProgress;
use App\Services\Hours\OjtProgressService;
use App\Services\Hours\RenderedHoursCalculator;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

class DaySummaryService
{
    public function __construct(
        private readonly RenderedHoursCalculator $renderedHoursCalculator,
        private readonly OjtProgressService $ojtProgressService,
    ) {}

    /**
     * Recompute rendered_minutes and daily status for an AttendanceDay from its effective scans.
     *
     * Holiday exclusions are never applied to rendered_minutes; they are applied when summing OJT progress.
     */
    public function recalculate(AttendanceDay $day): AttendanceDay
    {
        if (! $day->relationLoaded('scans')) {
            $day->load(['scans' => fn ($query) => $query->orderBy('id')]);
        }

        if (! $day->relationLoaded('workSchedule')) {
            $day->load('workSchedule');
        }

        $effectiveScans = $day->effectiveScans();

        // Preserve approved excused leave when no attendance scans exist for the day.
        if ($day->status === AttendanceStatus::Excused && $effectiveScans === []) {
            $day->update([
                'rendered_minutes' => 0,
                'undertime_minutes' => 0,
                'status' => AttendanceStatus::Excused,
            ]);

            return $day;
        }

        $renderedMinutes = $this->renderedHoursCalculator->calculate(
            $effectiveScans,
            $day->workSchedule,
            $day->arrangement,
        );

        [$status, $undertimeMinutes] = $this->deriveStatusAndUndertime(
            $day->arrangement,
            $effectiveScans,
            $renderedMinutes,
            $day->workSchedule?->required_minutes_per_day,
        );

        $day->update([
            'rendered_minutes' => $renderedMinutes,
            'undertime_minutes' => $undertimeMinutes,
            'status' => $status,
        ]);

        return $day;
    }

    /**
     * Transactionally recalculate a day's summary and the owning intern's cumulative OJT progress.
     */
    public function recalculateWithProgress(
        AttendanceDay $day,
        ?InternProfile $intern = null,
        ?CarbonImmutable $now = null,
    ): OjtProgress {
        return DB::transaction(function () use ($day, $intern, $now): OjtProgress {
            $internId = $intern?->id ?? $day->intern_profile_id;
            $lockedIntern = InternProfile::query()->whereKey($internId)->lockForUpdate()->firstOrFail();

            $this->recalculate($day);

            return $this->ojtProgressService->recalculate($lockedIntern, $now);
        });
    }

    /**
     * Derive the daily attendance status and undertime minutes from arrangement, effective scans, and schedule target.
     *
     * Rules:
     * - No scans -> Absent (0 undertime).
     * - Only one complete block (AM pair with no PM scans, or PM pair with no AM scans) -> Half Day (0 undertime).
     * - Any unclosed/missing scan in a started block -> Incomplete (0 undertime).
     * - Complete Full Day (all 4 scans): strict undertime when rendered_minutes < required_minutes_per_day;
     *   Undertime takes priority as the main status over Late, while scan-level is_late remains preserved.
     *
     * @param  array<string, AttendanceScan>  $effectiveScans
     * @return array{0: AttendanceStatus, 1: int}
     */
    private function deriveStatusAndUndertime(
        AttendanceArrangement $arrangement,
        array $effectiveScans,
        int $renderedMinutes,
        ?int $requiredMinutesPerDay,
    ): array {
        if ($effectiveScans === []) {
            return [AttendanceStatus::Absent, 0];
        }

        $hasAmIn = isset($effectiveScans[AttendanceSession::MorningIn->value]);
        $hasAmOut = isset($effectiveScans[AttendanceSession::MorningOut->value]);
        $hasPmIn = isset($effectiveScans[AttendanceSession::AfternoonIn->value]);
        $hasPmOut = isset($effectiveScans[AttendanceSession::AfternoonOut->value]);

        $hasAnyAm = $hasAmIn || $hasAmOut;
        $hasAnyPm = $hasPmIn || $hasPmOut;
        $hasFullAm = $hasAmIn && $hasAmOut;
        $hasFullPm = $hasPmIn && $hasPmOut;

        // Half-day arrangements (Morning Only / Afternoon Only) resolve to Half Day once their required pair is complete.
        if ($arrangement === AttendanceArrangement::MorningOnly) {
            return $hasFullAm
                ? [AttendanceStatus::HalfDay, 0]
                : [AttendanceStatus::Incomplete, 0];
        }

        if ($arrangement === AttendanceArrangement::AfternoonOnly) {
            return $hasFullPm
                ? [AttendanceStatus::HalfDay, 0]
                : [AttendanceStatus::Incomplete, 0];
        }

        // Full-day arrangement with only one completed block and zero scans in the other half counts as Half Day.
        if (($hasFullAm && ! $hasAnyPm) || ($hasFullPm && ! $hasAnyAm)) {
            return [AttendanceStatus::HalfDay, 0];
        }

        // Any started block missing its pair is Incomplete.
        if (! ($hasFullAm && $hasFullPm)) {
            return [AttendanceStatus::Incomplete, 0];
        }

        // All four scans are present: evaluate strict undertime against the day's required minutes.
        $requiredMinutes = max(0, (int) ($requiredMinutesPerDay ?? 0));
        $undertimeMinutes = max(0, $requiredMinutes - $renderedMinutes);

        if ($undertimeMinutes > 0) {
            return [AttendanceStatus::Undertime, $undertimeMinutes];
        }

        if (
            $effectiveScans[AttendanceSession::MorningIn->value]->is_late
            || $effectiveScans[AttendanceSession::AfternoonIn->value]->is_late
        ) {
            return [AttendanceStatus::Late, 0];
        }

        return [AttendanceStatus::Present, 0];
    }
}
