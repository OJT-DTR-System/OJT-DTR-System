<?php

declare(strict_types=1);

use App\Enums\AttendanceArrangement;
use App\Enums\AttendanceSession;
use App\Enums\ScanMethod;
use App\Models\AttendanceScan;
use App\Models\WorkSchedule;
use App\Services\Hours\RenderedHoursCalculator;
use Carbon\CarbonImmutable;
use Tests\TestCase;

uses(TestCase::class);

function makeHoursSchedule(?int $maxMinutesPerDay = 600): WorkSchedule
{
    return new WorkSchedule([
        'name' => 'Standard DSWD',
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
        'max_minutes_per_day' => $maxMinutesPerDay,
    ]);
}

function makeScan(
    AttendanceSession $session,
    string $manilaDateTime,
    ?int $id = null,
    ?int $correctsScanId = null,
    bool $isVoided = false,
): AttendanceScan {
    $scan = new AttendanceScan([
        'scan_type' => $session,
        'recorded_at' => CarbonImmutable::parse($manilaDateTime, 'Asia/Manila')->utc(),
        'method' => ScanMethod::Qr,
        'is_late' => false,
        'is_voided' => $isVoided,
        'corrects_scan_id' => $correctsScanId,
    ]);

    if ($id !== null) {
        $scan->id = $id;
    }

    return $scan;
}

it('calculates a normal full day while excluding the lunch break', function (): void {
    $calculator = new RenderedHoursCalculator;
    $schedule = makeHoursSchedule();

    $scans = [
        makeScan(AttendanceSession::MorningIn, '2026-12-14 08:00:00', 1),
        makeScan(AttendanceSession::MorningOut, '2026-12-14 12:00:00', 2),
        makeScan(AttendanceSession::AfternoonIn, '2026-12-14 13:00:00', 3),
        makeScan(AttendanceSession::AfternoonOut, '2026-12-14 17:00:00', 4),
    ];

    expect($calculator->calculate($scans, $schedule, AttendanceArrangement::FullDay))->toBe(480);
});

it('credits late arrival flex make-up minutes worked later in the day', function (): void {
    $calculator = new RenderedHoursCalculator;
    $schedule = makeHoursSchedule();

    $scans = [
        makeScan(AttendanceSession::MorningIn, '2026-12-14 08:20:00', 1),
        makeScan(AttendanceSession::MorningOut, '2026-12-14 12:00:00', 2),
        makeScan(AttendanceSession::AfternoonIn, '2026-12-14 13:00:00', 3),
        makeScan(AttendanceSession::AfternoonOut, '2026-12-14 17:20:00', 4),
    ];

    expect($calculator->calculate($scans, $schedule, AttendanceArrangement::FullDay))->toBe(480);
});

it('applies D3 daily cap when max_minutes_per_day is set and leaves uncapped when null', function (): void {
    $calculator = new RenderedHoursCalculator;

    $scans = [
        makeScan(AttendanceSession::MorningIn, '2026-12-14 07:00:00', 1),
        makeScan(AttendanceSession::MorningOut, '2026-12-14 12:00:00', 2),
        makeScan(AttendanceSession::AfternoonIn, '2026-12-14 13:00:00', 3),
        makeScan(AttendanceSession::AfternoonOut, '2026-12-14 19:30:00', 4),
    ];

    expect($calculator->calculate($scans, makeHoursSchedule(600), AttendanceArrangement::FullDay))->toBe(600)
        ->and($calculator->calculate($scans, makeHoursSchedule(null), AttendanceArrangement::FullDay))->toBe(690);
});

it('respects half-day arrangements and ignores non-applicable half-day blocks', function (): void {
    $calculator = new RenderedHoursCalculator;
    $schedule = makeHoursSchedule();

    $scans = [
        makeScan(AttendanceSession::MorningIn, '2026-12-14 08:00:00', 1),
        makeScan(AttendanceSession::MorningOut, '2026-12-14 12:00:00', 2),
        makeScan(AttendanceSession::AfternoonIn, '2026-12-14 13:00:00', 3),
        makeScan(AttendanceSession::AfternoonOut, '2026-12-14 17:00:00', 4),
    ];

    expect($calculator->calculate($scans, $schedule, AttendanceArrangement::MorningOnly))->toBe(240)
        ->and($calculator->calculate($scans, $schedule, AttendanceArrangement::AfternoonOnly))->toBe(240);
});

it('never bridges across lunch when pairs are incomplete', function (): void {
    $calculator = new RenderedHoursCalculator;
    $schedule = makeHoursSchedule();

    $unpairedAcrossLunch = [
        makeScan(AttendanceSession::MorningIn, '2026-12-14 08:00:00', 1),
        makeScan(AttendanceSession::AfternoonOut, '2026-12-14 17:00:00', 2),
    ];

    $missingAfternoonOut = [
        makeScan(AttendanceSession::MorningIn, '2026-12-14 08:00:00', 1),
        makeScan(AttendanceSession::MorningOut, '2026-12-14 12:00:00', 2),
        makeScan(AttendanceSession::AfternoonIn, '2026-12-14 13:00:00', 3),
    ];

    expect($calculator->calculate($unpairedAcrossLunch, $schedule, AttendanceArrangement::FullDay))->toBe(0)
        ->and($calculator->calculate($missingAfternoonOut, $schedule, AttendanceArrangement::FullDay))->toBe(240);
});

