<?php

declare(strict_types=1);

namespace App\Services\Attendance;

use App\Enums\AccountStatus;
use App\Enums\AttendanceArrangement as AttendanceArrangementEnum;
use App\Enums\AttendanceSession;
use App\Enums\AttendanceStatus;
use App\Enums\ScanMethod;
use App\Enums\ScanResultState;
use App\Models\AttendanceArrangement;
use App\Models\AttendanceDay;
use App\Models\AttendanceScan;
use App\Models\InternProfile;
use App\Models\QrCode;
use App\Models\User;
use App\Models\WorkSchedule;
use App\Services\Hours\OjtProgressService;
use App\Services\Schedule\ScheduleService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

class ScanService
{
    public function __construct(
        private readonly ScheduleService $scheduleService,
        private readonly SessionResolver $sessionResolver,
        private readonly LateCalculator $lateCalculator,
        private readonly DaySummaryService $daySummaryService,
        private readonly OjtProgressService $ojtProgressService,
    ) {}

    /**
     * Validate a scanned QR token and record the resolved attendance action inside a locked transaction.
     */
    public function process(string $token, User $admin, ?CarbonImmutable $now = null): ScanResult
    {
        $manilaNow = ($now ?? CarbonImmutable::now('Asia/Manila'))->setTimezone('Asia/Manila');
        $utcNow = $manilaNow->utc();
        $workDate = $manilaNow->toDateString();
        $nextWorkDate = $manilaNow->addDay()->toDateString();

        $trimmedToken = trim($token);
        if ($trimmedToken === '') {
            return new ScanResult(state: ScanResultState::InvalidQr, recordedAt: $manilaNow, workDate: $workDate);
        }

        // Resolve QR token to an active (non-revoked) QR record and its intern account.
        $qrCode = QrCode::query()
            ->with('internProfile.user')
            ->where('token', $trimmedToken)
            ->first();

        if ($qrCode === null || ! $qrCode->isActive()) {
            return new ScanResult(state: ScanResultState::InvalidQr, recordedAt: $manilaNow, workDate: $workDate);
        }

        $intern = $qrCode->internProfile;
        $internUser = $intern?->user;

        if ($intern === null || $internUser === null) {
            return new ScanResult(state: ScanResultState::InvalidQr, recordedAt: $manilaNow, workDate: $workDate);
        }

        // Format compact kiosk display name using first and last name only (omit middle name).
        $displayName = trim(implode(' ', array_filter([$intern->first_name, $intern->last_name])));
        if ($displayName === '') {
            $displayName = $internUser->name;
        }

        // Reject interns whose account is Pending, Rejected, or Disabled.
        if ($internUser->account_status !== AccountStatus::Active) {
            return new ScanResult(
                state: ScanResultState::NotApproved,
                internName: $displayName,
                internCode: $intern->intern_code,
                recordedAt: $manilaNow,
                workDate: $workDate,
            );
        }

        // Resolve the effective schedule version for the Asia/Manila work date.
        $schedule = $this->scheduleService->resolveForDate($workDate);
        if ($schedule === null) {
            return new ScanResult(
                state: ScanResultState::InvalidTime,
                internName: $displayName,
                internCode: $intern->intern_code,
                recordedAt: $manilaNow,
                workDate: $workDate,
            );
        }

        // Resolve per-date attendance arrangement override using index-friendly date bounds; default to Full Day.
        $arrangementRecord = AttendanceArrangement::query()
            ->where('intern_profile_id', $intern->id)
            ->where('work_date', '>=', $workDate)
            ->where('work_date', '<', $nextWorkDate)
            ->first();

        $arrangement = $arrangementRecord?->arrangement ?? AttendanceArrangementEnum::FullDay;
        $requiredSessions = AttendanceSession::requiredForArrangement($arrangement);

        return DB::transaction(function () use (
            $intern,
            $displayName,
            $qrCode,
            $admin,
            $schedule,
            $arrangement,
            $requiredSessions,
            $manilaNow,
            $utcNow,
            $workDate,
            $nextWorkDate,
        ): ScanResult {
            // Lock the intern profile row to serialize concurrent scans for the same intern.
            $lockedIntern = InternProfile::query()->whereKey($intern->id)->lockForUpdate()->firstOrFail();

            $day = AttendanceDay::query()
                ->with(['scans' => fn ($query) => $query->orderBy('id')])
                ->where('intern_profile_id', $intern->id)
                ->where('work_date', '>=', $workDate)
                ->where('work_date', '<', $nextWorkDate)
                ->first();

            $effectiveScans = $day !== null ? $day->effectiveScans() : [];

            // Check whether all required sessions for today's arrangement are already complete.
            if ($this->allRequiredRecorded($requiredSessions, $effectiveScans)) {
                return new ScanResult(
                    state: ScanResultState::Completed,
                    internName: $displayName,
                    internCode: $intern->intern_code,
                    recordedAt: $manilaNow,
                    workDate: $workDate,
                );
            }

            // Determine eligible session for current Manila time, schedule, and arrangement.
            $session = $this->sessionResolver->resolve($manilaNow, $schedule, $arrangement);
            if ($session === null) {
                return new ScanResult(
                    state: ScanResultState::InvalidTime,
                    internName: $displayName,
                    internCode: $intern->intern_code,
                    recordedAt: $manilaNow,
                    workDate: $workDate,
                );
            }

            // Reject duplicate scans for the same session.
            if (isset($effectiveScans[$session->value])) {
                return new ScanResult(
                    state: ScanResultState::Duplicate,
                    internName: $displayName,
                    internCode: $intern->intern_code,
                    session: $session,
                    recordedAt: $manilaNow,
                    workDate: $workDate,
                );
            }

            $isLate = $this->lateCalculator->isLate($manilaNow, $schedule, $session);

            if ($day === null) {
                $day = AttendanceDay::create([
                    'intern_profile_id' => $intern->id,
                    'work_date' => $workDate,
                    'work_schedule_id' => $schedule->id,
                    'arrangement' => $arrangement,
                    'status' => AttendanceStatus::Incomplete,
                    'rendered_minutes' => 0,
                ]);
                $day->setRelation('scans', new EloquentCollection);
            }

            try {
                $scan = AttendanceScan::create([
                    'attendance_day_id' => $day->id,
                    'scan_type' => $session,
                    'recorded_at' => $utcNow,
                    'method' => ScanMethod::Qr,
                    'is_late' => $isLate,
                    'qr_code_id' => $qrCode->id,
                    'recorded_by' => $admin->id,
                    'is_voided' => false,
                ]);
            } catch (UniqueConstraintViolationException) {
                return new ScanResult(
                    state: ScanResultState::Duplicate,
                    internName: $displayName,
                    internCode: $intern->intern_code,
                    session: $session,
                    recordedAt: $manilaNow,
                    workDate: $workDate,
                );
            }

            // Recalculate daily rendered minutes, status, and cumulative OJT progress inside the transaction.
            $day->scans->push($scan);
            $day->setRelation('workSchedule', $schedule);
            $this->daySummaryService->recalculate($day);
            $this->ojtProgressService->recalculate($lockedIntern, $manilaNow);

            return new ScanResult(
                state: ScanResultState::Success,
                internName: $displayName,
                internCode: $intern->intern_code,
                session: $session,
                isLate: $isLate,
                recordedAt: $manilaNow,
                workDate: $workDate,
                scanId: $scan->id,
            );
        });
    }

