<?php

declare(strict_types=1);

namespace App\Services\Attendance;

use App\Enums\AttendanceArrangement as AttendanceArrangementEnum;
use App\Enums\AttendanceSession;
use App\Enums\AttendanceStatus;
use App\Models\AttendanceArrangement;
use App\Models\AttendanceDay;
use App\Models\AttendanceScan;
use App\Models\Holiday;
use App\Models\InternProfile;
use App\Models\User;
use App\Models\WorkSchedule;
use App\Services\Hours\OjtProgressService;
use App\Services\Schedule\ScheduleService;
use Carbon\CarbonImmutable;
use Carbon\CarbonPeriod;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;

class InternDtrService
{
    private const MAX_RANGE_DAYS = 366;

    public function __construct(
        private readonly OjtProgressService $ojtProgressService,
        private readonly ScheduleService $scheduleService,
        private readonly CreditedTimeResolver $creditedTimeResolver = new CreditedTimeResolver,
    ) {}

    /**
     * Resolve the authenticated user's intern profile without triggering lazy loading.
     *
     * @throws ValidationException
     */
    public function resolveInternProfile(User $user): InternProfile
    {
        $profile = $user->relationLoaded('internProfile')
            ? $user->internProfile
            : $user->internProfile()->first();

        if ($profile === null) {
            throw ValidationException::withMessages([
                'intern_profile' => ['No intern profile is associated with this account.'],
            ]);
        }

        return $profile;
    }

