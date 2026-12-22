<?php

declare(strict_types=1);

namespace App\Services\Dashboard;

use App\Enums\AccountStatus;
use App\Enums\AttendanceStatus;
use App\Enums\OjtStatus;
use App\Enums\UserRole;
use App\Models\AttendanceDay;
use App\Models\AuditLog;
use App\Models\Holiday;
use App\Models\InternProfile;
use App\Models\User;
use App\Services\Attendance\ScannerKioskService;
use App\Services\Schedule\ScheduleService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;

class AdminDashboardService
{
    private const MANILA_TZ = 'Asia/Manila';

    public function __construct(
        private readonly ScheduleService $scheduleService,
        private readonly ScannerKioskService $scannerKioskService,
    ) {}

    /**
     * Assemble the complete administrator dashboard snapshot in Asia/Manila time.
     *
     * @return array<string, mixed>
     */
    public function getDashboard(?string $month = null): array
    {
        $nowManila = CarbonImmutable::now(self::MANILA_TZ);
        $todayDate = $nowManila->toDateString();

        // Parse optional YYYY-MM calendar month or default to the current Asia/Manila month.
        $calendarStart = $month !== null && preg_match('/^\d{4}-\d{2}$/', $month) === 1
            ? CarbonImmutable::createFromFormat('Y-m-d', $month.'-01', self::MANILA_TZ)->startOfMonth()
            : $nowManila->startOfMonth();
        $calendarEnd = $calendarStart->endOfMonth();

        return [
            'summary' => $this->buildSummaryCounts(),
            'today' => $this->buildTodayAttendance($todayDate),
            'hours' => $this->buildHoursAndProgress(),
            'calendar' => $this->buildMonthCalendar($calendarStart, $calendarEnd),
            'upcoming_holidays' => $this->loadUpcomingHolidays($todayDate),
            'recent_activity' => $this->loadRecentActivity(),
            'recent_records' => $this->loadRecentRecords(),
            'pending_registrations' => $this->loadPendingRegistrations(),
            'scanner_status' => $this->scannerKioskService->getSessionStatus(),
        ];
    }

    /**
     * Count intern totals across account and OJT statuses using aggregate queries.
     *
     * @return array<string, int>
     */
    private function buildSummaryCounts(): array
    {
        $approvedStatuses = [AccountStatus::Active, AccountStatus::Disabled];

        $totalInterns = User::query()
            ->where('role', UserRole::Intern)
            ->whereIn('account_status', $approvedStatuses)
            ->count();

        $pendingApprovals = User::query()
            ->where('role', UserRole::Intern)
            ->where('account_status', AccountStatus::Pending)
            ->count();

        $approvedInterns = User::query()
            ->where('role', UserRole::Intern)
            ->where('account_status', AccountStatus::Active)
            ->count();

        $ongoingInterns = InternProfile::query()
            ->where('ojt_status', OjtStatus::Ongoing)
            ->whereHas('user', fn (Builder $q) => $q->whereIn('account_status', $approvedStatuses))
            ->count();

        $completedInterns = InternProfile::query()
            ->where('ojt_status', OjtStatus::Completed)
            ->whereHas('user', fn (Builder $q) => $q->whereIn('account_status', $approvedStatuses))
            ->count();

        return [
            'total_interns' => $totalInterns,
            'pending_approvals' => $pendingApprovals,
            'approved_interns' => $approvedInterns,
            'ongoing_interns' => $ongoingInterns,
            'completed_interns' => $completedInterns,
        ];
    }

