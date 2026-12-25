<?php

declare(strict_types=1);

use App\Enums\AttendanceArrangement;
use App\Enums\AttendanceSession;
use App\Models\AttendanceScan;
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

/**
 * @param  list<AttendanceSession>  $sessions
 * @return array<string, AttendanceScan>
 */
function makeEffectiveScans(array $sessions): array
{
    $effective = [];
    foreach ($sessions as $session) {
        $effective[$session->value] = new AttendanceScan(['scan_type' => $session]);
    }

    return $effective;
}

it('resolves all four sessions strictly in order on a normal full working day', function (): void {
    $resolver = new SessionResolver;
    $schedule = makeSchedule();

    // 2026-12-14 is a Monday (ISO weekday 1).
    expect($resolver->resolve(CarbonImmutable::parse('2026-12-14 06:00:00', 'Asia/Manila'), $schedule))
        ->toBe(AttendanceSession::MorningIn)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 08:30:00', 'Asia/Manila'), $schedule))
        ->toBe(AttendanceSession::MorningIn)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 12:00:00', 'Asia/Manila'), $schedule, AttendanceArrangement::FullDay, makeEffectiveScans([AttendanceSession::MorningIn])))
        ->toBe(AttendanceSession::MorningOut)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 12:50:00', 'Asia/Manila'), $schedule, AttendanceArrangement::FullDay, makeEffectiveScans([AttendanceSession::MorningIn, AttendanceSession::MorningOut])))
        ->toBe(AttendanceSession::AfternoonIn)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 18:00:00', 'Asia/Manila'), $schedule, AttendanceArrangement::FullDay, makeEffectiveScans([AttendanceSession::MorningIn, AttendanceSession::MorningOut, AttendanceSession::AfternoonIn])))
        ->toBe(AttendanceSession::AfternoonOut)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 19:00:00', 'Asia/Manila'), $schedule, AttendanceArrangement::FullDay, makeEffectiveScans([AttendanceSession::MorningIn, AttendanceSession::MorningOut, AttendanceSession::AfternoonIn])))
        ->toBe(AttendanceSession::AfternoonOut);
});

it('resolves forgotten morning out at 1:15 PM or 5:00 PM as morning_out, and early out at 10:00 AM as morning_out', function (): void {
    $resolver = new SessionResolver;
    $schedule = makeSchedule();
    $withAmIn = makeEffectiveScans([AttendanceSession::MorningIn]);

    expect($resolver->resolve(CarbonImmutable::parse('2026-12-14 10:00:00', 'Asia/Manila'), $schedule, AttendanceArrangement::FullDay, $withAmIn))
        ->toBe(AttendanceSession::MorningOut)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 13:15:00', 'Asia/Manila'), $schedule, AttendanceArrangement::FullDay, $withAmIn))
        ->toBe(AttendanceSession::MorningOut)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 17:00:00', 'Asia/Manila'), $schedule, AttendanceArrangement::FullDay, $withAmIn))
        ->toBe(AttendanceSession::MorningOut);
});

it('blocks afternoon_in before lunch start, allows early afternoon_in from lunch start, and rejects scans after day closes', function (): void {
    $resolver = new SessionResolver;
    $schedule = makeSchedule();
    $withMorning = makeEffectiveScans([AttendanceSession::MorningIn, AttendanceSession::MorningOut]);

    // Before morning_out_opens (12:00 PM), AfternoonIn is still rejected even after an early MorningOut.
    expect($resolver->resolve(CarbonImmutable::parse('2026-12-14 11:00:00', 'Asia/Manila'), $schedule, AttendanceArrangement::FullDay, $withMorning))
        ->toBeNull()
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 11:59:59', 'Asia/Manila'), $schedule, AttendanceArrangement::FullDay, $withMorning))
        ->toBeNull()
        // From morning_out_opens (12:00 PM) onwards, early AfternoonIn is eligible (2-min gap enforced by ScanService).
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 12:00:00', 'Asia/Manila'), $schedule, AttendanceArrangement::FullDay, $withMorning))
        ->toBe(AttendanceSession::AfternoonIn)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 12:02:00', 'Asia/Manila'), $schedule, AttendanceArrangement::FullDay, $withMorning))
        ->toBe(AttendanceSession::AfternoonIn)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 12:44:59', 'Asia/Manila'), $schedule, AttendanceArrangement::FullDay, $withMorning))
        ->toBe(AttendanceSession::AfternoonIn)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 12:45:00', 'Asia/Manila'), $schedule, AttendanceArrangement::FullDay, $withMorning))
        ->toBe(AttendanceSession::AfternoonIn)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 19:00:01', 'Asia/Manila'), $schedule, AttendanceArrangement::FullDay, $withMorning))
        ->toBeNull();
});

it('allows morning-absent interns to record afternoon_in at or after lunch start, then afternoon_out (TC-56)', function (): void {
    $resolver = new SessionResolver;
    $schedule = makeSchedule();

    // No AM scans: 12:00 PM+ records AfternoonIn, then AfternoonOut.
    expect($resolver->resolve(CarbonImmutable::parse('2026-12-14 12:15:00', 'Asia/Manila'), $schedule))
        ->toBe(AttendanceSession::AfternoonIn)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 12:50:00', 'Asia/Manila'), $schedule))
        ->toBe(AttendanceSession::AfternoonIn)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 18:00:00', 'Asia/Manila'), $schedule, AttendanceArrangement::FullDay, makeEffectiveScans([AttendanceSession::AfternoonIn])))
        ->toBe(AttendanceSession::AfternoonOut);
});

it('rejects afternoon_in at or after afternoon_out_opens so AM-only days stay half_day (TC-83)', function (): void {
    $resolver = new SessionResolver;
    $schedule = makeSchedule();
    $withMorning = makeEffectiveScans([AttendanceSession::MorningIn, AttendanceSession::MorningOut]);

    expect($resolver->resolve(CarbonImmutable::parse('2026-12-14 17:59:59', 'Asia/Manila'), $schedule, AttendanceArrangement::FullDay, $withMorning))
        ->toBe(AttendanceSession::AfternoonIn)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 18:00:00', 'Asia/Manila'), $schedule, AttendanceArrangement::FullDay, $withMorning))
        ->toBeNull()
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 18:30:00', 'Asia/Manila'), $schedule, AttendanceArrangement::FullDay, $withMorning))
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
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 12:05:00', 'Asia/Manila'), $schedule, AttendanceArrangement::MorningOnly, makeEffectiveScans([AttendanceSession::MorningIn])))
        ->toBe(AttendanceSession::MorningOut)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 13:05:00', 'Asia/Manila'), $schedule, AttendanceArrangement::MorningOnly, makeEffectiveScans([AttendanceSession::MorningIn, AttendanceSession::MorningOut])))
        ->toBeNull()
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 07:30:00', 'Asia/Manila'), $schedule, AttendanceArrangement::AfternoonOnly))
        ->toBeNull()
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 13:05:00', 'Asia/Manila'), $schedule, AttendanceArrangement::AfternoonOnly))
        ->toBe(AttendanceSession::AfternoonIn)
        ->and($resolver->resolve(CarbonImmutable::parse('2026-12-14 17:30:00', 'Asia/Manila'), $schedule, AttendanceArrangement::AfternoonOnly, makeEffectiveScans([AttendanceSession::AfternoonIn])))
        ->toBe(AttendanceSession::AfternoonOut);
});
