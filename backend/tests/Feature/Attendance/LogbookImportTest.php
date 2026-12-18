<?php

declare(strict_types=1);

use App\Enums\AccountStatus;
use App\Enums\AttendanceArrangement;
use App\Enums\AttendanceSession;
use App\Enums\AttendanceStatus;
use App\Enums\ScanMethod;
use App\Enums\UserRole;
use App\Models\AttendanceDay;
use App\Models\AttendanceScan;
use App\Models\AuditLog;
use App\Models\InternProfile;
use App\Models\User;
use App\Models\WorkSchedule;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

function setupLogbookFixture(): array
{
    $admin = User::factory()->create([
        'role' => UserRole::Admin,
        'account_status' => AccountStatus::Active,
    ]);

    $schedule = WorkSchedule::create([
        'name' => 'DSWD Compressed Mon-Thu',
        'effective_from' => '2026-01-01',
        'working_days' => '1,2,3,4,5',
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
        'created_by' => $admin->id,
    ]);

    $internUser = User::factory()->create([
        'name' => 'Juan Dela Cruz',
        'role' => UserRole::Intern,
        'account_status' => AccountStatus::Active,
    ]);

    $intern = InternProfile::factory()->create([
        'user_id' => $internUser->id,
        'first_name' => 'Juan',
        'last_name' => 'Dela Cruz',
        'intern_code' => 'OJT-2026-0001',
        'approved_by' => $admin->id,
        'approved_at' => now(),
    ]);

    return [$admin, $schedule, $internUser, $intern];
}

it('previews logbook CSV in dry_run without persisting and skips existing live QR scans', function (): void {
    [$admin, $schedule, , $intern] = setupLogbookFixture();

    // Seed an existing live QR morning_in scan on 2026-12-14 that must never be overwritten.
    $existingDay = AttendanceDay::create([
        'intern_profile_id' => $intern->id,
        'work_date' => '2026-12-14',
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangement::FullDay,
        'status' => AttendanceStatus::Incomplete,
        'rendered_minutes' => 0,
    ]);

    AttendanceScan::create([
        'attendance_day_id' => $existingDay->id,
        'scan_type' => AttendanceSession::MorningIn,
        'recorded_at' => CarbonImmutable::parse('2026-12-14 07:50:00', 'Asia/Manila')->utc(),
        'method' => ScanMethod::Qr,
        'is_late' => false,
        'is_voided' => false,
    ]);

    $csv = implode("\n", [
        'intern_code,work_date,morning_in,morning_out,afternoon_in,afternoon_out,reason',
        'OJT-2026-0001,2026-12-14,07:55,12:00,12:55,18:00,Paper logbook day 1',
        'OJT-9999-9999,2026-12-14,08:00,12:00,,,Unknown intern row',
    ]);

    $file = UploadedFile::fake()->createWithContent('logbook.csv', $csv);

    Sanctum::actingAs($admin);

    $this->post('/api/v1/admin/attendance/import-logbook', [
        'file' => $file,
        'dry_run' => true,
    ], ['Accept' => 'application/json'])
        ->assertOk()
        ->assertJsonPath('data.dry_run', true)
        ->assertJsonPath('data.total_rows', 2)
        ->assertJsonPath('data.valid_rows', 1)
        ->assertJsonPath('data.imported_scans', 3)
        ->assertJsonPath('data.skipped_slots', 1)
        ->assertJsonPath('data.error_rows', 1)
        ->assertJsonPath('data.rows.0.status', 'partial')
        ->assertJsonPath('data.rows.1.status', 'error');

    // Dry-run must not write any new scans or audit logs.
    expect(AttendanceScan::query()->count())->toBe(1)
        ->and(AuditLog::query()->where('action', 'attendance.logbook_imported')->count())->toBe(0);
});

it('imports logbook CSV preserving original date/time as Manual scans without overwriting QR scans', function (): void {
    [$admin, $schedule, , $intern] = setupLogbookFixture();

    $existingDay = AttendanceDay::create([
        'intern_profile_id' => $intern->id,
        'work_date' => '2026-12-14',
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangement::FullDay,
        'status' => AttendanceStatus::Incomplete,
        'rendered_minutes' => 0,
    ]);

    $liveQrScan = AttendanceScan::create([
        'attendance_day_id' => $existingDay->id,
        'scan_type' => AttendanceSession::MorningIn,
        'recorded_at' => CarbonImmutable::parse('2026-12-14 07:50:00', 'Asia/Manila')->utc(),
        'method' => ScanMethod::Qr,
        'is_late' => false,
        'is_voided' => false,
    ]);

    $csv = implode("\n", [
        'intern_code,work_date,morning_in,morning_out,afternoon_in,afternoon_out,reason',
        'OJT-2026-0001,2026-12-14,07:55,12:00,12:55,18:00,Paper logbook backup',
    ]);

    $file = UploadedFile::fake()->createWithContent('logbook.csv', $csv);

    Sanctum::actingAs($admin);

    $this->post('/api/v1/admin/attendance/import-logbook', [
        'file' => $file,
        'dry_run' => false,
    ], ['Accept' => 'application/json'])
        ->assertOk()
        ->assertJsonPath('data.dry_run', false)
        ->assertJsonPath('data.valid_rows', 1)
        ->assertJsonPath('data.imported_scans', 3)
        ->assertJsonPath('data.skipped_slots', 1);

    // Live QR morning_in stays untouched; the 3 imported slots are tagged Manual with preserved times.
    $scans = AttendanceScan::query()->orderBy('id')->get();
    expect($scans)->toHaveCount(4)
        ->and($scans->firstWhere('id', $liveQrScan->id)?->method)->toBe(ScanMethod::Qr)
        ->and($scans->where('method', ScanMethod::Manual)->count())->toBe(3);

    $afternoonOut = $scans->firstWhere('scan_type', AttendanceSession::AfternoonOut);
    expect($afternoonOut?->getRawOriginal('recorded_at'))->toBe('2026-12-14 10:00:00')
        ->and($afternoonOut?->reason)->toBe('Paper logbook backup');

    $existingDay->refresh();
    expect($existingDay->rendered_minutes)->toBeGreaterThan(0);

    expect(AuditLog::query()->where('action', 'attendance.logbook_imported')->count())->toBe(1);
});

it('rejects logbook import requests from unauthenticated and intern callers', function (): void {
    [, , $internUser] = setupLogbookFixture();
    $file = UploadedFile::fake()->createWithContent('logbook.csv', "intern_code,work_date,morning_in\nOJT-2026-0001,2026-12-14,08:00");

    $this->post('/api/v1/admin/attendance/import-logbook', ['file' => $file], ['Accept' => 'application/json'])
        ->assertUnauthorized();

    Sanctum::actingAs($internUser);
    $this->post('/api/v1/admin/attendance/import-logbook', ['file' => $file], ['Accept' => 'application/json'])
        ->assertForbidden();
});