    /**
     * Compute today's present, late, incomplete, and absent counts respecting schedules and holidays.
     *
     * @return array<string, mixed>
     */
    private function buildTodayAttendance(string $todayDate): array
    {
        $holiday = Holiday::query()
            ->whereDate('holiday_date', $todayDate)
            ->where('is_active', true)
            ->where('attendance_required', false)
            ->first();

        $isHoliday = $holiday !== null;
        $schedule = $this->scheduleService->resolveForDate($todayDate);
        $dayOfWeek = CarbonImmutable::parse($todayDate, self::MANILA_TZ)->dayOfWeekIso;
        $isWorkingDay = $schedule !== null && in_array($dayOfWeek, $schedule->workingDaysList(), true);

        // Group today's attendance_days by status in one query.
        $statusCounts = AttendanceDay::query()
            ->whereDate('work_date', $todayDate)
            ->selectRaw('status, COUNT(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        $present = (int) ($statusCounts[AttendanceStatus::Present->value] ?? 0);
        $late = (int) ($statusCounts[AttendanceStatus::Late->value] ?? 0);
        $undertime = (int) ($statusCounts[AttendanceStatus::Undertime->value] ?? 0);
        $halfDay = (int) ($statusCounts[AttendanceStatus::HalfDay->value] ?? 0);
        $incomplete = (int) ($statusCounts[AttendanceStatus::Incomplete->value] ?? 0);

        // Count active ongoing interns who have no non-absent record today on working non-holiday days.
        $absent = 0;
        if ($isWorkingDay && ! $isHoliday) {
            $absent = InternProfile::query()
                ->where('ojt_status', OjtStatus::Ongoing)
                ->whereHas('user', fn (Builder $q) => $q->where('account_status', AccountStatus::Active))
                ->whereDoesntHave('attendanceDays', function (Builder $q) use ($todayDate): void {
                    $q->whereDate('work_date', $todayDate)
                        ->where('status', '!=', AttendanceStatus::Absent);
                })
                ->count();
        }

        return [
            'date' => $todayDate,
            'is_working_day' => $isWorkingDay,
            'is_holiday' => $isHoliday,
            'holiday_name' => $holiday?->name,
            'present' => $present,
            'late' => $late,
            'undertime' => $undertime,
            'half_day' => $halfDay,
            'incomplete' => $incomplete,
            'absent' => $absent,
        ];
    }

    /**
     * Compute aggregate valid rendered hours and per-intern OJT progress overview without N+1 queries.
     *
     * @return array<string, mixed>
     */
    private function buildHoursAndProgress(): array
    {
        $approvedStatuses = [AccountStatus::Active, AccountStatus::Disabled];

        // Sum valid rendered minutes across all attendance days excluding non-crediting confirmed holidays.
        $totalRenderedMinutes = (int) AttendanceDay::query()
            ->whereNotExists(function (QueryBuilder $query): void {
                $query->select(DB::raw(1))
                    ->from('holidays')
                    ->whereColumn(DB::raw('DATE(holidays.holiday_date)'), DB::raw('DATE(attendance_days.work_date)'))
                    ->where('holidays.is_active', true)
                    ->where('holidays.counts_toward_hours', false);
            })
            ->sum('rendered_minutes');

        $totalRequiredMinutes = (int) InternProfile::query()
            ->whereHas('user', fn (Builder $q) => $q->whereIn('account_status', $approvedStatuses))
            ->sum('required_minutes');

        $overallProgressPercent = $totalRequiredMinutes > 0
            ? min(100.0, round(($totalRenderedMinutes / $totalRequiredMinutes) * 100, 2))
            : 0.0;

        // Fetch approved active interns and batch-sum their valid credited minutes in one grouped query.
        $profiles = InternProfile::query()
            ->with('user:id,name,account_status')
            ->whereHas('user', fn (Builder $q) => $q->where('account_status', AccountStatus::Active))
            ->get();

        $profileIds = $profiles->pluck('id')->all();

        $minutesByIntern = $profileIds === []
            ? collect()
            : AttendanceDay::query()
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
                ->pluck('completed_minutes', 'intern_profile_id');

        $ojtProgress = $profiles
            ->map(function (InternProfile $profile) use ($minutesByIntern): array {
                $completedMinutes = (int) ($minutesByIntern[$profile->id] ?? 0);
                $requiredMinutes = max(0, (int) $profile->required_minutes);
                $progressPercent = $requiredMinutes > 0
                    ? min(100.0, round(($completedMinutes / $requiredMinutes) * 100, 2))
                    : 0.0;

                $fullName = trim(implode(' ', array_filter([
                    $profile->first_name,
                    $profile->middle_name,
                    $profile->last_name,
                ])));

                return [
                    'id' => $profile->id,
                    'user_id' => $profile->user_id,
                    'intern_code' => $profile->intern_code,
                    'full_name' => $fullName !== '' ? $fullName : ($profile->user?->name ?? ''),
                    'school' => $profile->school,
                    'ojt_status' => $profile->ojt_status->value,
                    'completed_minutes' => $completedMinutes,
                    'completed_hours' => round($completedMinutes / 60, 2),
                    'required_minutes' => $requiredMinutes,
                    'required_hours' => round($requiredMinutes / 60, 2),
                    'progress_percent' => $progressPercent,
                ];
            })
            ->sortByDesc('progress_percent')
            ->values()
            ->take(6)
            ->all();

        return [
            'total_rendered_minutes' => $totalRenderedMinutes,
            'total_rendered_hours' => round($totalRenderedMinutes / 60, 2),
            'total_required_minutes' => $totalRequiredMinutes,
            'total_required_hours' => round($totalRequiredMinutes / 60, 2),
            'overall_progress_percent' => $overallProgressPercent,
            'ojt_progress' => $ojtProgress,
        ];
    }

    /**
     * Aggregate daily attendance status counts and confirmed holidays for the requested calendar month.
     *
     * @return array<string, mixed>
     */
    private function buildMonthCalendar(CarbonImmutable $start, CarbonImmutable $end): array
    {
        $from = $start->toDateString();
        $to = $end->toDateString();

        // Group attendance_days by work_date and status within the calendar month.
        $rows = AttendanceDay::query()
            ->whereDate('work_date', '>=', $from)
            ->whereDate('work_date', '<=', $to)
            ->selectRaw('DATE(work_date) as date, status, COUNT(*) as total')
            ->groupBy(DB::raw('DATE(work_date)'), 'status')
            ->orderBy('date')
            ->get();

        $daysMap = [];
        foreach ($rows as $row) {
            $date = (string) $row->getAttribute('date');
            $status = $row->getAttribute('status');
            $statusKey = $status instanceof AttendanceStatus ? $status->value : (string) $status;
            $count = (int) $row->getAttribute('total');

            if (! isset($daysMap[$date])) {
                $daysMap[$date] = [
                    'date' => $date,
                    'present' => 0,
                    'late' => 0,
                    'undertime' => 0,
                    'half_day' => 0,
                    'incomplete' => 0,
                    'absent' => 0,
                    'excused' => 0,
                ];
            }

            if (array_key_exists($statusKey, $daysMap[$date])) {
                $daysMap[$date][$statusKey] = $count;
            }
        }

        $holidays = Holiday::query()
            ->with('creator:id,name')
            ->where('is_active', true)
            ->whereDate('holiday_date', '>=', $from)
            ->whereDate('holiday_date', '<=', $to)
            ->orderBy('holiday_date')
            ->orderBy('id')
            ->get();

        return [
            'month' => $start->format('Y-m'),
            'days' => array_values($daysMap),
            'holidays' => $holidays,
        ];
    }

    /**
     * Load the next five confirmed active holidays on or after today in Asia/Manila.
     *
     * @return Collection<int, Holiday>
     */
    private function loadUpcomingHolidays(string $todayDate)
    {
        return Holiday::query()
            ->with('creator:id,name')
            ->where('is_active', true)
            ->whereDate('holiday_date', '>=', $todayDate)
            ->where(function ($query): void {
                // Include nationwide/unscoped holidays and Region X / Misamis Oriental / CDO local holidays.
                $query->whereNull('coverage')
                    ->orWhereRaw('LOWER(coverage) LIKE ?', ['%nationwide%'])
                    ->orWhereRaw('LOWER(coverage) LIKE ?', ['%region x%'])
                    ->orWhereRaw('LOWER(coverage) LIKE ?', ['%northern mindanao%'])
                    ->orWhereRaw('LOWER(coverage) LIKE ?', ['%misamis oriental%'])
                    ->orWhereRaw('LOWER(coverage) LIKE ?', ['%cagayan de oro%'])
                    ->orWhereRaw('LOWER(coverage) LIKE ?', ['%field office x%']);
            })
            ->orderBy('holiday_date')
            ->orderBy('id')
            ->limit(5)
            ->get();
    }

    /**
     * Load the most recent audit log entries with actor details eager-loaded.
     *
     * @return Collection<int, AuditLog>
     */
    private function loadRecentActivity()
    {
        return AuditLog::query()
            ->with('user:id,name,email')
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit(8)
            ->get();
    }

    /**
     * Load the latest attendance records with intern, schedule, and scan history eager-loaded.
     *
     * @return Collection<int, AttendanceDay>
     */
    private function loadRecentRecords()
    {
        return AttendanceDay::query()
            ->with([
                'internProfile.user:id,name',
                'workSchedule',
                'scans' => fn ($query) => $query->orderBy('id')->with('recorder:id,name'),
            ])
            ->orderByDesc('work_date')
            ->orderByDesc('updated_at')
            ->orderByDesc('id')
            ->limit(8)
            ->get();
    }

    /**
     * Load up to five pending intern registration applications for quick review.
     *
     * @return Collection<int, User>
     */
    private function loadPendingRegistrations()
    {
        return User::query()
            ->with('internProfile.office')
            ->where('role', UserRole::Intern)
            ->where('account_status', AccountStatus::Pending)
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit(5)
            ->get();
    }
}
