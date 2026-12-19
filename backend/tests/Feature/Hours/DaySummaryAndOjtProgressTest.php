<?php

declare(strict_types=1);

use App\Enums\AccountStatus;
use App\Enums\AttendanceArrangement as AttendanceArrangementEnum;
use App\Enums\AttendanceSession;
use App\Enums\AttendanceStatus;
use App\Enums\HolidayType;
use App\Enums\OjtStatus;
use App\Enums\ScanMethod;
use App\Enums\ScanResultState;
use App\Enums\UserRole;
use App\Models\AttendanceDay;
use App\Models\AttendanceScan;
use App\Models\Holiday;
use App\Models\InternProfile;
use App\Models\QrCode;
use App\Models\User;
use App\Models\WorkSchedule;
use App\Services\Attendance\DaySummaryService;
use App\Services\Attendance\ScanService;
use App\Services\Hours\OjtProgressService;
use App\Services\InternService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

function setupHoursActors(int $requiredMinutes = 480): array
{
    $admin = User::factory()->create([
        'role' => UserRole::Admin,
        'account_status' => AccountStatus::Active,
    ]);

    $schedule = WorkSchedule::create([
        'name' => 'Standard DSWD',
        'effective_from' => '2026-01-01',
        'working_days' => '1,2,3,4,5',
        'morning_in_opens' => '07:00:00',
        'morning_in_late_after' => '08:00:00',
        'morning_out_opens' => '12:00:00',
        'afternoon_in_opens' => '13:00:00',
        'afternoon_in_late_after' => '13:00:00',
        'afternoon_out_opens' => '17:00:00',
        'day_closes' => '20:00:00',
        'grace_minutes' => 15,
        'required_minutes_per_day' => 480,
        'max_minutes_per_day' => 600,
        'created_by' => $admin->id,
    ]);

    $internUser = User::factory()->create([
        'name' => 'Maria Santos',
        'role' => UserRole::Intern,
        'account_status' => AccountStatus::Active,
    ]);

    $intern = InternProfile::factory()->create([
        'user_id' => $internUser->id,
        'intern_code' => 'OJT-2026-0101',
        'required_minutes' => $requiredMinutes,
        'start_date' => '2026-12-01',
        'approved_by' => $admin->id,
        'approved_at' => now(),
    ]);

    $qr = QrCode::create([
        'intern_profile_id' => $intern->id,
        'token' => bin2hex(random_bytes(32)),
        'issued_by' => $admin->id,
        'issued_at' => now(),
    ]);

    return [$admin, $schedule, $internUser, $intern, $qr];
}

it('recalculates daily minutes, status, and OJT completion across QR scans in one transaction', function (): void {
    [$admin, $schedule, $internUser, $intern, $qr] = setupHoursActors(requiredMinutes: 480);
    $scanService = app(ScanService::class);

    $r1 = $scanService->process($qr->token, $admin, CarbonImmutable::parse('2026-12-14 08:00:00', 'Asia/Manila'));
    $r2 = $scanService->process($qr->token, $admin, CarbonImmutable::parse('2026-12-14 12:00:00', 'Asia/Manila'));
    $r3 = $scanService->process($qr->token, $admin, CarbonImmutable::parse('2026-12-14 13:00:00', 'Asia/Manila'));
    $r4 = $scanService->process($qr->token, $admin, CarbonImmutable::parse('2026-12-14 17:00:00', 'Asia/Manila'));

    expect($r1->state)->toBe(ScanResultState::Success)
        ->and($r2->state)->toBe(ScanResultState::Success)
        ->and($r3->state)->toBe(ScanResultState::Success)
        ->and($r4->state)->toBe(ScanResultState::Success);

    $day = AttendanceDay::query()->where('intern_profile_id', $intern->id)->firstOrFail();
    $intern->refresh();

    expect($day->rendered_minutes)->toBe(480)
        ->and($day->status)->toBe(AttendanceStatus::Present)
        ->and($intern->ojt_status)->toBe(OjtStatus::Completed)
        ->and($intern->completed_at)->not->toBeNull();
});

it('rejects duplicate scans and never double-counts rendered minutes', function (): void {
    [$admin, $schedule, $internUser, $intern, $qr] = setupHoursActors(requiredMinutes: 960);
    $scanService = app(ScanService::class);

    $scanService->process($qr->token, $admin, CarbonImmutable::parse('2026-12-14 08:00:00', 'Asia/Manila'));
    $duplicate = $scanService->process($qr->token, $admin, CarbonImmutable::parse('2026-12-14 08:01:00', 'Asia/Manila'));
    $scanService->process($qr->token, $admin, CarbonImmutable::parse('2026-12-14 12:00:00', 'Asia/Manila'));

    $day = AttendanceDay::query()->where('intern_profile_id', $intern->id)->firstOrFail();

    expect($duplicate->state)->toBe(ScanResultState::Duplicate)
        ->and($day->rendered_minutes)->toBe(240)
        ->and($day->undertime_minutes)->toBe(0)
        ->and($day->status)->toBe(AttendanceStatus::HalfDay);
});

