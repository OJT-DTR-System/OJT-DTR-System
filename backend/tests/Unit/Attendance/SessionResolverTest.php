<?php

declare(strict_types=1);

use App\Enums\AttendanceArrangement;
use App\Enums\AttendanceSession;
use App\Models\WorkSchedule;
use App\Services\Attendance\SessionResolver;
use Carbon\CarbonImmutable;

function makeSchedule(array $overrides = []): WorkSchedule
{
    return new WorkSchedule(array_merge([
        'name' => 'Compressed 10h Mon-Thu',
        'working_days' => '1,2,3,4',
        'morning_in_opens' => '07:00:00',
        'morning_in_late_after' => '08:00:00',
        'morning_out_opens' => '12:00:00',
        'morning_out_closes' => '12:20:00',
        'afternoon_in_opens' => '12:55:00',
        'afternoon_in_late_after' => '13:00:00',
        'afternoon_out_opens' => '17:00:00',
        'day_closes' => '20:00:00',
        'grace_minutes' => 15,
        'required_minutes_per_day' => 600,
        'max_minutes_per_day' => 600,
    ], $overrides));
}

it('resolves all four sessions on a normal full working day', function (): void {
    $resolver = new SessionResolver;
    $schedule = makeSchedule();

    // 2026-12-14 is a Monday (ISO weekday 1).
    expect($resolver->resolve(CarbonImmutable::parse('2026-12-14 07:00:00', 'Asia/Manila'), $schedule))
        ->toBe(AttendanceSession::MorningIn)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 08:30:00', 'Asia/Manila'), $schedule))
        ->toBe(AttendanceSession::MorningIn)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 12:00:00', 'Asia/Manila'), $schedule))
        ->toBe(AttendanceSession::MorningOut)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 13:00:00', 'Asia/Manila'), $schedule))
        ->toBe(AttendanceSession::AfternoonIn)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 17:00:00', 'Asia/Manila'), $schedule))
        ->toBe(AttendanceSession::AfternoonOut)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 20:00:00', 'Asia/Manila'), $schedule))
        ->toBe(AttendanceSession::AfternoonOut);
});

it('returns null before first session, during lunch break, and after day closes', function (): void {
    $resolver = new SessionResolver;
    $schedule = makeSchedule();

    expect($resolver->resolve(CarbonImmutable::parse('2026-12-14 06:59:59', 'Asia/Manila'), $schedule))
        ->toBeNull()
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 12:19:59', 'Asia/Manila'), $schedule))
        ->toBe(AttendanceSession::MorningOut)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 12:20:00', 'Asia/Manila'), $schedule))
        ->toBeNull()
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 12:54:59', 'Asia/Manila'), $schedule))
        ->toBeNull()
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 12:55:00', 'Asia/Manila'), $schedule))
        ->toBe(AttendanceSession::AfternoonIn)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 20:00:01', 'Asia/Manila'), $schedule))
        ->toBeNull();
});

it('returns null on a non-working day', function (): void {
    $resolver = new SessionResolver;
    $schedule = makeSchedule(['working_days' => '1,2,3,4']);

    // 2026-12-18 is a Friday (ISO weekday 5).
    expect($resolver->resolve(CarbonImmutable::parse('2026-12-18 07:30:00', 'Asia/Manila'), $schedule))
        ->toBeNull();
});

it('respects morning-only and afternoon-only arrangements', function (): void {
    $resolver = new SessionResolver;
    $schedule = makeSchedule();

    expect($resolver->resolve(CarbonImmutable::parse('2026-12-14 07:30:00', 'Asia/Manila'), $schedule, AttendanceArrangement::MorningOnly))
        ->toBe(AttendanceSession::MorningIn)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 12:05:00', 'Asia/Manila'), $schedule, AttendanceArrangement::MorningOnly))
        ->toBe(AttendanceSession::MorningOut)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 13:05:00', 'Asia/Manila'), $schedule, AttendanceArrangement::MorningOnly))
        ->toBeNull()
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 07:30:00', 'Asia/Manila'), $schedule, AttendanceArrangement::AfternoonOnly))
        ->toBeNull()
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 13:05:00', 'Asia/Manila'), $schedule, AttendanceArrangement::AfternoonOnly))
        ->toBe(AttendanceSession::AfternoonIn)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 17:30:00', 'Asia/Manila'), $schedule, AttendanceArrangement::AfternoonOnly))
        ->toBe(AttendanceSession::AfternoonOut);
});
