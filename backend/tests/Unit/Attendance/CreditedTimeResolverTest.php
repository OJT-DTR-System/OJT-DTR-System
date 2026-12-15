<?php

declare(strict_types=1);

use App\Enums\AttendanceSession;
use App\Enums\ScanMethod;
use App\Models\WorkSchedule;
use App\Services\Attendance\CreditedTimeResolver;
use Carbon\CarbonImmutable;

function makeCreditSchedule(array $overrides = []): WorkSchedule
{
    return new WorkSchedule(array_merge([
        'name' => 'Default 10h Mon-Thu',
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
    ], $overrides));
}

it('credits early morning_in at morning_in_opens and leaves on-time/late morning_in unchanged', function (): void {
    $resolver = new CreditedTimeResolver;
    $schedule = makeCreditSchedule();

    $early = $resolver->creditTimestamp(
        CarbonImmutable::parse('2026-12-14 06:00:00', 'Asia/Manila'),
        AttendanceSession::MorningIn,
        $schedule,
    );
    $exact = $resolver->creditTimestamp(
        CarbonImmutable::parse('2026-12-14 07:00:00', 'Asia/Manila'),
        AttendanceSession::MorningIn,
        $schedule,
    );
    $after = $resolver->creditTimestamp(
        CarbonImmutable::parse('2026-12-14 07:45:00', 'Asia/Manila'),
        AttendanceSession::MorningIn,
        $schedule,
    );

    expect($early->format('H:i:s'))->toBe('07:00:00')
        ->and($exact->format('H:i:s'))->toBe('07:00:00')
        ->and($after->format('H:i:s'))->toBe('07:45:00');
});

it('caps morning_out at morning_out_opens while preserving early morning_out', function (): void {
    $resolver = new CreditedTimeResolver;
    $schedule = makeCreditSchedule();

    $earlyOut = $resolver->creditTimestamp(
        CarbonImmutable::parse('2026-12-14 10:00:00', 'Asia/Manila'),
        AttendanceSession::MorningOut,
        $schedule,
    );
    $normalLunchOut = $resolver->creditTimestamp(
        CarbonImmutable::parse('2026-12-14 12:15:00', 'Asia/Manila'),
        AttendanceSession::MorningOut,
        $schedule,
    );
    $missedOut = $resolver->creditTimestamp(
        CarbonImmutable::parse('2026-12-14 13:15:00', 'Asia/Manila'),
        AttendanceSession::MorningOut,
        $schedule,
    );

    expect($earlyOut->format('H:i:s'))->toBe('10:00:00')
        ->and($normalLunchOut->format('H:i:s'))->toBe('12:00:00')
        ->and($missedOut->format('H:i:s'))->toBe('12:00:00');
});

it('credits early afternoon_in at afternoon_start and keeps actual time at/after afternoon_start', function (): void {
    $resolver = new CreditedTimeResolver;
    $schedule = makeCreditSchedule();

    $earlyPmIn = $resolver->creditTimestamp(
        CarbonImmutable::parse('2026-12-14 12:50:00', 'Asia/Manila'),
        AttendanceSession::AfternoonIn,
        $schedule,
    );
    $onTimePmIn = $resolver->creditTimestamp(
        CarbonImmutable::parse('2026-12-14 13:10:00', 'Asia/Manila'),
        AttendanceSession::AfternoonIn,
        $schedule,
    );
    $latePmIn = $resolver->creditTimestamp(
        CarbonImmutable::parse('2026-12-14 13:20:00', 'Asia/Manila'),
        AttendanceSession::AfternoonIn,
        $schedule,
    );

    expect($earlyPmIn->format('H:i:s'))->toBe('13:00:00')
        ->and($onTimePmIn->format('H:i:s'))->toBe('13:10:00')
        ->and($latePmIn->format('H:i:s'))->toBe('13:20:00');
});

it('identifies late morning_out QR scans strictly after morning_out_closes only', function (): void {
    $resolver = new CreditedTimeResolver;
    $schedule = makeCreditSchedule();

    expect($resolver->isLateOutTimestamp(CarbonImmutable::parse('2026-12-14 12:15:00', 'Asia/Manila'), AttendanceSession::MorningOut, $schedule))
        ->toBeFalse()
        ->and($resolver->isLateOutTimestamp(CarbonImmutable::parse('2026-12-14 12:20:00', 'Asia/Manila'), AttendanceSession::MorningOut, $schedule))
        ->toBeFalse()
        ->and($resolver->isLateOutTimestamp(CarbonImmutable::parse('2026-12-14 12:20:01', 'Asia/Manila'), AttendanceSession::MorningOut, $schedule))
        ->toBeTrue()
        ->and($resolver->isLateOutTimestamp(CarbonImmutable::parse('2026-12-14 13:15:00', 'Asia/Manila'), AttendanceSession::MorningOut, $schedule, ScanMethod::Correction))
        ->toBeFalse()
        ->and($resolver->isLateOutTimestamp(CarbonImmutable::parse('2026-12-14 13:15:00', 'Asia/Manila'), AttendanceSession::AfternoonIn, $schedule))
        ->toBeFalse();
});
