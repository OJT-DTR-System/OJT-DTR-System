<?php

declare(strict_types=1);

namespace App\Services\Hours;

use App\Enums\OjtStatus;
use App\Models\AttendanceDay;
use App\Models\InternProfile;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;

class OjtProgressService
{
    /**
     * Recalculate an intern's cumulative credited OJT hours and sync ojt_status / completed_at.
     */
    public function recalculate(InternProfile $intern, ?CarbonImmutable $now = null): OjtProgress
    {
        // Sum rendered_minutes excluding dates covered by a confirmed non-crediting holiday.
        $completedMinutes = (int) AttendanceDay::query()
            ->where('intern_profile_id', $intern->id)
            ->whereNotExists(function (QueryBuilder $query): void {
                $query->select(DB::raw(1))
                    ->from('holidays')
                    ->whereColumn(DB::raw('DATE(holidays.holiday_date)'), DB::raw('DATE(attendance_days.work_date)'))
                    ->where('holidays.is_active', true)
                    ->where('holidays.counts_toward_hours', false);
            })
            ->sum('rendered_minutes');

        $requiredMinutes = max(0, (int) $intern->required_minutes);
        $remainingMinutes = max(0, $requiredMinutes - $completedMinutes);
        $progressPercent = $requiredMinutes > 0
            ? min(100.0, round(($completedMinutes / $requiredMinutes) * 100, 2))
            : 0.0;

        $isCompleted = $requiredMinutes > 0 && $completedMinutes >= $requiredMinutes;

        if ($isCompleted) {
            $targetStatus = OjtStatus::Completed;
            $targetCompletedAt = $intern->completed_at !== null
                ? CarbonImmutable::instance($intern->completed_at)->utc()
                : ($now ?? CarbonImmutable::now('Asia/Manila'))->utc();
        } else {
            $targetStatus = OjtStatus::Ongoing;
            $targetCompletedAt = null;
        }

        // Persist only when status or completion presence changed to avoid unnecessary writes.
        $statusChanged = $intern->ojt_status !== $targetStatus;
        $completedAtChanged = ($intern->completed_at === null) !== ($targetCompletedAt === null);

        if ($statusChanged || $completedAtChanged) {
            $intern->update([
                'ojt_status' => $targetStatus,
                'completed_at' => $targetCompletedAt,
            ]);
        }

        return new OjtProgress(
            requiredMinutes: $requiredMinutes,
            completedMinutes: $completedMinutes,
            remainingMinutes: $remainingMinutes,
            requiredHours: round($requiredMinutes / 60, 2),
            completedHours: round($completedMinutes / 60, 2),
            remainingHours: round($remainingMinutes / 60, 2),
            progressPercent: $progressPercent,
            ojtStatus: $targetStatus,
            completedAt: $targetCompletedAt?->setTimezone('Asia/Manila'),
        );
    }

    /**
     * Batch-sum valid credited rendered minutes per intern profile ID, excluding non-crediting holidays.
     *
     * @param  list<int>  $profileIds
     * @return array<int, int>
     */
    public function completedMinutesByProfileIds(array $profileIds): array
    {
        if ($profileIds === []) {
            return [];
        }

        // Group valid rendered_minutes in one query to avoid N+1 lookups on paginated intern lists.
        return AttendanceDay::query()
            ->whereIn('intern_profile_id', $profileIds)
            ->whereNotExists(function (QueryBuilder $query): void {
                $query->select(DB::raw(1))
                    ->from('holidays')
                    ->whereColumn(DB::raw('DATE(holidays.holiday_date)'), DB::raw('DATE(attendance_days.work_date)'))
                    ->where('holidays.is_active', true)
                    ->where('holidays.counts_toward_hours', false);
            })
            ->selectRaw('intern_profile_id, SUM(rendered_minutes) as completed_minutes')
            ->groupBy('intern_profile_id')
            ->pluck('completed_minutes', 'intern_profile_id')
            ->map(static fn (mixed $minutes): int => (int) $minutes)
            ->all();
    }
}