it('follows multi-step correction chains and excludes voided scans', function (): void {
    $calculator = new RenderedHoursCalculator;
    $schedule = makeHoursSchedule();

    $scans = [
        makeScan(AttendanceSession::MorningIn, '2026-12-14 08:00:00', 1),
        makeScan(AttendanceSession::MorningOut, '2026-12-14 12:00:00', 2),
        // MorningIn corrected twice: 08:00 -> 08:30 -> 09:00 (180 min morning).
        makeScan(AttendanceSession::MorningIn, '2026-12-14 08:30:00', 3, correctsScanId: 1),
        makeScan(AttendanceSession::MorningIn, '2026-12-14 09:00:00', 4, correctsScanId: 3),
        // Afternoon block voided at end of chain -> contributes 0.
        makeScan(AttendanceSession::AfternoonIn, '2026-12-14 13:00:00', 5),
        makeScan(AttendanceSession::AfternoonOut, '2026-12-14 17:00:00', 6),
        makeScan(AttendanceSession::AfternoonOut, '2026-12-14 17:00:00', 7, correctsScanId: 6, isVoided: true),
    ];

    expect($calculator->calculate($scans, $schedule, AttendanceArrangement::FullDay))->toBe(180);
});

it('prevents double counting when duplicate session scans are present', function (): void {
    $calculator = new RenderedHoursCalculator;
    $schedule = makeHoursSchedule();

    $scans = [
        makeScan(AttendanceSession::MorningIn, '2026-12-14 08:00:00', 1),
        makeScan(AttendanceSession::MorningIn, '2026-12-14 08:05:00', 2),
        makeScan(AttendanceSession::MorningOut, '2026-12-14 12:00:00', 3),
        makeScan(AttendanceSession::AfternoonIn, '2026-12-14 13:00:00', 4),
        makeScan(AttendanceSession::AfternoonOut, '2026-12-14 17:00:00', 5),
        makeScan(AttendanceSession::AfternoonOut, '2026-12-14 18:00:00', 6),
    ];

    expect($calculator->calculate($scans, $schedule, AttendanceArrangement::FullDay))->toBe(480);
});

it('calculates hours using credited start and cutoff times (6:15 AM -> 7:00 AM, 1:10 PM AM Out -> 12:00 PM, 12:50 PM PM In -> 1:00 PM)', function (): void {
    $calculator = new RenderedHoursCalculator;
    $schedule = new WorkSchedule([
        'name' => 'Default 10h',
        'working_days' => '1,2,3,4',
        'morning_in_opens' => '07:00:00',
        'morning_in_late_after' => '08:00:00',
        'morning_out_opens' => '12:00:00',
        'morning_out_closes' => '12:20:00',
        'afternoon_in_opens' => '12:45:00',
        'afternoon_start' => '13:00:00',
        'afternoon_in_late_after' => '13:15:00',
        'afternoon_out_opens' => '18:00:00',
        'day_closes' => '19:00:00',
        'grace_minutes' => 0,
        'min_scan_gap_minutes' => 10,
        'required_minutes_per_day' => 600,
        'max_minutes_per_day' => 600,
    ]);

    // Early AM In (6:15 -> 7:00), late AM Out (12:15 -> 12:00), early PM In (12:50 -> 1:00), PM Out (6:00) = 10h (600m).
    $earlyNormal = [
        makeScan(AttendanceSession::MorningIn, '2026-12-14 06:15:00', 1),
        makeScan(AttendanceSession::MorningOut, '2026-12-14 12:15:00', 2),
        makeScan(AttendanceSession::AfternoonIn, '2026-12-14 12:50:00', 3),
        makeScan(AttendanceSession::AfternoonOut, '2026-12-14 18:00:00', 4),
    ];

    // Forgot AM Out, scanned at 1:10 PM (credited 12:00 -> 5h) + PM In 1:10 PM to 6:00 PM (4h50m = 290m) = 590m.
    $forgotAmOut = [
        makeScan(AttendanceSession::MorningIn, '2026-12-14 07:00:00', 1),
        makeScan(AttendanceSession::MorningOut, '2026-12-14 13:10:00', 2),
        makeScan(AttendanceSession::AfternoonIn, '2026-12-14 13:10:00', 3),
        makeScan(AttendanceSession::AfternoonOut, '2026-12-14 18:00:00', 4),
    ];

    expect($calculator->calculate($earlyNormal, $schedule, AttendanceArrangement::FullDay))->toBe(600)
        ->and($calculator->calculate($forgotAmOut, $schedule, AttendanceArrangement::FullDay))->toBe(590);
});

it('computes duration at minute resolution so non-zero scan seconds match displayed DTR times', function (): void {
    $calculator = new RenderedHoursCalculator;
    $schedule = makeHoursSchedule();

    // 10:25:31 AM -> 12:01:35 PM (credited 12:00:00 PM) + unpaired 01:01:10 PM = 95 minutes (1h 35m), not 94m.
    $partialWithSeconds = [
        makeScan(AttendanceSession::MorningIn, '2026-12-14 10:25:31', 1),
        makeScan(AttendanceSession::MorningOut, '2026-12-14 12:01:35', 2),
        makeScan(AttendanceSession::AfternoonIn, '2026-12-14 13:01:10', 3),
    ];

    // 08:00:45 AM -> 12:00:10 PM (credited 12:00:00 PM) = 240 minutes (4h), not 239m.
    $onTimeWithSeconds = [
        makeScan(AttendanceSession::MorningIn, '2026-12-14 08:00:45', 1),
        makeScan(AttendanceSession::MorningOut, '2026-12-14 12:00:10', 2),
    ];

    expect($calculator->calculate($partialWithSeconds, $schedule, AttendanceArrangement::FullDay))->toBe(95)
        ->and($calculator->calculate($onTimeWithSeconds, $schedule, AttendanceArrangement::FullDay))->toBe(240);
});