    /**
     * Build the read-only intern dashboard payload (OJT progress, today's snapshot, recent records & activity).
     *
     * @return array<string, mixed>
     */
    public function getDashboard(User $user, ?CarbonImmutable $now = null): array
    {
        $intern = $this->resolveInternProfile($user);
        $manilaNow = ($now ?? CarbonImmutable::now('Asia/Manila'))->setTimezone('Asia/Manila');
        $todayDate = $manilaNow->toDateString();

        $progress = $this->ojtProgressService->recalculate($intern, $manilaNow);

        $todayDay = AttendanceDay::query()
            ->with(['scans' => fn ($query) => $query->orderBy('id'), 'workSchedule'])
            ->where('intern_profile_id', $intern->id)
            ->whereDate('work_date', $todayDate)
            ->first();

        $todayArrangement = $todayDay?->arrangement
            ?? AttendanceArrangement::query()
                ->where('intern_profile_id', $intern->id)
                ->whereDate('work_date', $todayDate)
                ->first()?->arrangement
            ?? AttendanceArrangementEnum::FullDay;

        $todaySchedule = $todayDay?->workSchedule ?? $this->scheduleService->resolveForDate($todayDate);

        $todayHolidays = Holiday::query()
            ->whereDate('holiday_date', $todayDate)
            ->where('is_active', true)
            ->orderBy('id')
            ->get();

        $todayDisplayStatus = $this->resolveTodayDisplayStatus(
            $todayDay,
            $todaySchedule,
            $todayHolidays,
            $manilaNow,
            $todayDate,
        );

        $todayEntry = $this->formatDayEntry(
            workDate: $todayDate,
            day: $todayDay,
            arrangement: $todayArrangement,
            holidays: $todayHolidays,
            status: $todayDay?->status->value ?? ($todayHolidays->contains(fn (Holiday $h): bool => ! $h->attendance_required) ? 'holiday' : 'absent'),
            displayStatus: $todayDisplayStatus,
        );

        // Fetch latest 10 recorded days to build both recent_records (5) and recent_activity (10 scans).
        $recentDays = AttendanceDay::query()
            ->with(['scans' => fn ($query) => $query->orderBy('id'), 'workSchedule'])
            ->where('intern_profile_id', $intern->id)
            ->orderByDesc('work_date')
            ->orderByDesc('id')
            ->limit(10)
            ->get();

        $recentHolidaysByDate = $this->loadHolidaysForDays($recentDays);

        $recentRecords = [];
        foreach ($recentDays->take(5) as $day) {
            $dateStr = $day->work_date->toDateString();
            $dayHolidays = $recentHolidaysByDate->get($dateStr, new EloquentCollection);
            $recentRecords[] = $this->formatDayEntry(
                workDate: $dateStr,
                day: $day,
                arrangement: $day->arrangement,
                holidays: $dayHolidays,
                status: $day->status->value,
            );
        }

        // Flatten effective scans across the latest 10 days, newest timestamp first.
        $activityItems = [];
        foreach ($recentDays as $day) {
            $dateStr = $day->work_date->toDateString();
            $daySchedule = $day->relationLoaded('workSchedule') ? $day->workSchedule : null;
            foreach ($day->effectiveScans() as $scan) {
                $recordedAtManila = CarbonImmutable::instance($scan->recorded_at)->setTimezone('Asia/Manila');
                $creditedAtManila = $daySchedule !== null
                    ? $this->creditedTimeResolver->credit($scan, $daySchedule)
                    : $recordedAtManila;
                $isLateOutScan = $daySchedule !== null
                    && $this->creditedTimeResolver->isLateOutScan($scan, $daySchedule);

                $activityItems[] = [
                    'timestamp' => $recordedAtManila->getTimestamp(),
                    'id' => $scan->id,
                    'work_date' => $dateStr,
                    'session' => $scan->scan_type->value,
                    'session_label' => $scan->scan_type->label(),
                    'action' => $scan->scan_type->actionLabel(),
                    'recorded_at' => $recordedAtManila->toIso8601String(),
                    'recorded_time' => $recordedAtManila->format('g:i:s A'),
                    'credited_at' => $creditedAtManila->toIso8601String(),
                    'credited_time' => $creditedAtManila->format('g:i A'),
                    'is_late_out_scan' => $isLateOutScan,
                    'is_late' => $scan->is_late,
                    'method' => $scan->method->value,
                ];
            }
        }

        usort($activityItems, static function (array $a, array $b): int {
            if ($a['timestamp'] !== $b['timestamp']) {
                return $b['timestamp'] <=> $a['timestamp'];
            }

            return $b['id'] <=> $a['id'];
        });

        $recentActivity = array_map(
            static function (array $item): array {
                unset($item['timestamp']);

                return $item;
            },
            array_slice($activityItems, 0, 10),
        );

        return [
            'intern' => [
                'id' => $intern->id,
                'intern_code' => $intern->intern_code,
                'full_name' => $user->name,
                'school' => $intern->school,
                'course' => $intern->course,
                'start_date' => $intern->start_date?->toDateString(),
                'expected_end_date' => $intern->expected_end_date?->toDateString(),
                'ojt_status' => $progress->ojtStatus->value,
                'completed_at' => $progress->completedAt?->setTimezone('Asia/Manila')->toIso8601String(),
            ],
            'progress' => $progress->toArray(),
            'today' => $todayEntry,
            'recent_records' => $recentRecords,
            'recent_activity' => $recentActivity,
        ];
    }

    /**
     * Build the intern's date-ranged Daily Time Record including derived holidays and absences.
     *
     * @return array<string, mixed>
     *
     * @throws ValidationException
     */
    public function getDtr(
        User $user,
        ?string $from = null,
        ?string $to = null,
        ?CarbonImmutable $now = null,
    ): array {
        $intern = $this->resolveInternProfile($user);

        return $this->getDtrForIntern($intern, $from, $to, $now);
    }

