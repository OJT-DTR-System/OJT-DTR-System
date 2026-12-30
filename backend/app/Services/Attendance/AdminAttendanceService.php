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
use App\Models\WorkSchedule;
use App\Services\AuditLogger;
use App\Services\Hours\OjtProgressService;
use App\Services\NotificationService;
use App\Services\Schedule\ScheduleService;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Shared\Date as ExcelDate;

class AdminAttendanceService
{
    public function __construct(
        private readonly ScheduleService $scheduleService,
        private readonly LateCalculator $lateCalculator,
        private readonly DaySummaryService $daySummaryService,
        private readonly OjtProgressService $ojtProgressService,
        private readonly AuditLogger $auditLogger,
        private readonly NotificationService $notificationService,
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
                'scans' => fn ($scanQuery) => $scanQuery->orderBy('id')->with(['recorder', 'photo']),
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
        $sortBy = match ($filters['sort_by'] ?? 'work_date') {
            'rendered_minutes' => 'rendered_minutes',
            'status' => 'status',
            default => 'work_date',
        };
        $sortDir = ($filters['sort_dir'] ?? 'desc') === 'asc' ? 'asc' : 'desc';

        $query->orderBy($sortBy, $sortDir);

        // Keep secondary chronological tie-breaker when sorting by non-date columns (TC-136).
        if ($sortBy !== 'work_date') {
            $query->orderByDesc('work_date');
        }

        return $query
            ->orderBy('id', $sortDir)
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
    public function recordManual(
        User $admin,
        array $data,
        ?string $ipAddress = null,
        bool $notifyIntern = true,
    ): AttendanceDay {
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
            $notifyIntern,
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

            $this->assertChronologicalOrder($effectiveScans, $session, $manilaTime);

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

            // Notify intern when an admin directly records a manual scan (skipped when triggered by correction approval).
            if ($notifyIntern && $intern->user !== null) {
                $this->notificationService->notifyInternOfAttendanceUpdate(
                    internUser: $intern->user,
                    attendanceDayId: $day->id,
                    workDate: $workDate,
                    session: $session,
                    action: 'manual_added',
                    recordedTime: $manilaTime->format('g:i A'),
                    reason: $reason,
                );
            }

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
    public function correct(
        AttendanceScan $scan,
        User $admin,
        array $data,
        ?string $ipAddress = null,
        bool $notifyIntern = true,
    ): AttendanceDay {
        return DB::transaction(function () use ($scan, $admin, $data, $ipAddress, $notifyIntern): AttendanceDay {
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
                $existingScans = $day->scans()->orderBy('id')->get();
                $effectiveScans = AttendanceDay::resolveEffectiveScans($existingScans);
                $this->assertChronologicalOrder($effectiveScans, $scan->scan_type, $manilaTime);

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

            // Notify intern when an admin directly corrects or voids a scan (skipped when triggered by correction approval).
            if ($notifyIntern) {
                $lockedIntern->loadMissing('user');
                if ($lockedIntern->user !== null) {
                    $this->notificationService->notifyInternOfAttendanceUpdate(
                        internUser: $lockedIntern->user,
                        attendanceDayId: $day->id,
                        workDate: $day->work_date->toDateString(),
                        session: $scan->scan_type,
                        action: $isVoided ? 'voided' : 'corrected',
                        recordedTime: $isVoided ? null : CarbonImmutable::instance($newScan->recorded_at)->setTimezone('Asia/Manila')->format('g:i A'),
                        reason: $reason,
                    );
                }
            }

            return $day->load([
                'internProfile.user',
                'workSchedule',
                'scans' => fn ($query) => $query->orderBy('id')->with('recorder'),
            ]);
        });
    }

    /**
     * Ensure manual/corrected scan timestamps stay strictly chronological across sessions (TC-174).
     *
     * @param  array<string, AttendanceScan>  $effectiveScans
     *
     * @throws ValidationException
     */
    private function assertChronologicalOrder(
        array $effectiveScans,
        AttendanceSession $targetSession,
        CarbonImmutable $candidateTime,
    ): void {
        $orderedSessions = [
            AttendanceSession::MorningIn,
            AttendanceSession::MorningOut,
            AttendanceSession::AfternoonIn,
            AttendanceSession::AfternoonOut,
        ];

        $times = [];
        foreach ($orderedSessions as $session) {
            if ($session === $targetSession) {
                $times[] = $candidateTime->setTimezone('Asia/Manila');
            } elseif (isset($effectiveScans[$session->value])) {
                $times[] = CarbonImmutable::instance($effectiveScans[$session->value]->recorded_at)->setTimezone('Asia/Manila');
            }
        }

        for ($i = 1; $i < count($times); $i++) {
            if (! $times[$i - 1]->lessThan($times[$i])) {
                throw ValidationException::withMessages([
                    'recorded_time' => [
                        'Recorded time must stay in chronological order (Morning In < Morning Out < Afternoon In < Afternoon Out).',
                    ],
                ]);
            }
        }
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
     * Validate (dry_run) or bulk-import physical logbook attendance entries from an Excel (.xlsx) or CSV file.
     * Preserves original date/time in Asia/Manila (stored as UTC), tags entries as Manual,
     * and never overwrites existing effective scans (such as live QR scans).
     *
     * @return array<string, mixed>
     */
    public function importLogbook(
        User $admin,
        UploadedFile $file,
        bool $dryRun = false,
        string $defaultReason = 'Physical logbook import',
        ?string $ipAddress = null,
    ): array {
        $rawRows = $this->readLogbookRows($file);

        if ($rawRows === []) {
            throw ValidationException::withMessages([
                'file' => ['The uploaded file contains no data rows to import.'],
            ]);
        }

        // Batch-load all referenced interns by lowercase intern_code (zero N+1).
        $codes = array_values(array_unique(array_filter(array_map(
            static fn (array $r): string => strtolower(trim((string) ($r['data']['intern_code'] ?? ''))),
            $rawRows,
        ))));

        $internsByCode = InternProfile::query()
            ->with('user')
            ->whereIn(DB::raw('LOWER(intern_code)'), $codes)
            ->get()
            ->keyBy(static fn (InternProfile $intern): string => strtolower((string) $intern->intern_code));

        $slotColumns = [
            'morning_in' => AttendanceSession::MorningIn,
            'morning_out' => AttendanceSession::MorningOut,
            'afternoon_in' => AttendanceSession::AfternoonIn,
            'afternoon_out' => AttendanceSession::AfternoonOut,
        ];

        $rowResults = [];
        $plannedWrites = [];
        $seenInCsv = [];
        $validRows = 0;
        $errorRows = 0;
        $totalImportedScans = 0;
        $totalSkippedSlots = 0;

        foreach ($rawRows as $entry) {
            $num = $entry['row_number'];
            $data = $entry['data'];
            $internCode = trim((string) ($data['intern_code'] ?? ''));
            $rawWorkDate = $data['work_date'] ?? '';
            $workDate = $this->parseLogbookDate($rawWorkDate);
            $displayWorkDate = $workDate ?? trim((string) $rawWorkDate);
            $rawReason = trim((string) ($data['reason'] ?? ''));
            $rowReason = $rawReason !== '' ? $rawReason : $defaultReason;

            $errors = [];
            $skipped = [];
            $slotsToImport = [];

            /** @var InternProfile|null $intern */
            $intern = $internCode !== '' ? $internsByCode->get(strtolower($internCode)) : null;
            if ($intern === null) {
                $errors[] = "Intern code \"{$internCode}\" was not found.";
            } elseif ($intern->user === null || $intern->user->account_status !== AccountStatus::Active) {
                $errors[] = "Intern \"{$internCode}\" is not an active approved account.";
            }

            if ($workDate === null) {
                $errors[] = "Invalid work_date \"{$displayWorkDate}\" (expected YYYY-MM-DD).";
            }

            $schedule = ($errors === [] && $workDate !== null) ? $this->scheduleService->resolveForDate($workDate) : null;
            if ($errors === [] && $schedule === null) {
                $errors[] = "No work schedule is configured for {$workDate}.";
            }

            // Parse time slots provided on this row (supports Excel serial fractions and 12/24-hour text).
            $parsedSlots = [];
            foreach ($slotColumns as $col => $session) {
                $rawTime = $data[$col] ?? '';
                if ($rawTime === null || trim((string) $rawTime) === '') {
                    continue;
                }

                $parsedTime = $workDate !== null
                    ? $this->parseLogbookTime($workDate, $rawTime)
                    : null;

                if ($parsedTime === null) {
                    $rawLabel = trim((string) $rawTime);
                    $errors[] = "Invalid {$col} time \"{$rawLabel}\" (use HH:MM or h:mm AM/PM).";
                } else {
                    $parsedSlots[$session->value] = ['session' => $session, 'manila_time' => $parsedTime];
                }
            }

            if ($errors === [] && $parsedSlots === []) {
                $errors[] = 'At least one time slot (morning_in, morning_out, afternoon_in, or afternoon_out) is required.';
            }

            $internName = $intern !== null
                ? trim(implode(' ', array_filter([$intern->first_name, $intern->last_name])))
                : null;

            if ($errors !== []) {
                $errorRows++;
                $rowResults[] = [
                    'row_number' => $num,
                    'intern_code' => $internCode,
                    'intern_name' => $internName,
                    'work_date' => $displayWorkDate,
                    'status' => 'error',
                    'slots_to_import' => [],
                    'skipped_slots' => [],
                    'errors' => $errors,
                ];

                continue;
            }

            // Check existing effective scans in DB so live QR or prior manual scans are never overwritten.
            $existingDay = AttendanceDay::query()
                ->with(['scans' => fn ($q) => $q->orderBy('id')])
                ->where('intern_profile_id', $intern->id)
                ->whereDate('work_date', $workDate)
                ->first();

            $existingEffective = $existingDay !== null ? $existingDay->effectiveScans() : [];

            foreach ($parsedSlots as $sessionKey => $slotData) {
                $csvKey = "{$intern->id}|{$workDate}|{$sessionKey}";

                if (isset($existingEffective[$sessionKey])) {
                    $existingMethod = $existingEffective[$sessionKey]->method->value;
                    $skipped[] = "{$sessionKey} already recorded ({$existingMethod})";
                    $totalSkippedSlots++;

                    continue;
                }

                if (isset($seenInCsv[$csvKey])) {
                    $skipped[] = "{$sessionKey} duplicated in CSV";
                    $totalSkippedSlots++;

                    continue;
                }

                $seenInCsv[$csvKey] = true;
                $slotsToImport[] = $sessionKey;
                $totalImportedScans++;
                $plannedWrites[] = [
                    'intern' => $intern,
                    'work_date' => $workDate,
                    'schedule' => $schedule,
                    'session' => $slotData['session'],
                    'manila_time' => $slotData['manila_time'],
                    'reason' => $rowReason,
                ];
            }

            if ($slotsToImport !== []) {
                $validRows++;
            }

            $rowStatus = match (true) {
                $slotsToImport !== [] && $skipped === [] => 'valid',
                $slotsToImport !== [] && $skipped !== [] => 'partial',
                default => 'skipped',
            };

            $rowResults[] = [
                'row_number' => $num,
                'intern_code' => $intern->intern_code,
                'intern_name' => $internName,
                'work_date' => $workDate,
                'status' => $rowStatus,
                'slots_to_import' => $slotsToImport,
                'skipped_slots' => $skipped,
                'errors' => [],
            ];
        }

        if (! $dryRun && $plannedWrites !== []) {
            DB::transaction(function () use ($plannedWrites, $admin, $defaultReason, $ipAddress, $totalImportedScans, $validRows, $totalSkippedSlots): void {
                $affectedDays = [];
                $affectedInternIds = [];

                foreach ($plannedWrites as $write) {
                    /** @var InternProfile $intern */
                    $intern = $write['intern'];
                    /** @var WorkSchedule $schedule */
                    $schedule = $write['schedule'];
                    /** @var AttendanceSession $session */
                    $session = $write['session'];
                    /** @var CarbonImmutable $manilaTime */
                    $manilaTime = $write['manila_time'];
                    $workDate = $write['work_date'];

                    $lockedIntern = InternProfile::query()->whereKey($intern->id)->lockForUpdate()->firstOrFail();
                    $affectedInternIds[$lockedIntern->id] = $lockedIntern;

                    $day = AttendanceDay::query()
                        ->where('intern_profile_id', $lockedIntern->id)
                        ->whereDate('work_date', $workDate)
                        ->first();

                    if ($day === null) {
                        $arrangement = AttendanceArrangement::query()
                            ->where('intern_profile_id', $lockedIntern->id)
                            ->whereDate('work_date', $workDate)
                            ->first()?->arrangement ?? AttendanceArrangementEnum::FullDay;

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
                    $correctsScanId = $this->findSessionChainTailId($existingScans, $session);
                    $isLate = $this->lateCalculator->isLate($manilaTime, $schedule, $session);

                    AttendanceScan::create([
                        'attendance_day_id' => $day->id,
                        'scan_type' => $session,
                        'recorded_at' => $manilaTime->utc(),
                        'method' => ScanMethod::Manual,
                        'is_late' => $isLate,
                        'recorded_by' => $admin->id,
                        'corrects_scan_id' => $correctsScanId,
                        'is_voided' => false,
                        'reason' => $write['reason'],
                    ]);

                    $affectedDays[$day->id] = $day;
                }

                // Recalculate daily summaries and OJT progress once per affected day/intern.
                foreach ($affectedDays as $day) {
                    $day->load(['scans' => fn ($query) => $query->orderBy('id'), 'workSchedule']);
                    $this->daySummaryService->recalculate($day);
                }

                foreach ($affectedInternIds as $lockedIntern) {
                    $this->ojtProgressService->recalculate($lockedIntern);
                }

                $this->auditLogger->log(
                    actor: $admin,
                    action: 'attendance.logbook_imported',
                    subject: $admin,
                    oldValues: null,
                    newValues: [
                        'valid_rows' => $validRows,
                        'imported_scans' => $totalImportedScans,
                        'skipped_slots' => $totalSkippedSlots,
                        'affected_days' => count($affectedDays),
                    ],
                    reason: $defaultReason,
                    ipAddress: $ipAddress,
                );
            });
        }

        return [
            'dry_run' => $dryRun,
            'total_rows' => count($rawRows),
            'valid_rows' => $validRows,
            'imported_scans' => $totalImportedScans,
            'skipped_slots' => $totalSkippedSlots,
            'error_rows' => $errorRows,
            'rows' => $rowResults,
        ];
    }

    /**
     * Read and normalize header-keyed rows from an uploaded .xlsx workbook or .csv file.
     *
     * @return list<array{row_number: int, data: array<string, mixed>}>
     */
    private function readLogbookRows(UploadedFile $file): array
    {
        $extension = strtolower($file->getClientOriginalExtension());
        $mime = (string) $file->getMimeType();
        $isXlsx = $extension === 'xlsx'
            || $mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

        $grid = $isXlsx ? $this->readXlsxGrid($file) : $this->readCsvGrid($file);

        if ($grid === []) {
            throw ValidationException::withMessages([
                'file' => ['The uploaded file is empty or missing a header row.'],
            ]);
        }

        // Strip UTF-8 BOM and normalize header names to lowercase snake_case.
        $rawHeaders = $grid[0];
        $headers = array_map(static function (mixed $header): string {
            $clean = preg_replace('/^\xEF\xBB\xBF/', '', (string) $header) ?? '';

            return strtolower(trim($clean));
        }, $rawHeaders);

        if (! in_array('intern_code', $headers, true) || ! in_array('work_date', $headers, true)) {
            throw ValidationException::withMessages([
                'file' => ['File must include "intern_code" and "work_date" header columns.'],
            ]);
        }

        $rawRows = [];
        $totalGridRows = count($grid);
        for ($i = 1; $i < $totalGridRows; $i++) {
            $cols = $grid[$i];

            // Skip completely blank lines (including pre-formatted blank template rows).
            $hasContent = false;
            foreach ($cols as $val) {
                if ($val !== null && trim((string) $val) !== '') {
                    $hasContent = true;
                    break;
                }
            }
            if (! $hasContent) {
                continue;
            }

            $assoc = [];
            foreach ($headers as $idx => $key) {
                if ($key !== '') {
                    $cell = $cols[$idx] ?? '';
                    $assoc[$key] = is_string($cell) ? trim($cell) : $cell;
                }
            }

            $rawRows[] = ['row_number' => $i + 1, 'data' => $assoc];
        }

        return $rawRows;
    }

    /**
     * Read all rows from a CSV file into a 2D array.
     *
     * @return list<list<mixed>>
     */
    private function readCsvGrid(UploadedFile $file): array
    {
        $handle = fopen($file->getRealPath(), 'rb');
        if ($handle === false) {
            throw ValidationException::withMessages([
                'file' => ['Unable to read the uploaded CSV file.'],
            ]);
        }

        try {
            $rows = [];
            while (($cols = fgetcsv($handle)) !== false) {
                $rows[] = $cols;
            }

            return $rows;
        } finally {
            fclose($handle);
        }
    }

    /**
     * Read data rows from the "Logbook Entries" (or first) worksheet of an .xlsx file in read-data-only mode.
     *
     * @return list<list<mixed>>
     */
    private function readXlsxGrid(UploadedFile $file): array
    {
        try {
            $reader = IOFactory::createReader('Xlsx');
            $reader->setReadDataOnly(true);
            $spreadsheet = $reader->load($file->getRealPath());
        } catch (\Throwable) {
            throw ValidationException::withMessages([
                'file' => ['Unable to read the uploaded Excel (.xlsx) file. Verify it is a valid workbook.'],
            ]);
        }

        try {
            $sheet = $spreadsheet->getSheetByName('Logbook Entries') ?? $spreadsheet->getSheet(0);
            $highestRow = $sheet->getHighestDataRow();
            $highestCol = $sheet->getHighestDataColumn();

            if ($highestRow < 1) {
                return [];
            }

            /** @var list<list<mixed>> $rows */
            $rows = $sheet->rangeToArray("A1:{$highestCol}{$highestRow}", null, false, false, false);

            return $rows;
        } finally {
            $spreadsheet->disconnectWorksheets();
        }
    }

    /**
     * Parse a logbook work_date from YYYY-MM-DD, Excel serial number, or Excel-reformatted M/D/YYYY.
     */
    private function parseLogbookDate(mixed $rawDate): ?string
    {
        if (is_int($rawDate) || is_float($rawDate) || (is_string($rawDate) && is_numeric(trim($rawDate)))) {
            $serial = (float) $rawDate;
            if ($serial >= 1 && $serial < 100000) {
                try {
                    return ExcelDate::excelToDateTimeObject($serial)->format('Y-m-d');
                } catch (\Throwable) {
                    return null;
                }
            }

            return null;
        }

        $trimmed = trim((string) $rawDate);
        if ($trimmed === '') {
            return null;
        }

        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $trimmed) === 1) {
            $parsed = CarbonImmutable::createFromFormat('!Y-m-d', $trimmed, 'Asia/Manila');

            return ($parsed !== false && $parsed->toDateString() === $trimmed) ? $trimmed : null;
        }

        // Accept M/D/YYYY (e.g., 12/7/2026) when Excel reformats dates in a saved CSV.
        if (preg_match('/^\d{1,2}\/\d{1,2}\/\d{4}$/', $trimmed) === 1) {
            $parsed = CarbonImmutable::createFromFormat('!n/j/Y', $trimmed, 'Asia/Manila');
            if ($parsed !== false && $parsed->format('n/j/Y') === ltrim(preg_replace('/\/0(\d)/', '/$1', $trimmed) ?? $trimmed, '0')) {
                return $parsed->toDateString();
            }
        }

        return null;
    }

    /**
     * Parse a logbook time value (Excel fractional day serial, 24-hour HH:MM[:SS], or 12-hour g:i[:s] A) in Asia/Manila.
     */
    private function parseLogbookTime(string $workDate, mixed $rawTime): ?CarbonImmutable
    {
        // Convert numeric Excel time serials (fractional day 0.0 <= x < 1.0, or datetime serial's fractional part).
        if (is_int($rawTime) || is_float($rawTime) || (is_string($rawTime) && is_numeric(trim($rawTime)))) {
            $numeric = (float) $rawTime;
            if ($numeric < 0) {
                return null;
            }

            $fraction = fmod($numeric, 1.0);
            $totalSeconds = (int) round($fraction * 86400);
            if ($totalSeconds >= 86400) {
                return null;
            }

            $hours = intdiv($totalSeconds, 3600);
            $minutes = intdiv($totalSeconds % 3600, 60);
            $seconds = $totalSeconds % 60;
            $formatted = sprintf('%02d:%02d:%02d', $hours, $minutes, $seconds);

            return CarbonImmutable::createFromFormat('Y-m-d H:i:s', "{$workDate} {$formatted}", 'Asia/Manila') ?: null;
        }

        $trimmed = trim((string) $rawTime);
        foreach (['H:i', 'H:i:s', 'g:i A', 'g:i a', 'h:i A', 'h:i a', 'g:i:s A', 'g:i:s a', 'h:i:s A', 'h:i:s a'] as $format) {
            try {
                $parsed = CarbonImmutable::createFromFormat("Y-m-d {$format}", "{$workDate} {$trimmed}", 'Asia/Manila');
                if ($parsed !== false && $parsed->toDateString() === $workDate) {
                    return $parsed;
                }
            } catch (\Throwable) {
                // Try next accepted time format.
            }
        }

        return null;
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
