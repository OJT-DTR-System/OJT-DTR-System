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
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Shared\Date as ExcelDate;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;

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
        'middle_name' => null,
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

it('downloads an Excel (.xlsx) logbook template containing headers and Active Interns lookup sheet', function (): void {
    [$admin] = setupLogbookFixture();

    // Pending intern must not appear in the Active Interns lookup sheet.
    $pendingUser = User::factory()->create([
        'name' => 'Pending Intern',
        'role' => UserRole::Intern,
        'account_status' => AccountStatus::Pending,
    ]);
    InternProfile::factory()->create([
        'user_id' => $pendingUser->id,
        'first_name' => 'Pending',
        'last_name' => 'Intern',
        'intern_code' => 'OJT-2026-9999',
    ]);

    Sanctum::actingAs($admin);

    $response = $this->get('/api/v1/admin/attendance/import-logbook/template');
    $response->assertOk()
        ->assertHeader('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

    $binary = $response->streamedContent() ?: $response->getContent();
    $tempPath = tempnam(sys_get_temp_dir(), 'dswd-tpl-verify-').'.xlsx';
    file_put_contents($tempPath, $binary);

    try {
        $spreadsheet = IOFactory::load($tempPath);

        expect($spreadsheet->getSheetNames())->toBe(['Logbook Entries', 'Active Interns', 'Instructions']);

        $entriesSheet = $spreadsheet->getSheetByName('Logbook Entries');
        expect($entriesSheet?->rangeToArray('A1:G1')[0])->toBe([
            'intern_code',
            'work_date',
            'morning_in',
            'morning_out',
            'afternoon_in',
            'afternoon_out',
            'reason',
        ]);

        $internsSheet = $spreadsheet->getSheetByName('Active Interns');
        $internRows = $internsSheet?->rangeToArray('A2:B5') ?? [];
        expect($internRows[0][0])->toBe('OJT-2026-0001')
            ->and($internRows[0][1])->toBe('Juan Dela Cruz')
            ->and($internRows[1][0])->toBeNull();

        $spreadsheet->disconnectWorksheets();
    } finally {
        @unlink($tempPath);
    }
});

it('rejects unauthenticated and intern callers from downloading the Excel logbook template', function (): void {
    [, , $internUser] = setupLogbookFixture();

    $this->getJson('/api/v1/admin/attendance/import-logbook/template')
        ->assertUnauthorized();

    Sanctum::actingAs($internUser);
    $this->getJson('/api/v1/admin/attendance/import-logbook/template')
        ->assertForbidden();
});

it('imports logbook rows from an Excel (.xlsx) file including native Excel date and time serials', function (): void {
    [$admin, , , $intern] = setupLogbookFixture();

    $spreadsheet = new Spreadsheet;
    $sheet = $spreadsheet->getActiveSheet();
    $sheet->setTitle('Logbook Entries');
    $sheet->fromArray([
        ['intern_code', 'work_date', 'morning_in', 'morning_out', 'afternoon_in', 'afternoon_out', 'reason'],
        // Row 2: Excel numeric date serial (2026-12-07) and fractional day time serials (08:00, 12:00, 13:00, 18:00)
        ['OJT-2026-0001', ExcelDate::PHPToExcel(new DateTimeImmutable('2026-12-07')), 8 / 24, 12 / 24, 13 / 24, 18 / 24, 'Dec 7 logbook'],
        // Row 3: Plain text date and 12-hour times
        ['OJT-2026-0001', '2026-12-08', '7:55 AM', '12:00 PM', '1:00 PM', '6:00 PM', ''],
    ]);

    $xlsxPath = tempnam(sys_get_temp_dir(), 'dswd-import-test-').'.xlsx';
    (new Xlsx($spreadsheet))->save($xlsxPath);
    $spreadsheet->disconnectWorksheets();

    try {
        $upload = new UploadedFile(
            path: $xlsxPath,
            originalName: 'logbook-dec7-18.xlsx',
            mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            test: true,
        );

        Sanctum::actingAs($admin);

        $this->post('/api/v1/admin/attendance/import-logbook', [
            'file' => $upload,
            'dry_run' => false,
            'default_reason' => 'Physical logbook Dec 7-18',
        ], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('data.dry_run', false)
            ->assertJsonPath('data.total_rows', 2)
            ->assertJsonPath('data.valid_rows', 2)
            ->assertJsonPath('data.imported_scans', 8)
            ->assertJsonPath('data.error_rows', 0);

        $day1 = AttendanceDay::query()
            ->where('intern_profile_id', $intern->id)
            ->whereDate('work_date', '2026-12-07')
            ->first();
        $day2 = AttendanceDay::query()
            ->where('intern_profile_id', $intern->id)
            ->whereDate('work_date', '2026-12-08')
            ->first();

        expect($day1)->not->toBeNull()
            ->and($day1->rendered_minutes)->toBe(540)
            ->and($day2)->not->toBeNull()
            ->and($day2->rendered_minutes)->toBe(545);

        // Verify 18:00 Asia/Manila stored as 10:00:00 UTC and blank reason fell back to default_reason.
        $day2AfternoonOut = $day2->scans()->where('scan_type', AttendanceSession::AfternoonOut)->first();
        expect($day2AfternoonOut?->getRawOriginal('recorded_at'))->toBe('2026-12-08 10:00:00')
            ->and($day2AfternoonOut?->reason)->toBe('Physical logbook Dec 7-18');
    } finally {
        @unlink($xlsxPath);
    }
});

it('accepts Excel-reformatted M/D/YYYY dates in CSV and rejects invalid calendar dates', function (): void {
    [$admin] = setupLogbookFixture();

    $csv = implode("\n", [
        'intern_code,work_date,morning_in,morning_out,afternoon_in,afternoon_out',
        'OJT-2026-0001,12/7/2026,08:00,12:00,13:00,18:00',
        'OJT-2026-0001,2026-02-30,08:00,12:00,,',
    ]);

    $file = UploadedFile::fake()->createWithContent('excel-saved.csv', $csv);

    Sanctum::actingAs($admin);

    $this->post('/api/v1/admin/attendance/import-logbook', [
        'file' => $file,
        'dry_run' => true,
    ], ['Accept' => 'application/json'])
        ->assertOk()
        ->assertJsonPath('data.valid_rows', 1)
        ->assertJsonPath('data.error_rows', 1)
        ->assertJsonPath('data.rows.0.work_date', '2026-12-07')
        ->assertJsonPath('data.rows.0.status', 'valid')
        ->assertJsonPath('data.rows.1.status', 'error');
});