    /**
     * Build a date-ranged Daily Time Record for any InternProfile (shared by intern views and admin exports).
     *
     * @return array<string, mixed>
     *
     * @throws ValidationException
     */
    public function getDtrForIntern(
        InternProfile $intern,
        ?string $from = null,
        ?string $to = null,
        ?CarbonImmutable $now = null,
    ): array {
        $manilaNow = ($now ?? CarbonImmutable::now('Asia/Manila'))->setTimezone('Asia/Manila');
        $today = $manilaNow->startOfDay();
        $todayDate = $today->toDateString();

        $toDate = $to !== null
            ? CarbonImmutable::parse($to, 'Asia/Manila')->startOfDay()
            : $today;

        $fromDate = $from !== null
            ? CarbonImmutable::parse($from, 'Asia/Manila')->startOfDay()
            : $toDate->startOfMonth();

        if ($fromDate->gt($toDate)) {
            throw ValidationException::withMessages([
                'to' => ['The end date must be on or after the start date.'],
            ]);
        }

        if ($fromDate->diffInDays($toDate) + 1 > self::MAX_RANGE_DAYS) {
            throw ValidationException::withMessages([
                'to' => ['The date range may not exceed 366 days.'],
            ]);
        }

        $fromStr = $fromDate->toDateString();
        $toStr = $toDate->toDateString();

        // Batch-fetch days, holidays, arrangements, and schedules in 4 queries (zero N+1).
        $daysByDate = AttendanceDay::query()
            ->with(['scans' => fn ($query) => $query->orderBy('id'), 'workSchedule'])
            ->where('intern_profile_id', $intern->id)
            ->whereDate('work_date', '>=', $fromStr)
            ->whereDate('work_date', '<=', $toStr)
            ->get()
            ->keyBy(static fn (AttendanceDay $day): string => $day->work_date->toDateString());

        $holidaysByDate = Holiday::query()
            ->whereDate('holiday_date', '>=', $fromStr)
            ->whereDate('holiday_date', '<=', $toStr)
            ->where('is_active', true)
            ->orderBy('id')
            ->get()
            ->groupBy(static fn (Holiday $holiday): string => $holiday->holiday_date->toDateString());

        $arrangementsByDate = AttendanceArrangement::query()
            ->where('intern_profile_id', $intern->id)
            ->whereDate('work_date', '>=', $fromStr)
            ->whereDate('work_date', '<=', $toStr)
            ->get()
            ->keyBy(static fn (AttendanceArrangement $item): string => $item->work_date->toDateString());

        $schedules = WorkSchedule::query()
            ->whereDate('effective_from', '<=', $toStr)
            ->orderByDesc('effective_from')
            ->orderByDesc('id')
            ->get();

        $records = [];
        $totalRenderedMinutes = 0;
        $totalCreditedMinutes = 0;
        $totalUndertimeMinutes = 0;
        $counts = [
            'present' => 0,
            'late' => 0,
            'undertime' => 0,
            'half_day' => 0,
            'incomplete' => 0,
            'absent' => 0,
            'holiday' => 0,
        ];

        $startDateStr = $intern->start_date?->toDateString();
        $approvedDateStr = $intern->approved_at?->copy()->setTimezone('Asia/Manila')->toDateString();
        $absenceFloorStr = ($startDateStr !== null && $approvedDateStr !== null)
            ? max($startDateStr, $approvedDateStr)
            : $startDateStr;

        foreach (CarbonPeriod::create($fromDate, $toDate) as $date) {
            $dateStr = $date->toDateString();
            /** @var AttendanceDay|null $day */
            $day = $daysByDate->get($dateStr);
            /** @var EloquentCollection<int, Holiday> $dateHolidays */
            $dateHolidays = $holidaysByDate->get($dateStr, new EloquentCollection);

            if ($day !== null) {
                $entry = $this->formatDayEntry(
                    workDate: $dateStr,
                    day: $day,
                    arrangement: $day->arrangement,
                    holidays: $dateHolidays,
                    status: $day->status->value,
                );

                $records[] = $entry;
                $totalRenderedMinutes += $entry['rendered_minutes'];
                $totalCreditedMinutes += $entry['credited_minutes'];
                $totalUndertimeMinutes += $entry['undertime_minutes'];
                $counts[$day->status->value]++;

                continue;
            }

            $hasNonWorkingHoliday = $dateHolidays->contains(fn (Holiday $h): bool => ! $h->attendance_required);
            $arrangement = $arrangementsByDate->get($dateStr)?->arrangement ?? AttendanceArrangementEnum::FullDay;

            if ($dateHolidays->isNotEmpty() && $hasNonWorkingHoliday) {
                $records[] = $this->formatDayEntry(
                    workDate: $dateStr,
                    day: null,
                    arrangement: $arrangement,
                    holidays: $dateHolidays,
                    status: 'holiday',
                );
                $counts['holiday']++;

                continue;
            }

            // Only past dates on or after both start_date and approval date (Asia/Manila) can be derived as absent.
            if ($absenceFloorStr !== null && $dateStr >= $absenceFloorStr && $dateStr < $todayDate) {
                $schedule = $this->findScheduleForDate($schedules, $dateStr);
                $requiresAttendance = $dateHolidays->contains(fn (Holiday $h): bool => $h->attendance_required)
                    || ($schedule !== null && in_array($date->dayOfWeekIso, $schedule->workingDaysList(), true));

                if ($requiresAttendance) {
                    $records[] = $this->formatDayEntry(
                        workDate: $dateStr,
                        day: null,
                        arrangement: $arrangement,
                        holidays: $dateHolidays,
                        status: 'absent',
                    );
                    $counts['absent']++;
                }
            }
        }

        return [
            'records' => $records,
            'summary' => [
                'from' => $fromStr,
                'to' => $toStr,
                'total_rendered_minutes' => $totalRenderedMinutes,
                'total_rendered_hours' => round($totalRenderedMinutes / 60, 2),
                'total_credited_minutes' => $totalCreditedMinutes,
                'total_credited_hours' => round($totalCreditedMinutes / 60, 2),
                'total_undertime_minutes' => $totalUndertimeMinutes,
                'counts' => $counts,
            ],
        ];
    }

