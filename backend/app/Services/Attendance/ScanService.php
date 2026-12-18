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
use App\Services\NotificationService;
use App\Services\Schedule\ScheduleService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

class ScanService
{
    /**
     * Minimum seconds to prevent accidental double-flash scans once an out window opens.
     */
    private const int INTER_SESSION_COOLDOWN_SECONDS = 5;

    /**
     * Minimum seconds required between Morning Out (lunch-out) and Afternoon In (lunch-in).
     */
    private const int MIN_LUNCH_BREAK_GAP_SECONDS = 120;

    public function __construct(
        private readonly ScheduleService $scheduleService,
        private readonly SessionResolver $sessionResolver,
        private readonly CreditedTimeResolver $creditedTimeResolver,
        private readonly LateCalculator $lateCalculator,
        private readonly DaySummaryService $daySummaryService,
        private readonly OjtProgressService $ojtProgressService,
        private readonly NotificationService $notificationService,
    ) {}

    /**
     * Validate a scanned QR token and record the resolved attendance action inside a locked transaction.
     */
    public function process(string $token, ?User $admin = null, ?CarbonImmutable $now = null): ScanResult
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
                photoUrl: $intern->photoUrl(),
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
                photoUrl: $intern->photoUrl(),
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
            if ($this->allRequiredRecorded($arrangement, $requiredSessions, $effectiveScans)) {
                return new ScanResult(
                    state: ScanResultState::Completed,
                    internName: $displayName,
                    internCode: $intern->intern_code,
                photoUrl: $intern->photoUrl(),
                    recordedAt: $manilaNow,
                    workDate: $workDate,
                );
            }

            // Determine next eligible session in sequence for current Manila time, schedule, arrangement, and scans.
            $session = $this->sessionResolver->resolve($manilaNow, $schedule, $arrangement, $effectiveScans);
            if ($session === null) {
                return new ScanResult(
                    state: ScanResultState::InvalidTime,
                    internName: $displayName,
                    internCode: $intern->intern_code,
                photoUrl: $intern->photoUrl(),
                    recordedAt: $manilaNow,
                    workDate: $workDate,
                );
            }

            // Enforce minimum cooldown after the preceding scan to block accidental double scans.
            $cooldownBlock = $this->blockedByRecentSession($manilaNow, $session, $schedule, $effectiveScans);
            if ($cooldownBlock !== null) {
                return new ScanResult(
                    state: ScanResultState::Duplicate,
                    internName: $displayName,
                    internCode: $intern->intern_code,
                photoUrl: $intern->photoUrl(),
                    session: $cooldownBlock['session'],
                    recordedAt: $manilaNow,
                    workDate: $workDate,
                    retryAfterSeconds: $cooldownBlock['retry_after_seconds'],
                );
            }

            // Reject duplicate scans for the same session.
            if (isset($effectiveScans[$session->value])) {
                return new ScanResult(
                    state: ScanResultState::Duplicate,
                    internName: $displayName,
                    internCode: $intern->intern_code,
                photoUrl: $intern->photoUrl(),
                    session: $session,
                    recordedAt: $manilaNow,
                    workDate: $workDate,
                );
            }