it('excludes non-crediting holidays from OJT progress while keeping raw rendered_minutes and crediting special working holidays', function (): void {
    [$admin, $schedule, $internUser, $intern, $qr] = setupHoursActors(requiredMinutes: 960);
    $scanService = app(ScanService::class);
    $ojtProgressService = app(OjtProgressService::class);

    // Day 1: Regular holiday (counts_toward_hours = false) with 480 rendered minutes.
    Holiday::create([
        'holiday_date' => '2026-12-14',
        'name' => 'Test Regular Holiday',
        'type' => HolidayType::Regular,
        'attendance_required' => false,
        'counts_toward_hours' => false,
        'created_by' => $admin->id,
    ]);

    foreach (['08:00:00', '12:00:00', '13:00:00', '17:00:00'] as $time) {
        $scanService->process($qr->token, $admin, CarbonImmutable::parse("2026-12-14 {$time}", 'Asia/Manila'));
    }

    // Day 2: Special working holiday (counts_toward_hours = true) with 480 rendered minutes.
    Holiday::create([
        'holiday_date' => '2026-12-15',
        'name' => 'Special Working Day',
        'type' => HolidayType::SpecialWorking,
        'attendance_required' => true,
        'counts_toward_hours' => true,
        'created_by' => $admin->id,
    ]);

    foreach (['08:00:00', '12:00:00', '13:00:00', '17:00:00'] as $time) {
        $scanService->process($qr->token, $admin, CarbonImmutable::parse("2026-12-15 {$time}", 'Asia/Manila'));
    }

    $day1 = AttendanceDay::query()->where('intern_profile_id', $intern->id)->whereDate('work_date', '2026-12-14')->firstOrFail();
    $day2 = AttendanceDay::query()->where('intern_profile_id', $intern->id)->whereDate('work_date', '2026-12-15')->firstOrFail();

    $progress = $ojtProgressService->recalculate($intern->fresh());

    expect($day1->rendered_minutes)->toBe(480)
        ->and($day2->rendered_minutes)->toBe(480)
        ->and($progress->completedMinutes)->toBe(480)
        ->and($progress->remainingMinutes)->toBe(480)
        ->and($progress->ojtStatus)->toBe(OjtStatus::Ongoing);
});

it('transitions OJT status from completed back to ongoing when a correction or holiday lowers hours', function (): void {
    [$admin, $schedule, $internUser, $intern, $qr] = setupHoursActors(requiredMinutes: 480);
    $scanService = app(ScanService::class);
    $daySummaryService = app(DaySummaryService::class);
    $ojtProgressService = app(OjtProgressService::class);

    foreach (['08:00:00', '12:00:00', '13:00:00', '17:00:00'] as $time) {
        $scanService->process($qr->token, $admin, CarbonImmutable::parse("2026-12-14 {$time}", 'Asia/Manila'));
    }

    $intern->refresh();
    expect($intern->ojt_status)->toBe(OjtStatus::Completed);

    // Append a correction moving afternoon_out earlier -> 420 minutes total.
    $day = AttendanceDay::query()->where('intern_profile_id', $intern->id)->firstOrFail();
    $afternoonOut = AttendanceScan::query()
        ->where('attendance_day_id', $day->id)
        ->where('scan_type', AttendanceSession::AfternoonOut)
        ->firstOrFail();

    AttendanceScan::create([
        'attendance_day_id' => $day->id,
        'scan_type' => AttendanceSession::AfternoonOut,
        'recorded_at' => CarbonImmutable::parse('2026-12-14 16:00:00', 'Asia/Manila')->utc(),
        'method' => ScanMethod::Correction,
        'is_late' => false,
        'recorded_by' => $admin->id,
        'corrects_scan_id' => $afternoonOut->id,
        'is_voided' => false,
        'reason' => 'Left early',
    ]);

    $progressAfterCorrection = $daySummaryService->recalculateWithProgress($day->fresh(), $intern);
    $intern->refresh();

    expect($day->fresh()->rendered_minutes)->toBe(420)
        ->and($progressAfterCorrection->ojtStatus)->toBe(OjtStatus::Ongoing)
        ->and($intern->ojt_status)->toBe(OjtStatus::Ongoing)
        ->and($intern->completed_at)->toBeNull();

    // Re-complete by adding a new day, then revoke via non-crediting holiday.
    foreach (['08:00:00', '12:00:00', '13:00:00', '17:00:00'] as $time) {
        $scanService->process($qr->token, $admin, CarbonImmutable::parse("2026-12-15 {$time}", 'Asia/Manila'));
    }
    expect($intern->fresh()->ojt_status)->toBe(OjtStatus::Completed);

    Holiday::create([
        'holiday_date' => '2026-12-15',
        'name' => 'Retroactive Suspension',
        'type' => HolidayType::OfficeSuspension,
        'attendance_required' => false,
        'counts_toward_hours' => false,
        'created_by' => $admin->id,
    ]);

    $progressAfterHoliday = $ojtProgressService->recalculate($intern->fresh());
    expect($progressAfterHoliday->completedMinutes)->toBe(420)
        ->and($progressAfterHoliday->ojtStatus)->toBe(OjtStatus::Ongoing)
        ->and($intern->fresh()->completed_at)->toBeNull();
});

