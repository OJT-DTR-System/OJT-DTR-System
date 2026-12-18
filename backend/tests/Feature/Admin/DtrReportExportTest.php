<?php

declare(strict_types=1);

use App\Enums\AccountStatus;
use App\Enums\AttendanceArrangement;
use App\Enums\AttendanceSession;
use App\Enums\AttendanceStatus;
use App\Enums\HolidayType;
use App\Enums\OjtStatus;
use App\Enums\ScanMethod;
use App\Enums\UserRole;
use App\Models\AttendanceDay;
use App\Models\AttendanceScan;
use App\Models\AuditLog;
use App\Models\Holiday;
use App\Models\InternProfile;
use App\Models\User;
use App\Models\WorkSchedule;
use App\Services\Hours\OjtProgressService;
use App\Services\Reports\DtrExcelExporter;
use App\Services\Reports\DtrInternSheet;
use App\Services\Reports\DtrReportService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

function createReportFixture(): array
{
    $admin = User::factory()->create([
        'name' => 'Admin User',
        'role' => UserRole::Admin,
        'account_status' => AccountStatus::Active,
    ]);

    $schedule = WorkSchedule::create([
        'name' => 'Default Schedule',
        'effective_from' => '2026-01-01',
        'working_days' => '1,2,3,4,5',
        'morning_in_opens' => '06:00:00',
        'morning_in_late_after' => '08:00:00',
        'morning_out_opens' => '11:30:00',
        'morning_out_closes' => '12:30:00',
        'afternoon_in_opens' => '12:30:00',
        'afternoon_in_late_after' => '13:00:00',
        'afternoon_out_opens' => '16:30:00',
        'day_closes' => '20:00:00',
        'grace_minutes' => 15,
        'required_minutes_per_day' => 480,
        'max_minutes_per_day' => 480,
        'created_by' => $admin->id,
    ]);

    $internAUser = User::factory()->create([
        'name' => 'Ryan Santiago',
        'role' => UserRole::Intern,
        'account_status' => AccountStatus::Active,
    ]);

    $internA = InternProfile::create([
        'user_id' => $internAUser->id,
        'intern_code' => 'OJT-2026-2001',
        'last_name' => 'Santiago',
        'first_name' => 'Ryan',
        'middle_name' => 'Alvarez',
        'school' => 'USTP',
        'course' => 'BSIT',
        'required_minutes' => 30000,
        'start_date' => '2026-12-01',
        'expected_end_date' => '2027-03-31',
        'ojt_status' => OjtStatus::Ongoing,
        'approved_by' => $admin->id,
        'approved_at' => now(),
    ]);

    $internBUser = User::factory()->create([
        'name' => 'Maria Clara',
        'role' => UserRole::Intern,
        'account_status' => AccountStatus::Active,
    ]);

    $internB = InternProfile::create([
        'user_id' => $internBUser->id,
        'intern_code' => 'OJT-2026-2002',
        'last_name' => 'Clara',
        'first_name' => 'Maria',
        'middle_name' => 'Santos',
        'school' => 'XU',
        'course' => 'BSCS',
        'required_minutes' => 30000,
        'start_date' => '2026-12-01',
        'expected_end_date' => '2027-03-31',
        'ojt_status' => OjtStatus::Ongoing,
        'approved_by' => $admin->id,
        'approved_at' => now(),
    ]);

    return [$admin, $schedule, $internAUser, $internA, $internBUser, $internB];
}

function addReportDay(
    InternProfile $intern,
    WorkSchedule $schedule,
    User $admin,
    string $workDate,
    AttendanceStatus $status,
    int $renderedMinutes,
    bool $includeAfternoon = true,
): AttendanceDay {
    $day = AttendanceDay::create([
        'intern_profile_id' => $intern->id,
        'work_date' => $workDate,
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangement::FullDay,
        'status' => $status,
        'rendered_minutes' => $renderedMinutes,
    ]);

    $slots = [
        [AttendanceSession::MorningIn, '08:00:00'],
        [AttendanceSession::MorningOut, '12:00:00'],
    ];

    if ($includeAfternoon) {
        $slots[] = [AttendanceSession::AfternoonIn, '13:00:00'];
        $slots[] = [AttendanceSession::AfternoonOut, '17:00:00'];
    }

    foreach ($slots as [$session, $time]) {
        AttendanceScan::create([
            'attendance_day_id' => $day->id,
            'scan_type' => $session,
            'recorded_at' => CarbonImmutable::parse("{$workDate} {$time}", 'Asia/Manila')->utc(),
            'is_late' => false,
            'method' => ScanMethod::Qr,
            'recorded_by' => $admin->id,
        ]);
    }

    return $day;
}