            $isLate = $this->lateCalculator->isLate($manilaNow, $schedule, $session);
            $creditedAt = $this->creditedTimeResolver->creditTimestamp($manilaNow, $session, $schedule);
            $isLateOutScan = false;
            [$warning, $flaggedForReview, $flagReason] = $this->evaluateScanFlag(
                $manilaNow,
                $session,
                $schedule,
                $effectiveScans,
            );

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
                    'recorded_by' => $admin?->id,
                    'is_voided' => false,
                ]);
            } catch (UniqueConstraintViolationException) {
                return new ScanResult(
                    state: ScanResultState::Duplicate,
                    internName: $displayName,
                    internCode: $intern->intern_code,
                photoUrl: $intern->photoUrl(),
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

            if ($flaggedForReview && $flagReason !== null) {
                $this->notificationService->notifyAdminsOfFlaggedScan(
                    intern: $lockedIntern,
                    internName: $displayName,
                    session: $session,
                    recordedAtManila: $manilaNow,
                    reason: $flagReason,
                );
            }

            return new ScanResult(
                state: ScanResultState::Success,
                internName: $displayName,
                internCode: $intern->intern_code,
                photoUrl: $intern->photoUrl(),
                session: $session,
                isLate: $isLate,
                recordedAt: $manilaNow,
                creditedAt: $creditedAt,
                isLateOutScan: $isLateOutScan,
                workDate: $workDate,
                scanId: $scan->id,
                warning: $warning,
                flaggedForReview: $flaggedForReview,
            );
        });
    }

    /**
     * Return today's active work schedule, recent non-voided QR scans, and authoritative server time.
     *
     * @return array{active_schedule: ?WorkSchedule, recent_scans: list<ScanResult>, server_time: CarbonImmutable}
     */
    public function bootstrap(int $limit = 30, ?CarbonImmutable $now = null): array
    {
        $manilaNow = ($now ?? CarbonImmutable::now('Asia/Manila'))->setTimezone('Asia/Manila');

        return [
            'active_schedule' => $this->scheduleService->resolveForDate($manilaNow->toDateString()),
            'recent_scans' => $this->recentToday($limit, $manilaNow),
            'server_time' => $manilaNow,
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
                'attendanceDay:id,intern_profile_id,work_date,work_schedule_id',
                'attendanceDay.workSchedule',
                'attendanceDay.internProfile:id,user_id,first_name,last_name,intern_code,photo_path',
                'attendanceDay.internProfile.user:id,name,email',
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
            $schedule = $scan->attendanceDay?->workSchedule;
            $displayName = trim(implode(' ', array_filter([$intern?->first_name, $intern?->last_name])));
            if ($displayName === '') {
                $displayName = $intern?->user?->name ?? 'Unknown Intern';
            }

            $recordedAt = CarbonImmutable::instance($scan->recorded_at)->setTimezone('Asia/Manila');
            $creditedAt = $schedule !== null
                ? $this->creditedTimeResolver->credit($scan, $schedule)
                : $recordedAt;
            $isLateOutScan = $schedule !== null
                && $this->creditedTimeResolver->isLateOutScan($scan, $schedule);

            return new ScanResult(
                state: ScanResultState::Success,
                internName: $displayName,
                internEmail: $intern?->user?->email,
                internCode: $intern?->intern_code,
                photoUrl: $intern?->photoUrl(),
                session: $scan->scan_type,
                isLate: $scan->is_late,
                recordedAt: $recordedAt,
                creditedAt: $creditedAt,
                isLateOutScan: $isLateOutScan,
                workDate: $workDate,
                scanId: $scan->id,
            );
        })->all();
    }

    /**
     * Return the preceding already-recorded session and remaining wait seconds if the elapsed
     * time since it is shorter than the allowed cooldown, or null when the scan may proceed.
     *
     * Uses min_scan_gap_minutes for early In -> Out before the scheduled out window opens,
     * drops to the 5-second camera-bounce cooldown once the out window opens,
     * and enforces the 2-minute minimum lunch break gap for AM Out -> PM In.
     *
     * @param  array<string, AttendanceScan>  $effectiveScans
     * @return ?array{session: AttendanceSession, retry_after_seconds: int}
     */
    private function blockedByRecentSession(
        CarbonImmutable $manilaNow,
        AttendanceSession $nextSession,
        WorkSchedule $schedule,
        array $effectiveScans,
    ): ?array {
        $inToOutGapSeconds = max(0, (int) ($schedule->min_scan_gap_minutes ?? 10)) * 60;
        $outWindowCooldown = min($inToOutGapSeconds, self::INTER_SESSION_COOLDOWN_SECONDS);
        $date = $manilaNow->toDateString();

        [$previousSession, $minGapSeconds] = match ($nextSession) {
            AttendanceSession::MorningOut => [
                AttendanceSession::MorningIn,
                $manilaNow->greaterThanOrEqualTo(CarbonImmutable::parse("{$date} {$schedule->morning_out_opens}", 'Asia/Manila'))
                    ? $outWindowCooldown
                    : $inToOutGapSeconds,
            ],
            AttendanceSession::AfternoonOut => [
                AttendanceSession::AfternoonIn,
                $manilaNow->greaterThanOrEqualTo(CarbonImmutable::parse("{$date} {$schedule->afternoon_out_opens}", 'Asia/Manila'))
                    ? $outWindowCooldown
                    : $inToOutGapSeconds,
            ],
            AttendanceSession::AfternoonIn => [AttendanceSession::MorningOut, self::MIN_LUNCH_BREAK_GAP_SECONDS],
            AttendanceSession::MorningIn => [null, 0],
        };

        if ($previousSession === null || ! isset($effectiveScans[$previousSession->value])) {
            return null;
        }

        $previousRecordedAt = CarbonImmutable::instance($effectiveScans[$previousSession->value]->recorded_at);
        $elapsedSeconds = $manilaNow->getTimestamp() - $previousRecordedAt->getTimestamp();

        if ($elapsedSeconds >= $minGapSeconds) {
            return null;
        }

        return [
            'session' => $previousSession,
            'retry_after_seconds' => max(1, $minGapSeconds - $elapsedSeconds),
        ];
    }

    /**
     * Evaluate whether a successful scan warrants a kiosk warning and admin review flag (TC-62, TC-64).
     *
     * @param  array<string, AttendanceScan>  $effectiveScans
     * @return array{0: ?string, 1: bool, 2: ?string}
     */
    private function evaluateScanFlag(
        CarbonImmutable $manilaNow,
        AttendanceSession $session,
        WorkSchedule $schedule,
        array $effectiveScans,
    ): array {
        $lunchStart = CarbonImmutable::parse("{$manilaNow->toDateString()} {$schedule->morning_out_opens}", 'Asia/Manila');

        // TC-62 (before 12:00 PM): first scan within 60 minutes before lunch warns intern and flags admin.
        if (
            $session === AttendanceSession::MorningIn
            && $manilaNow->greaterThanOrEqualTo($lunchStart->subHour())
        ) {
            return [
                'Recorded as Morning Time-In. Scan again for Morning Out to credit hours, or request an Admin DTR correction if you missed your earlier Time-In.',
                true,
                'Late Morning Time-In near lunch window',
            ];
        }

        // TC-62 / TC-56 (at/after 12:00 PM with no morning scans): recorded as Afternoon In with warning & admin flag.
        if (
            $session === AttendanceSession::AfternoonIn
            && ! isset($effectiveScans[AttendanceSession::MorningIn->value])
            && ! isset($effectiveScans[AttendanceSession::MorningOut->value])
        ) {
            return [
                'No Morning Time-In found. Recorded as Afternoon Time-In — request an Admin DTR correction for your missed morning.',
                true,
                'Afternoon Time-In recorded with no Morning attendance',
            ];
        }

        // TC-64: allow early Morning Out past cooldown, but flag scans more than 30 minutes before lunch for admin review.
        if (
            $session === AttendanceSession::MorningOut
            && $manilaNow->lessThan($lunchStart->subMinutes(30))
        ) {
            return [
                'Early Morning Time-Out recorded and flagged for Admin review.',
                true,
                'Early Morning Time-Out before scheduled lunch window',
            ];
        }

        return [null, false, null];
    }

    /**
     * Check whether every required session for the arrangement has an effective scan.
     *
     * For a Full Day intern absent all morning, recording both Afternoon In and Afternoon Out
     * also completes the day.
     *
     * @param  list<AttendanceSession>  $requiredSessions
     * @param  array<string, AttendanceScan>  $effectiveScans
     */
    private function allRequiredRecorded(
        AttendanceArrangementEnum $arrangement,
        array $requiredSessions,
        array $effectiveScans,
    ): bool {
        if (
            $arrangement === AttendanceArrangementEnum::FullDay
            && ! isset($effectiveScans[AttendanceSession::MorningIn->value])
            && ! isset($effectiveScans[AttendanceSession::MorningOut->value])
            && isset($effectiveScans[AttendanceSession::AfternoonIn->value])
            && isset($effectiveScans[AttendanceSession::AfternoonOut->value])
        ) {
            return true;
        }

        foreach ($requiredSessions as $required) {
            if (! isset($effectiveScans[$required->value])) {
                return false;
            }
        }

        return true;
    }
}
