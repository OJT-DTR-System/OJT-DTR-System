<?php

declare(strict_types=1);

namespace App\Services\Attendance;

use App\Enums\AccountStatus;
use App\Enums\AttendanceArrangement as AttendanceArrangementEnum;
use App\Enums\AttendanceSession;
use App\Enums\AttendanceStatus;
use App\Enums\OjtStatus;
use App\Enums\ScanMethod;
use App\Models\AttendanceArrangement;
use App\Models\AttendanceDay;
use App\Models\AttendanceScan;
use App\Models\Holiday;
use App\Models\InternProfile;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\Hours\OjtProgressService;
use App\Services\Schedule\ScheduleService;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class AdminAttendanceService
{
    public function __construct(
        private readonly ScheduleService $scheduleService,
        private readonly LateCalculator $lateCalculator,
        private readonly DaySummaryService $daySummaryService,
        private readonly OjtProgressService $ojtProgressService,
        private readonly AuditLogger $auditLogger,
    ) {}

    /**
     * List attendance days with eager-loaded relations and optional admin filters.
     *
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, AttendanceDay>
     */
    public function list(array $filters): LengthAwarePaginator
    {
        $query = AttendanceDay::query()
            ->with([
                'internProfile.user',
                'workSchedule',
                'scans' => fn ($scanQuery) => $scanQuery->orderBy('id')->with('recorder'),
            ]);

        // Filter by intern code or name (case-insensitive substring match).
        if (! empty($filters['search'])) {
            $term = mb_strtolower(trim((string) $filters['search']));
            $like = "%{$term}%";

            $query->whereHas('internProfile', function (Builder $internQuery) use ($like): void {
                $internQuery->whereRaw('LOWER(intern_code) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(first_name) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(last_name) LIKE ?', [$like])
                    ->orWhereHas('user', fn (Builder $userQuery) => $userQuery->whereRaw('LOWER(name) LIKE ?', [$like]));
            });
        }

        // Apply exact date filter, or fall back to from/to range filters.
        if (! empty($filters['date'])) {
            $query->whereDate('work_date', (string) $filters['date']);
        } else {
            if (! empty($filters['from'])) {
                $query->whereDate('work_date', '>=', (string) $filters['from']);
            }
            if (! empty($filters['to'])) {
                $query->whereDate('work_date', '<=', (string) $filters['to']);
            }
        }

        if (! empty($filters['incomplete_only'])) {
            $query->where('status', AttendanceStatus::Incomplete);
        } elseif (! empty($filters['status'])) {
            $query->where('status', (string) $filters['status']);
        }

        if (! empty($filters['intern_id'])) {
            $query->where('intern_profile_id', (int) $filters['intern_id']);
        }

        $perPage = isset($filters['per_page']) ? (int) $filters['per_page'] : 15;

        return $query
            ->orderByDesc('work_date')
            ->orderByDesc('id')
            ->paginate($perPage);
    }

    /**
     * List interns with incomplete or absent attendance for a given Asia/Manila date.
     *
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    public function missing(array $filters): array
    {
        $date = ! empty($filters['date'])
            ? (string) $filters['date']
            : CarbonImmutable::now('Asia/Manila')->toDateString();

        // Check whether the date is an active non-working holiday or a scheduled working day.
        $holiday = Holiday::query()
            ->whereDate('holiday_date', $date)
            ->where('is_active', true)
            ->where('attendance_required', false)
            ->first();

        $isHoliday = $holiday !== null;
        $holidayName = $holiday?->name;

        $schedule = $this->scheduleService->resolveForDate($date);
        $dayOfWeek = CarbonImmutable::parse($date, 'Asia/Manila')->dayOfWeekIso;
        $isWorkingDay = $schedule !== null && in_array($dayOfWeek, $schedule->workingDaysList(), true);

        // Load active approved interns with optional search filter.
        $internQuery = InternProfile::query()
            ->with('user')
            ->whereHas('user', fn (Builder $userQuery) => $userQuery->where('account_status', AccountStatus::Active))
            ->orderBy('intern_code');

        if (! empty($filters['search'])) {
            $term = mb_strtolower(trim((string) $filters['search']));
            $like = "%{$term}%";

            $internQuery->where(function (Builder $query) use ($like): void {
                $query->whereRaw('LOWER(intern_code) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(first_name) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(last_name) LIKE ?', [$like])
                    ->orWhereHas('user', fn (Builder $userQuery) => $userQuery->whereRaw('LOWER(name) LIKE ?', [$like]));
            });
        }

        $interns = $internQuery->get();
        $internIds = $interns->pluck('id')->all();

        // Batch-load attendance days and per-date arrangements in 2 queries to prevent N+1.
        $daysByIntern = $internIds === []
            ? collect()
            : AttendanceDay::query()
                ->with(['scans' => fn ($scanQuery) => $scanQuery->orderBy('id')])
                ->whereIn('intern_profile_id', $internIds)
                ->whereDate('work_date', $date)
                ->get()
                ->keyBy('intern_profile_id');

        $arrangementsByIntern = $internIds === []
            ? collect()
            : AttendanceArrangement::query()
                ->whereIn('intern_profile_id', $internIds)
                ->whereDate('work_date', $date)
                ->get()
                ->keyBy('intern_profile_id');

        $records = [];

        foreach ($interns as $intern) {
            /** @var AttendanceDay|null $day */
            $day = $daysByIntern->get($intern->id);
            /** @var AttendanceArrangement|null $arrangementModel */
            $arrangementModel = $arrangementsByIntern->get($intern->id);

            $arrangement = $day?->arrangement
                ?? $arrangementModel?->arrangement
                ?? AttendanceArrangementEnum::FullDay;

            $requiredSessions = AttendanceSession::requiredForArrangement($arrangement);

            if ($day !== null && $day->status === AttendanceStatus::Incomplete) {
                $effectiveScans = $day->effectiveScans();
                $missingSessions = [];

                foreach ($requiredSessions as $session) {
                    if (! isset($effectiveScans[$session->value])) {
                        $missingSessions[] = $session->value;
                    }
                }

                $records[] = [
                    'type' => 'incomplete',
                    'attendance_day_id' => $day->id,
                    'intern' => $this->formatInternSummary($intern),
                    'arrangement' => $arrangement->value,
                    'status' => AttendanceStatus::Incomplete->value,
                    'missing_sessions' => $missingSessions,
                    'existing_slots' => $this->formatEffectiveSlots($effectiveScans),
                ];

                continue;
            }

            // Include absent interns only on working days that are not non-working holidays and only while OJT is ongoing.
            if (
                ($day === null || $day->status === AttendanceStatus::Absent)
                && $intern->ojt_status === OjtStatus::Ongoing
                && $isWorkingDay
                && ! $isHoliday
            ) {
                $records[] = [
                    'type' => 'absent',
                    'attendance_day_id' => $day?->id,
                    'intern' => $this->formatInternSummary($intern),
                    'arrangement' => $arrangement->value,
                    'status' => AttendanceStatus::Absent->value,
                    'missing_sessions' => array_map(
                        static fn (AttendanceSession $session): string => $session->value,
                        $requiredSessions,
                    ),
                    'existing_slots' => $this->formatEffectiveSlots([]),
                ];
            }
        }

        return [
            'date' => $date,
            'is_holiday' => $isHoliday,
            'holiday_name' => $holidayName,
            'is_working_day' => $isWorkingDay,
            'records' => $records,
        ];
    }

    /**
     * Record a manual attendance scan for an approved intern, recalculate day/OJT totals, and log audit trail.
     *
     * @param  array<string, mixed>  $data
     */
    public function recordManual(User $admin, array $data, ?string $ipAddress = null): AttendanceDay
    {
        $intern = InternProfile::query()
            ->with('user')
            ->findOrFail((int) $data['intern_profile_id']);

        if ($intern->user === null || $intern->user->account_status !== AccountStatus::Active) {
            throw ValidationException::withMessages([
                'intern_profile_id' => ['Only active approved interns can have attendance recorded.'],
            ]);
        }

        $workDate = (string) $data['work_date'];
        $schedule = $this->scheduleService->resolveForDate($workDate);

        if ($schedule === null) {
            throw ValidationException::withMessages([
                'work_date' => ['No work schedule is configured for the selected date.'],
            ]);
        }

        $arrangementModel = AttendanceArrangement::query()
            ->where('intern_profile_id', $intern->id)
            ->whereDate('work_date', $workDate)
            ->first();

        $arrangement = $arrangementModel?->arrangement ?? AttendanceArrangementEnum::FullDay;
        $session = AttendanceSession::from((string) $data['scan_type']);
        $manilaTime = CarbonImmutable::parse("{$workDate} {$data['recorded_time']}", 'Asia/Manila');
        $utcTime = $manilaTime->utc();
        $isLate = $this->lateCalculator->isLate($manilaTime, $schedule, $session);
        $reason = trim((string) $data['reason']);

        return DB::transaction(function () use (
            $intern,
            $workDate,
            $schedule,
            $arrangement,
            $session,
            $manilaTime,
            $utcTime,
            $isLate,
            $reason,
            $admin,
            $ipAddress,
        ): AttendanceDay {
            // Lock intern row to serialize concurrent attendance writes and progress recalculations.
            $lockedIntern = InternProfile::query()->whereKey($intern->id)->lockForUpdate()->firstOrFail();

            $day = AttendanceDay::query()
                ->where('intern_profile_id', $lockedIntern->id)
                ->whereDate('work_date', $workDate)
                ->first();

            if ($day === null) {
                $day = AttendanceDay::create([
                    'intern_profile_id' => $lockedIntern->id,
                    'work_date' => $workDate,
                    'work_schedule_id' => $schedule->id,
                    'arrangement' => $arrangement,
                    'status' => AttendanceStatus::Incomplete,
                    'rendered_minutes' => 0,
                ]);
            }

            $existingScans = $day->scans()->orderBy('id')->get();
            $effectiveScans = AttendanceDay::resolveEffectiveScans($existingScans);

            if (isset($effectiveScans[$session->value])) {
                throw ValidationException::withMessages([
                    'scan_type' => ['A scan for this session already exists. Use correction instead.'],
                ]);
            }

            // If a voided scan chain already exists for this session, chain onto its tail to preserve the unique original index.
            $correctsScanId = $this->findSessionChainTailId($existingScans, $session);

            $scan = AttendanceScan::create([
                'attendance_day_id' => $day->id,
                'scan_type' => $session,
                'recorded_at' => $utcTime,
                'method' => ScanMethod::Manual,
                'is_late' => $isLate,
                'recorded_by' => $admin->id,
                'corrects_scan_id' => $correctsScanId,
                'is_voided' => false,
                'reason' => $reason,
            ]);

            $day->load(['scans' => fn ($query) => $query->orderBy('id'), 'workSchedule']);
            $this->daySummaryService->recalculate($day);
            $this->ojtProgressService->recalculate($lockedIntern);

            $this->auditLogger->log(
                actor: $admin,
                action: 'attendance.manual_created',
                subject: $scan,
                oldValues: null,
                newValues: [
                    'scan_id' => $scan->id,
                    'attendance_day_id' => $day->id,
                    'intern_profile_id' => $lockedIntern->id,
                    'work_date' => $workDate,
                    'scan_type' => $session->value,
                    'recorded_at' => $manilaTime->toIso8601String(),
                    'method' => ScanMethod::Manual->value,
                    'is_late' => $isLate,
                    'corrects_scan_id' => $correctsScanId,
                    'day_status' => $day->status->value,
                    'rendered_minutes' => $day->rendered_minutes,
                ],
                reason: $reason,
                ipAddress: $ipAddress,
            );

            return $day->load([
                'internProfile.user',
                'workSchedule',
                'scans' => fn ($query) => $query->orderBy('id')->with('recorder'),
            ]);
        });
    }

    /**
     * Append an immutable correction (or void) scan referencing an existing scan and recalculate totals.
     *
     * @param  array<string, mixed>  $data
     */
    public function correct(AttendanceScan $scan, User $admin, array $data, ?string $ipAddress = null): AttendanceDay
    {
        return DB::transaction(function () use ($scan, $admin, $data, $ipAddress): AttendanceDay {
            $scan->load(['attendanceDay.workSchedule', 'attendanceDay.internProfile']);
            $day = $scan->attendanceDay;

            // Lock intern row to serialize corrections and OJT progress recalculations.
            $lockedIntern = InternProfile::query()->whereKey($day->intern_profile_id)->lockForUpdate()->firstOrFail();

            // Prevent branching a correction chain from a scan that has already been superseded.
            $alreadySuperseded = AttendanceScan::query()
                ->where('corrects_scan_id', $scan->id)
                ->exists();

            if ($alreadySuperseded) {
                throw ValidationException::withMessages([
                    'scan' => ['This scan has already been superseded by a newer correction.'],
                ]);
            }

            $isVoided = (bool) ($data['is_voided'] ?? false);

            if ($isVoided && $scan->is_voided) {
                throw ValidationException::withMessages([
                    'is_voided' => ['This scan is already voided.'],
                ]);
            }

            if ($isVoided) {
                $recordedAtUtc = CarbonImmutable::instance($scan->recorded_at)->utc();
                $isLate = false;
            } else {
                $manilaTime = CarbonImmutable::parse(
                    "{$day->work_date->toDateString()} {$data['recorded_time']}",
                    'Asia/Manila',
                );
                $recordedAtUtc = $manilaTime->utc();
                $isLate = $this->lateCalculator->isLate($manilaTime, $day->workSchedule, $scan->scan_type);
            }

            $oldValues = [
                'scan_id' => $scan->id,
                'scan_type' => $scan->scan_type->value,
                'recorded_at' => CarbonImmutable::instance($scan->recorded_at)->setTimezone('Asia/Manila')->toIso8601String(),
                'is_late' => $scan->is_late,
                'is_voided' => $scan->is_voided,
                'method' => $scan->method->value,
                'day_status' => $day->status->value,
                'rendered_minutes' => $day->rendered_minutes,
            ];

            $reason = trim((string) $data['reason']);

            $newScan = AttendanceScan::create([
                'attendance_day_id' => $day->id,
                'scan_type' => $scan->scan_type,
                'recorded_at' => $recordedAtUtc,
                'method' => ScanMethod::Correction,
                'is_late' => $isLate,
                'recorded_by' => $admin->id,
                'corrects_scan_id' => $scan->id,
                'is_voided' => $isVoided,
                'reason' => $reason,
            ]);

            $day->load(['scans' => fn ($query) => $query->orderBy('id'), 'workSchedule']);
            $this->daySummaryService->recalculate($day);
            $this->ojtProgressService->recalculate($lockedIntern);

            $newValues = [
                'scan_id' => $newScan->id,
                'scan_type' => $newScan->scan_type->value,
                'recorded_at' => CarbonImmutable::instance($newScan->recorded_at)->setTimezone('Asia/Manila')->toIso8601String(),
                'is_late' => $newScan->is_late,
                'is_voided' => $newScan->is_voided,
                'method' => $newScan->method->value,
                'corrects_scan_id' => $newScan->corrects_scan_id,
                'day_status' => $day->status->value,
                'rendered_minutes' => $day->rendered_minutes,
            ];

            $this->auditLogger->log(
                actor: $admin,
                action: 'attendance.corrected',
                subject: $newScan,
                oldValues: $oldValues,
                newValues: $newValues,
                reason: $reason,
                ipAddress: $ipAddress,
            );

            return $day->load([
                'internProfile.user',
                'workSchedule',
                'scans' => fn ($query) => $query->orderBy('id')->with('recorder'),
            ]);
        });
    }

    /**
     * Find the latest scan ID in an existing chain for a session (used when re-recording after a void).
     *
     * @param  iterable<int, AttendanceScan>  $scans
     */
    private function findSessionChainTailId(iterable $scans, AttendanceSession $session): ?int
    {
        $root = null;
        $correctionsByParent = [];

        foreach ($scans as $scan) {
            if ($scan->scan_type !== $session) {
                continue;
            }

            if ($scan->corrects_scan_id === null) {
                $root = $scan;
            } else {
                $correctionsByParent[$scan->corrects_scan_id] = $scan;
            }
        }

        if ($root === null) {
            return null;
        }

        $current = $root;
        while (isset($correctionsByParent[$current->id])) {
            $current = $correctionsByParent[$current->id];
        }

        return $current->id;
    }

    /**
     * Format compact intern summary for missing attendance records.
     *
     * @return array<string, mixed>
     */
    private function formatInternSummary(InternProfile $intern): array
    {
        $fullName = trim(implode(' ', array_filter([
            $intern->first_name,
            $intern->middle_name,
            $intern->last_name,
        ])));

        return [
            'id' => $intern->id,
            'intern_code' => $intern->intern_code,
            'full_name' => $fullName !== '' ? $fullName : ($intern->user?->name ?? ''),
            'school' => $intern->school,
            'course' => $intern->course,
        ];
    }

    /**
     * Format effective scan slots in Asia/Manila for missing attendance records.
     *
     * @param  array<string, AttendanceScan>  $effectiveScans
     * @return array<string, array<string, mixed>|null>
     */
    private function formatEffectiveSlots(array $effectiveScans): array
    {
        $slots = [];

        foreach (AttendanceSession::cases() as $session) {
            $scan = $effectiveScans[$session->value] ?? null;

            if ($scan === null) {
                $slots[$session->value] = null;

                continue;
            }

            $manila = CarbonImmutable::instance($scan->recorded_at)->setTimezone('Asia/Manila');

            $slots[$session->value] = [
                'id' => $scan->id,
                'recorded_at' => $manila->toIso8601String(),
                'recorded_time' => $manila->format('g:i A'),
                'recorded_time_24' => $manila->format('H:i'),
                'is_late' => $scan->is_late,
                'method' => $scan->method->value,
                'reason' => $scan->reason,
            ];
        }

        return $slots;
    }
}