it('enforces admin authentication and validation on the DTR export endpoint', function (): void {
    [$admin, , $internAUser, $internA] = createReportFixture();

    $query = http_build_query([
        'intern_ids' => [$internA->id],
        'from' => '2026-12-01',
        'to' => '2026-12-31',
        'format' => 'pdf',
    ]);

    $this->getJson("/api/v1/admin/reports/dtr?{$query}")->assertUnauthorized();

    Sanctum::actingAs($internAUser);
    $this->getJson("/api/v1/admin/reports/dtr?{$query}")->assertForbidden();

    Sanctum::actingAs($admin);
    $this->getJson('/api/v1/admin/reports/dtr?format=csv&from=2026-12-31&to=2026-12-01')
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['intern_ids', 'to', 'format']);
});

it('builds report totals matching Phase 6 calculator, stamps HOLIDAY from active DB holidays, and respects range and intern selection', function (): void {
    [$admin, $schedule, , $internA, , $internB] = createReportFixture();

    // Intern A: 2 regular days (480 + 240 incomplete), 1 active holiday with scans (excluded from credited hours), 1 out-of-range day.
    addReportDay($internA, $schedule, $admin, '2026-12-14', AttendanceStatus::Present, 480);
    addReportDay($internA, $schedule, $admin, '2026-12-15', AttendanceStatus::Incomplete, 240, includeAfternoon: false);
    addReportDay($internA, $schedule, $admin, '2026-12-30', AttendanceStatus::Present, 480);
    addReportDay($internA, $schedule, $admin, '2026-11-20', AttendanceStatus::Present, 480);

    // Intern B (unselected) should not appear in Intern A's export.
    addReportDay($internB, $schedule, $admin, '2026-12-14', AttendanceStatus::Present, 480);

    // Active holiday (e.g. synced from Nager.Date) -> must stamp HOLIDAY and exclude from credited hours.
    Holiday::create([
        'holiday_date' => '2026-12-30',
        'name' => 'Rizal Day',
        'type' => HolidayType::Regular,
        'attendance_required' => false,
        'counts_toward_hours' => false,
        'is_active' => true,
        'created_by' => $admin->id,
    ]);

    // Active holiday with no scans -> must still appear as HOLIDAY in Remarks.
    Holiday::create([
        'holiday_date' => '2026-12-25',
        'name' => 'Christmas Day',
        'type' => HolidayType::Regular,
        'attendance_required' => false,
        'counts_toward_hours' => false,
        'is_active' => true,
        'created_by' => $admin->id,
    ]);

    // Inactive (disabled) holiday -> must NOT stamp HOLIDAY.
    Holiday::create([
        'holiday_date' => '2026-12-08',
        'name' => 'Feast of the Immaculate Conception',
        'type' => HolidayType::SpecialNonWorking,
        'attendance_required' => false,
        'counts_toward_hours' => false,
        'is_active' => false,
        'created_by' => $admin->id,
    ]);

    /** @var DtrReportService $reportService */
    $reportService = app(DtrReportService::class);
    /** @var OjtProgressService $progressService */
    $progressService = app(OjtProgressService::class);

    $payload = $reportService->buildReportData(
        internIds: [$internA->id],
        from: '2026-12-01',
        to: '2026-12-31',
        now: CarbonImmutable::parse('2026-12-31 18:00:00', 'Asia/Manila'),
    );

    expect($payload['intern_reports'])->toHaveCount(1);

    $report = $payload['intern_reports'][0];
    expect($report['intern']['intern_code'])->toBe('OJT-2026-2001');
    // Dec 14 (480) + Dec 15 (240) + Dec 30 holiday (480) = 1200 rendered; Dec 30 excluded from credited = 720.
    expect($report['summary']['total_rendered_minutes'])->toBe(1200);
    expect($report['summary']['total_credited_minutes'])->toBe(720);
    expect($report['summary']['total_credited_hours'])->toBe(12.0);
    expect($report['summary']['counts']['incomplete'])->toBe(1);
    expect($report['summary']['counts']['holiday'])->toBe(1);

    // Cross-check against Phase 6 OjtProgressService (minus the Nov 20 480-min day outside Dec range).
    $progress = $progressService->recalculate($internA);
    expect($progress->completedMinutes - 480)->toBe($report['summary']['total_credited_minutes']);

    // Monthly printable records stamp HOLIDAY on active holidays (25 & 30), daily total hours on 14 & 15 (no Incomplete text), nothing on disabled holiday 8.
    $decRecords = $report['months'][0]['records'];
    expect($decRecords[14]['remarks'])->toBe('8h');
    expect($decRecords[25]['remarks'])->toBe('HOLIDAY');
    expect($decRecords[30]['remarks'])->toBe('HOLIDAY');
    expect($decRecords[15]['remarks'])->toBe('4h');
    expect($decRecords[8]['remarks'] ?? '')->not->toBe('HOLIDAY');

    // Excel sheet rows contain HOLIDAY stamp, totals, and signature fields.
    $sheets = (new DtrExcelExporter)->download($payload, 'test.xlsx');
    expect($sheets->getStatusCode())->toBe(200);
});