    /**
     * Build view data for the printable monthly Civil Service Form No. 48 Blade template.
     *
     * @return array{month: CarbonImmutable, name: string, records: array<int, array<string, string>>}
     *
     * @throws ValidationException
     */
    public function getPrintableMonthData(
        User $user,
        ?string $month = null,
        ?CarbonImmutable $now = null,
    ): array {
        $intern = $this->resolveInternProfile($user);
        $manilaNow = ($now ?? CarbonImmutable::now('Asia/Manila'))->setTimezone('Asia/Manila');

        $targetMonth = $month !== null
            ? CarbonImmutable::createFromFormat('!Y-m', $month, 'Asia/Manila')->startOfMonth()
            : $manilaNow->startOfMonth();

        $dtr = $this->getDtr(
            user: $user,
            from: $targetMonth->toDateString(),
            to: $targetMonth->endOfMonth()->toDateString(),
            now: $manilaNow,
        );

        // Map each DTR entry into day-number-keyed rows formatted for OJT-DTR.blade.php.
        $recordsByDay = [];
        foreach ($dtr['records'] as $entry) {
            $dayNumber = (int) substr((string) $entry['work_date'], 8, 2);
            $isHoliday = (bool) $entry['is_holiday'];

            $recordsByDay[$dayNumber] = [
                'am_in' => $this->formatPrintableTime($entry['morning_in']),
                'am_out' => $this->formatPrintableTime($entry['morning_out']),
                'pm_in' => $this->formatPrintableTime($entry['afternoon_in']),
                'pm_out' => $this->formatPrintableTime($entry['afternoon_out']),
                'remarks' => self::formatPrintableRemarks(
                    $isHoliday,
                    (string) $entry['status'],
                    (int) $entry['rendered_minutes'],
                    (int) ($entry['undertime_minutes'] ?? 0),
                ),
                'is_holiday' => $isHoliday,
            ];
        }

        return [
            'month' => $targetMonth,
            'name' => $this->formatPrintableName($user, $intern),
            'records' => $recordsByDay,
        ];
    }

    /**
     * Format the printable DTR Remarks column: HOLIDAY stamp, Absent note, Undertime/Half Day label,
     * or daily total hours/minutes (e.g. "10h", "9h 44m (UT 16m)", "5h (Half Day)").
     */
    public static function formatPrintableRemarks(
        bool $isHoliday,
        string $status,
        int $renderedMinutes,
        int $undertimeMinutes = 0,
    ): string {
        if ($isHoliday) {
            return 'HOLIDAY';
        }

        if ($status === 'absent') {
            return 'Absent';
        }

        $rendered = self::formatCompactDuration($renderedMinutes);

        if ($status === AttendanceStatus::Undertime->value && $undertimeMinutes > 0) {
            $ut = self::formatCompactDuration($undertimeMinutes);

            return $rendered !== '' ? "{$rendered} (UT {$ut})" : "UT {$ut}";
        }

        if ($status === AttendanceStatus::HalfDay->value) {
            return $rendered !== '' ? "{$rendered} (Half Day)" : 'Half Day';
        }

        return $rendered;
    }