it('sets status to absent and rendered_minutes to zero when all scans on a day are voided', function (): void {
    [$admin, $schedule, $internUser, $intern] = setupHoursActors(requiredMinutes: 480);
    $daySummaryService = app(DaySummaryService::class);

    $day = AttendanceDay::create([
        'intern_profile_id' => $intern->id,
        'work_date' => '2026-12-14',
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangementEnum::FullDay,
        'status' => AttendanceStatus::Incomplete,
        'rendered_minutes' => 0,
    ]);

    $in = AttendanceScan::create([
        'attendance_day_id' => $day->id,
        'scan_type' => AttendanceSession::MorningIn,
        'recorded_at' => CarbonImmutable::parse('2026-12-14 08:00:00', 'Asia/Manila')->utc(),
        'method' => ScanMethod::Manual,
        'is_late' => false,
        'recorded_by' => $admin->id,
        'is_voided' => false,
        'reason' => 'Manual entry',
    ]);

    AttendanceScan::create([
        'attendance_day_id' => $day->id,
        'scan_type' => AttendanceSession::MorningIn,
        'recorded_at' => CarbonImmutable::parse('2026-12-14 08:00:00', 'Asia/Manila')->utc(),
        'method' => ScanMethod::Correction,
        'is_late' => false,
        'recorded_by' => $admin->id,
        'corrects_scan_id' => $in->id,
        'is_voided' => true,
        'reason' => 'Erroneous entry',
    ]);

    $daySummaryService->recalculate($day);

    expect($day->fresh()->status)->toBe(AttendanceStatus::Absent)
        ->and($day->fresh()->rendered_minutes)->toBe(0);
});

it('recalculates ojt_status when admin updates required_hours via InternService', function (): void {
    [$admin, $schedule, $internUser, $intern, $qr] = setupHoursActors(requiredMinutes: 960);
    $scanService = app(ScanService::class);
    $internService = app(InternService::class);

    foreach (['08:00:00', '12:00:00', '13:00:00', '17:00:00'] as $time) {
        $scanService->process($qr->token, $admin, CarbonImmutable::parse("2026-12-14 {$time}", 'Asia/Manila'));
    }
    expect($intern->fresh()->ojt_status)->toBe(OjtStatus::Ongoing);

    $internService->update($internUser, ['required_hours' => 8, 'reason' => 'Credited prior hours'], $admin);
    expect($intern->fresh()->ojt_status)->toBe(OjtStatus::Completed);

    $internService->update($internUser, ['required_hours' => 20, 'reason' => 'Updated requirement'], $admin);
    expect($intern->fresh()->ojt_status)->toBe(OjtStatus::Ongoing)
        ->and($intern->fresh()->completed_at)->toBeNull();
});