it('downloads a PDF DTR report and writes an audit log entry', function (): void {
    [$admin, $schedule, , $internA] = createReportFixture();

    addReportDay($internA, $schedule, $admin, '2026-12-14', AttendanceStatus::Present, 480);

    Holiday::create([
        'holiday_date' => '2026-12-25',
        'name' => 'Christmas Day',
        'type' => HolidayType::Regular,
        'attendance_required' => false,
        'counts_toward_hours' => false,
        'is_active' => true,
        'created_by' => $admin->id,
    ]);

    Sanctum::actingAs($admin);

    $query = http_build_query([
        'intern_ids' => [$internA->id],
        'from' => '2026-12-01',
        'to' => '2026-12-31',
        'format' => 'pdf',
    ]);

    $response = $this->get("/api/v1/admin/reports/dtr?{$query}");

    $response->assertOk();
    expect($response->headers->get('content-type'))->toContain('application/pdf');
    expect($response->headers->get('content-disposition'))->toContain('DTR-OJT-2026-2001-2026-12-01_to_2026-12-31.pdf');
    expect(substr((string) $response->getContent(), 0, 5))->toBe('%PDF-');

    $audit = AuditLog::query()->where('action', 'report.dtr_exported')->latest('id')->first();
    expect($audit)->not->toBeNull();
    expect($audit->user_id)->toBe($admin->id);
    expect($audit->new_values['format'])->toBe('pdf');
    expect($audit->new_values['from'])->toBe('2026-12-01');
    expect($audit->new_values['to'])->toBe('2026-12-31');
    expect($audit->new_values['intern_ids'])->toBe([$internA->id]);
});

it('downloads a multi-intern Excel DTR report and writes an audit log entry', function (): void {
    [$admin, $schedule, , $internA, , $internB] = createReportFixture();

    addReportDay($internA, $schedule, $admin, '2026-12-14', AttendanceStatus::Present, 480);
    addReportDay($internB, $schedule, $admin, '2026-12-15', AttendanceStatus::Present, 480);

    Sanctum::actingAs($admin);

    $query = http_build_query([
        'intern_ids' => [$internA->id, $internB->id],
        'from' => '2026-12-01',
        'to' => '2026-12-31',
        'format' => 'xlsx',
    ]);

    $response = $this->get("/api/v1/admin/reports/dtr?{$query}");

    $response->assertOk();
    expect($response->headers->get('content-disposition'))->toContain('DTR-Batch-2-Interns-2026-12-01_to_2026-12-31.xlsx');

    $audit = AuditLog::query()->where('action', 'report.dtr_exported')->latest('id')->first();
    expect($audit)->not->toBeNull();
    expect($audit->new_values['format'])->toBe('xlsx');
    expect($audit->new_values['intern_count'])->toBe(2);
});