    /**
     * Format whole minutes into compact printable duration (e.g. 600 -> "10h", 590 -> "9h 50m", 45 -> "45m").
     */
    public static function formatCompactDuration(int $minutes): string
    {
        if ($minutes <= 0) {
            return '';
        }

        $hours = intdiv($minutes, 60);
        $mins = $minutes % 60;

        if ($hours > 0 && $mins > 0) {
            return "{$hours}h {$mins}m";
        }

        if ($hours > 0) {
            return "{$hours}h";
        }

        return "{$mins}m";
    }

    /**
     * Format intern name in "LAST, FIRST M." uppercase format for official DTR header.
     */
    private function formatPrintableName(User $user, InternProfile $intern): string
    {
        $last = trim((string) $intern->last_name);
        $first = trim((string) $intern->first_name);
        $middle = trim((string) $intern->middle_name);

        if ($last === '' || $first === '') {
            return mb_strtoupper(trim($user->name));
        }

        $middleInitial = $middle !== '' ? ' '.mb_substr($middle, 0, 1).'.' : '';

        return mb_strtoupper("{$last}, {$first}{$middleInitial}");
    }

    /**
     * Format a scan slot timestamp as compact lowercase 12-hour time (e.g. "07:16 am") in Asia/Manila.
     *
     * @param  array<string, mixed>|null  $slot
     */
    private function formatPrintableTime(?array $slot): string
    {
        $timestamp = $slot['credited_at'] ?? $slot['recorded_at'] ?? null;
        if ($slot === null || $timestamp === null) {
            return '';
        }

        return CarbonImmutable::parse((string) $timestamp)
            ->setTimezone('Asia/Manila')
            ->format('h:i a');
    }

    /**
     * Determine the dashboard display status for today's Manila date.
     *
     * @param  EloquentCollection<int, Holiday>  $todayHolidays
     */
    private function resolveTodayDisplayStatus(
        ?AttendanceDay $todayDay,
        ?WorkSchedule $schedule,
        EloquentCollection $todayHolidays,
        CarbonImmutable $manilaNow,
        string $todayDate,
    ): string {
        if ($todayDay !== null) {
            $isStillOpenFullDay = $schedule !== null && (
                $todayDay->status === AttendanceStatus::Incomplete
                || (
                    $todayDay->arrangement === AttendanceArrangementEnum::FullDay
                    && $todayDay->status === AttendanceStatus::HalfDay
                )
            );

            if ($isStillOpenFullDay) {
                $dayCloses = CarbonImmutable::parse($todayDate.' '.$schedule->day_closes, 'Asia/Manila');

                return $manilaNow->lessThanOrEqualTo($dayCloses)
                    ? 'in_progress'
                    : $todayDay->status->value;
            }

            return $todayDay->status->value;
        }

        if ($todayHolidays->contains(fn (Holiday $h): bool => ! $h->attendance_required)) {
            return 'holiday';
        }

        $isWorkingDay = $schedule !== null && (
            in_array($manilaNow->dayOfWeekIso, $schedule->workingDaysList(), true)
            || $todayHolidays->contains(fn (Holiday $h): bool => $h->attendance_required)
        );

        return $isWorkingDay ? 'not_started' : 'non_working_day';
    }

    /**
     * Batch-load confirmed holidays covering the dates present in a collection of AttendanceDay rows.
     *
     * @param  EloquentCollection<int, AttendanceDay>  $days
     * @return Collection<string, EloquentCollection<int, Holiday>>
     */
    private function loadHolidaysForDays(EloquentCollection $days): Collection
    {
        if ($days->isEmpty()) {
            return collect();
        }

        $dates = $days->map(static fn (AttendanceDay $day): string => $day->work_date->toDateString())->all();

        return Holiday::query()
            ->whereDate('holiday_date', '>=', min($dates))
            ->whereDate('holiday_date', '<=', max($dates))
            ->where('is_active', true)
            ->orderBy('id')
            ->get()
            ->groupBy(static fn (Holiday $holiday): string => $holiday->holiday_date->toDateString());
    }