    /**
     * Return today's active work schedule and recent non-voided QR scans in one bootstrap payload.
     *
     * @return array{active_schedule: ?WorkSchedule, recent_scans: list<ScanResult>}
     */
    public function bootstrap(int $limit = 30, ?CarbonImmutable $now = null): array
    {
        $manilaNow = ($now ?? CarbonImmutable::now('Asia/Manila'))->setTimezone('Asia/Manila');

        return [
            'active_schedule' => $this->scheduleService->resolveForDate($manilaNow->toDateString()),
            'recent_scans' => $this->recentToday($limit, $manilaNow),
        ];
    }

    /**
     * Return today's non-voided QR scans (Asia/Manila) newest-first for the scanner log panel.
     *
     * @return list<ScanResult>
     */
    public function recentToday(int $limit = 30, ?CarbonImmutable $now = null): array
    {
        $manilaNow = ($now ?? CarbonImmutable::now('Asia/Manila'))->setTimezone('Asia/Manila');
        $workDate = $manilaNow->toDateString();
        $nextWorkDate = $manilaNow->addDay()->toDateString();

        // Direct join with index-friendly date bounds and narrowed eager loads avoids MySQL DATE() index bypass.
        $scans = AttendanceScan::query()
            ->select('attendance_scans.*')
            ->join('attendance_days', 'attendance_days.id', '=', 'attendance_scans.attendance_day_id')
            ->with([
                'attendanceDay:id,intern_profile_id,work_date',
                'attendanceDay.internProfile:id,user_id,first_name,last_name,intern_code',
                'attendanceDay.internProfile.user:id,name',
            ])
            ->where('attendance_scans.method', ScanMethod::Qr)
            ->where('attendance_scans.is_voided', false)
            ->where('attendance_days.work_date', '>=', $workDate)
            ->where('attendance_days.work_date', '<', $nextWorkDate)
            ->orderByDesc('attendance_scans.recorded_at')
            ->orderByDesc('attendance_scans.id')
            ->limit($limit)
            ->get();

        return $scans->map(function (AttendanceScan $scan) use ($workDate): ScanResult {
            $intern = $scan->attendanceDay?->internProfile;
            $displayName = trim(implode(' ', array_filter([$intern?->first_name, $intern?->last_name])));
            if ($displayName === '') {
                $displayName = $intern?->user?->name ?? 'Unknown Intern';
            }

            return new ScanResult(
                state: ScanResultState::Success,
                internName: $displayName,
                internCode: $intern?->intern_code,
                session: $scan->scan_type,
                isLate: $scan->is_late,
                recordedAt: CarbonImmutable::instance($scan->recorded_at)->setTimezone('Asia/Manila'),
                workDate: $workDate,
                scanId: $scan->id,
            );
        })->all();
    }

    /**
     * Check whether every required session for the arrangement has an effective scan.
     *
     * @param  list<AttendanceSession>  $requiredSessions
     * @param  array<string, AttendanceScan>  $effectiveScans
     */
    private function allRequiredRecorded(array $requiredSessions, array $effectiveScans): bool
    {
        foreach ($requiredSessions as $required) {
            if (! isset($effectiveScans[$required->value])) {
                return false;
            }
        }

        return true;
    }
}