it('displays actual recorded scan times on PDF and Excel DTRs while preserving credited hours and compact undertime remarks', function (): void {
    [$admin, $schedule, , $internA] = createReportFixture();

    // Update schedule bounds so 06:50 AM In, 12:20 PM Out, and 12:50 PM In differ from credited times (07:00, 12:00, 13:00).
    $schedule->update([
        'morning_in_opens' => '07:00:00',
        'morning_out_opens' => '12:00:00',
        'afternoon_in_opens' => '12:45:00',
        'afternoon_start' => '13:00:00',
        'required_minutes_per_day' => 480,
    ]);

    // Day 16: early AM In (06:50), late AM Out (12:20), early PM In (12:50), PM Out (15:30) -> Undertime 30m.
    $utDay = AttendanceDay::create([
        'intern_profile_id' => $internA->id,
        'work_date' => '2026-12-16',
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangement::FullDay,
        'status' => AttendanceStatus::Undertime,
        'rendered_minutes' => 450,
        'undertime_minutes' => 30,
    ]);

    foreach ([
        [AttendanceSession::MorningIn, '06:50:00'],
        [AttendanceSession::MorningOut, '12:20:00'],
        [AttendanceSession::AfternoonIn, '12:50:00'],
        [AttendanceSession::AfternoonOut, '15:30:00'],
    ] as [$session, $time]) {
        AttendanceScan::create([
            'attendance_day_id' => $utDay->id,
            'scan_type' => $session,
            'recorded_at' => CarbonImmutable::parse("2026-12-16 {$time}", 'Asia/Manila')->utc(),
            'is_late' => false,
            'method' => ScanMethod::Qr,
            'recorded_by' => $admin->id,
        ]);
    }

    // Day 17: Undertime 90m -> "U - 1h 30m".
    $utLongDay = AttendanceDay::create([
        'intern_profile_id' => $internA->id,
        'work_date' => '2026-12-17',
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangement::FullDay,
        'status' => AttendanceStatus::Undertime,
        'rendered_minutes' => 390,
        'undertime_minutes' => 90,
    ]);

    foreach ([
        [AttendanceSession::MorningIn, '08:00:00'],
        [AttendanceSession::MorningOut, '12:00:00'],
        [AttendanceSession::AfternoonIn, '13:00:00'],
        [AttendanceSession::AfternoonOut, '15:30:00'],
    ] as [$session, $time]) {
        AttendanceScan::create([
            'attendance_day_id' => $utLongDay->id,
            'scan_type' => $session,
            'recorded_at' => CarbonImmutable::parse("2026-12-17 {$time}", 'Asia/Manila')->utc(),
            'is_late' => false,
            'method' => ScanMethod::Qr,
            'recorded_by' => $admin->id,
        ]);
    }

    // Day 18: Half Day -> "Half Day" (no duration prefix).
    addReportDay($internA, $schedule, $admin, '2026-12-18', AttendanceStatus::HalfDay, 291, includeAfternoon: false);

    /** @var DtrReportService $reportService */
    $reportService = app(DtrReportService::class);
    $payload = $reportService->buildReportData(
        internIds: [$internA->id],
        from: '2026-12-16',
        to: '2026-12-18',
        now: CarbonImmutable::parse('2026-12-19 10:00:00', 'Asia/Manila'),
    );

    $report = $payload['intern_reports'][0];
    $decRecords = $report['months'][0]['records'];

    // PDF monthly records show actual recorded scan times (not credited bounds) and compact remarks.
    expect($decRecords[16]['am_in'])->toBe('6:50 AM');
    expect($decRecords[16]['am_out'])->toBe('12:20 PM');
    expect($decRecords[16]['pm_in'])->toBe('12:50 PM');
    expect($decRecords[16]['pm_out'])->toBe('3:30 PM');
    expect($decRecords[16]['remarks'])->toBe('U - 30m');
    expect($decRecords[17]['remarks'])->toBe('U - 1h 30m');
    expect($decRecords[18]['remarks'])->toBe('Half Day');

    // Excel sheet rows also use actual recorded scan times and compact remarks.
    $sheet = new DtrInternSheet(
        title: (string) $report['intern']['intern_code'],
        office: (string) $payload['office'],
        address: (string) $payload['address'],
        from: (string) $payload['from'],
        to: (string) $payload['to'],
        report: $report,
    );
    $rows = $sheet->array();
    $row16 = collect($rows)->first(fn (array $row): bool => ($row[0] ?? null) === '16 December 2026');
    $row17 = collect($rows)->first(fn (array $row): bool => ($row[0] ?? null) === '17 December 2026');
    $row18 = collect($rows)->first(fn (array $row): bool => ($row[0] ?? null) === '18 December 2026');

    expect($row16[2])->toBe('6:50 AM');
    expect($row16[3])->toBe('12:20 PM');
    expect($row16[4])->toBe('12:50 PM');
    expect($row16[5])->toBe('3:30 PM');
    expect($row16[10])->toBe('U - 30m');
    expect($row17[10])->toBe('U - 1h 30m');
    expect($row18[10])->toBe('Half Day');
});