    /**
     * Find the effective schedule version for a date from a pre-sorted descending collection.
     *
     * @param  EloquentCollection<int, WorkSchedule>  $schedules
     */
    private function findScheduleForDate(EloquentCollection $schedules, string $dateStr): ?WorkSchedule
    {
        foreach ($schedules as $schedule) {
            if ($schedule->effective_from->toDateString() <= $dateStr) {
                return $schedule;
            }
        }

        return null;
    }

    /**
     * Format a single DTR day record array consistently for both dashboard and DTR views.
     *
     * @param  EloquentCollection<int, Holiday>  $holidays
     * @return array<string, mixed>
     */
    private function formatDayEntry(
        string $workDate,
        ?AttendanceDay $day,
        AttendanceArrangementEnum $arrangement,
        EloquentCollection $holidays,
        string $status,
        ?string $displayStatus = null,
    ): array {
        $effectiveScans = $day !== null ? $day->effectiveScans() : [];
        $schedule = $day !== null && $day->relationLoaded('workSchedule') ? $day->workSchedule : null;
        $countsTowardHours = ! $holidays->contains(fn (Holiday $h): bool => ! $h->counts_toward_hours);
        $renderedMinutes = $day?->rendered_minutes ?? 0;
        $undertimeMinutes = $day?->undertime_minutes ?? 0;
        $creditedMinutes = $countsTowardHours ? $renderedMinutes : 0;
        $primaryHoliday = $holidays->first();

        $entry = [
            'work_date' => $workDate,
            'arrangement' => $arrangement->value,
            'status' => $status,
            'rendered_minutes' => $renderedMinutes,
            'rendered_hours' => round($renderedMinutes / 60, 2),
            'undertime_minutes' => $undertimeMinutes,
            'credited_minutes' => $creditedMinutes,
            'credited_hours' => round($creditedMinutes / 60, 2),
            'is_holiday' => $holidays->isNotEmpty(),
            'holiday_name' => $primaryHoliday?->name,
            'holiday_type' => $primaryHoliday?->type->value,
            'counts_toward_hours' => $countsTowardHours,
            'morning_in' => $this->formatScanSlot($effectiveScans[AttendanceSession::MorningIn->value] ?? null, $schedule),
            'morning_out' => $this->formatScanSlot($effectiveScans[AttendanceSession::MorningOut->value] ?? null, $schedule),
            'afternoon_in' => $this->formatScanSlot($effectiveScans[AttendanceSession::AfternoonIn->value] ?? null, $schedule),
            'afternoon_out' => $this->formatScanSlot($effectiveScans[AttendanceSession::AfternoonOut->value] ?? null, $schedule),
        ];

        if ($displayStatus !== null) {
            $entry['display_status'] = $displayStatus;
        }

        return $entry;
    }

    /**
     * Format a single session scan slot in Asia/Manila, or null if unrecorded.
     *
     * @return array<string, mixed>|null
     */
    private function formatScanSlot(?AttendanceScan $scan, ?WorkSchedule $schedule): ?array
    {
        if ($scan === null) {
            return null;
        }

        $recordedAt = CarbonImmutable::instance($scan->recorded_at)->setTimezone('Asia/Manila');
        $creditedAt = $schedule !== null
            ? $this->creditedTimeResolver->credit($scan, $schedule)
            : $recordedAt;
        $isLateOutScan = $schedule !== null
            && $this->creditedTimeResolver->isLateOutScan($scan, $schedule);

        return [
            'id' => $scan->id,
            'recorded_at' => $recordedAt->toIso8601String(),
            'recorded_time' => $recordedAt->format('g:i A'),
            'credited_at' => $creditedAt->toIso8601String(),
            'credited_time' => $creditedAt->format('g:i A'),
            'is_late_out_scan' => $isLateOutScan,
            'is_late' => $scan->is_late,
            'method' => $scan->method->value,
        ];
    }
}