it('marks a full day with less than required minutes as undertime with exact undertime_minutes and credits rendered hours', function (): void {
    [$admin, $schedule, $internUser, $intern, $qr] = setupHoursActors(requiredMinutes: 6000);
    $schedule->update([
        'morning_in_opens' => '07:00:00',
        'morning_in_late_after' => '08:00:00',
        'morning_out_opens' => '12:00:00',
        'afternoon_in_opens' => '12:45:00',
        'afternoon_start' => '13:00:00',
        'afternoon_in_late_after' => '13:15:00',
        'afternoon_out_opens' => '18:00:00',
        'day_closes' => '19:00:00',
        'grace_minutes' => 0,
        'required_minutes_per_day' => 600,
        'max_minutes_per_day' => 600,
    ]);
    $scanService = app(ScanService::class);

    // Scenario A: 7:00 AM–12:00 PM (5h) + 1:00 PM–5:55 PM (4h 55m) = 595m -> Undertime (5m).
    foreach (['07:00:00', '12:00:00', '13:00:00', '17:55:00'] as $time) {
        $scanService->process($qr->token, $admin, CarbonImmutable::parse("2026-12-14 {$time}", 'Asia/Manila'));
    }

    $dayA = AttendanceDay::query()->where('intern_profile_id', $intern->id)->whereDate('work_date', '2026-12-14')->firstOrFail();
    expect($dayA->rendered_minutes)->toBe(595)
        ->and($dayA->undertime_minutes)->toBe(5)
        ->and($dayA->status)->toBe(AttendanceStatus::Undertime);

    // Scenario B: 7:16 AM–12:00 PM (4h 44m) + 1:00 PM–6:00 PM (5h) = 584m -> Undertime (16m).
    foreach (['07:16:00', '12:00:00', '13:00:00', '18:00:00'] as $time) {
        $scanService->process($qr->token, $admin, CarbonImmutable::parse("2026-12-15 {$time}", 'Asia/Manila'));
    }

    $dayB = AttendanceDay::query()->where('intern_profile_id', $intern->id)->whereDate('work_date', '2026-12-15')->firstOrFail();
    expect($dayB->rendered_minutes)->toBe(584)
        ->and($dayB->undertime_minutes)->toBe(16)
        ->and($dayB->status)->toBe(AttendanceStatus::Undertime);

    // Scenario C: 8:10 AM (Late)–12:00 PM + 1:00 PM–6:00 PM = 530m -> main status Undertime (70m) with scan is_late preserved.
    foreach (['08:10:00', '12:00:00', '13:00:00', '18:00:00'] as $time) {
        $scanService->process($qr->token, $admin, CarbonImmutable::parse("2026-12-16 {$time}", 'Asia/Manila'));
    }

    $dayC = AttendanceDay::query()->with('scans')->where('intern_profile_id', $intern->id)->whereDate('work_date', '2026-12-16')->firstOrFail();
    expect($dayC->rendered_minutes)->toBe(530)
        ->and($dayC->undertime_minutes)->toBe(70)
        ->and($dayC->status)->toBe(AttendanceStatus::Undertime)
        ->and($dayC->effectiveScans()[AttendanceSession::MorningIn->value]->is_late)->toBeTrue();

    // Actual rendered minutes still count toward cumulative OJT progress.
    $progress = app(OjtProgressService::class)->recalculate($intern->fresh());
    expect($progress->completedMinutes)->toBe(595 + 584 + 530);
});

it('marks late with full required minutes as late, single complete block as half_day, and unclosed block as incomplete', function (): void {
    [$admin, $schedule, $internUser, $intern, $qr] = setupHoursActors(requiredMinutes: 6000);
    $scanService = app(ScanService::class);

    // Late arrival (08:30 on 480m schedule) who still renders 480m (08:30–12:00 = 210m + 13:00–17:30 = 270m) -> Late, 0 UT.
    foreach (['08:30:00', '12:00:00', '13:00:00', '17:30:00'] as $time) {
        $scanService->process($qr->token, $admin, CarbonImmutable::parse("2026-12-14 {$time}", 'Asia/Manila'));
    }
    $lateFullDay = AttendanceDay::query()->where('intern_profile_id', $intern->id)->whereDate('work_date', '2026-12-14')->firstOrFail();
    expect($lateFullDay->rendered_minutes)->toBe(480)
        ->and($lateFullDay->undertime_minutes)->toBe(0)
        ->and($lateFullDay->status)->toBe(AttendanceStatus::Late);

    // Afternoon-only scans (no AM scans) -> Half Day, 0 UT.
    foreach (['13:00:00', '17:00:00'] as $time) {
        $scanService->process($qr->token, $admin, CarbonImmutable::parse("2026-12-15 {$time}", 'Asia/Manila'));
    }
    $pmHalfDay = AttendanceDay::query()->where('intern_profile_id', $intern->id)->whereDate('work_date', '2026-12-15')->firstOrFail();
    expect($pmHalfDay->rendered_minutes)->toBe(240)
        ->and($pmHalfDay->undertime_minutes)->toBe(0)
        ->and($pmHalfDay->status)->toBe(AttendanceStatus::HalfDay);

    // Unclosed afternoon block (AM In + AM Out + PM In, missing PM Out) -> Incomplete, 0 UT.
    foreach (['08:00:00', '12:00:00', '13:00:00'] as $time) {
        $scanService->process($qr->token, $admin, CarbonImmutable::parse("2026-12-16 {$time}", 'Asia/Manila'));
    }
    $incompleteDay = AttendanceDay::query()->where('intern_profile_id', $intern->id)->whereDate('work_date', '2026-12-16')->firstOrFail();
    expect($incompleteDay->status)->toBe(AttendanceStatus::Incomplete)
        ->and($incompleteDay->undertime_minutes)->toBe(0);
});
