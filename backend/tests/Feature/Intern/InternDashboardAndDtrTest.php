<?php

declare(strict_types=1);

use App\Enums\AccountStatus;
use App\Enums\AttendanceArrangement as AttendanceArrangementEnum;
use App\Enums\AttendanceSession;
use App\Enums\AttendanceStatus;
use App\Enums\HolidayType;
use App\Enums\ScanMethod;
use App\Enums\UserRole;
use App\Models\AttendanceDay;
use App\Models\AttendanceScan;
use App\Models\Holiday;
use App\Models\InternProfile;
use App\Models\QrCode;
use App\Models\User;
use App\Models\WorkSchedule;
use App\Services\Attendance\DaySummaryService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

function setupDtrEnvironment(): array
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

    $internAUser = User::factory()->create([
        'name' => 'Intern Alpha',
        'role' => UserRole::Intern,
        'account_status' => AccountStatus::Active,
    ]);

    $internA = InternProfile::factory()->create([
        'user_id' => $internAUser->id,
        'intern_code' => 'OJT-2026-1001',
        'required_minutes' => 2400,
        'start_date' => '2026-12-14',
        'approved_by' => $admin->id,
        'approved_at' => now(),
    ]);

    $internBUser = User::factory()->create([
        'name' => 'Intern Beta',
        'role' => UserRole::Intern,
        'account_status' => AccountStatus::Active,
    ]);

    $internB = InternProfile::factory()->create([
        'user_id' => $internBUser->id,
        'intern_code' => 'OJT-2026-1002',
        'required_minutes' => 2400,
        'start_date' => '2026-12-14',
        'approved_by' => $admin->id,
        'approved_at' => now(),
    ]);

    return [$admin, $schedule, $internAUser, $internA, $internBUser, $internB];
}

function recordDayWithScans(
    InternProfile $intern,
    WorkSchedule $schedule,
    User $admin,
    string $workDate,
    AttendanceStatus $status,
    int $renderedMinutes,
    bool $includeMorningOnly = false,
): AttendanceDay {
    $day = AttendanceDay::create([
        'intern_profile_id' => $intern->id,
        'work_date' => $workDate,
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangementEnum::FullDay,
        'status' => $status,
        'rendered_minutes' => $renderedMinutes,
    ]);

    AttendanceScan::create([
        'attendance_day_id' => $day->id,
        'scan_type' => AttendanceSession::MorningIn,
        'recorded_at' => CarbonImmutable::parse("{$workDate} 08:00:00", 'Asia/Manila')->utc(),
        'method' => ScanMethod::Qr,
        'is_late' => $status === AttendanceStatus::Late,
        'recorded_by' => $admin->id,
        'is_voided' => false,
    ]);

    if (! $includeMorningOnly) {
        AttendanceScan::create([
            'attendance_day_id' => $day->id,
            'scan_type' => AttendanceSession::MorningOut,
            'recorded_at' => CarbonImmutable::parse("{$workDate} 12:00:00", 'Asia/Manila')->utc(),
            'method' => ScanMethod::Qr,
            'is_late' => false,
            'recorded_by' => $admin->id,
            'is_voided' => false,
        ]);
        AttendanceScan::create([
            'attendance_day_id' => $day->id,
            'scan_type' => AttendanceSession::AfternoonIn,
            'recorded_at' => CarbonImmutable::parse("{$workDate} 13:00:00", 'Asia/Manila')->utc(),
            'method' => ScanMethod::Qr,
            'is_late' => false,
            'recorded_by' => $admin->id,
            'is_voided' => false,
        ]);
        AttendanceScan::create([
            'attendance_day_id' => $day->id,
            'scan_type' => AttendanceSession::AfternoonOut,
            'recorded_at' => CarbonImmutable::parse("{$workDate} 17:00:00", 'Asia/Manila')->utc(),
            'method' => ScanMethod::Qr,
            'is_late' => false,
            'recorded_by' => $admin->id,
            'is_voided' => false,
        ]);
    }

    return $day;
}

it('returns authenticated intern dashboard with progress, in_progress today snapshot, recent records, and activity', function (): void {
    [$admin, $schedule, $internAUser, $internA, $internBUser, $internB] = setupDtrEnvironment();

    $this->travelTo(CarbonImmutable::parse('2026-12-16 10:30:00', 'Asia/Manila'));

    recordDayWithScans($internA, $schedule, $admin, '2026-12-14', AttendanceStatus::Present, 480);
    recordDayWithScans($internA, $schedule, $admin, '2026-12-16', AttendanceStatus::Incomplete, 0, includeMorningOnly: true);

    // Seed Intern B data to prove strict scoping.
    recordDayWithScans($internB, $schedule, $admin, '2026-12-14', AttendanceStatus::Present, 480);
    recordDayWithScans($internB, $schedule, $admin, '2026-12-15', AttendanceStatus::Present, 480);

    Sanctum::actingAs($internAUser);

    $response = $this->getJson('/api/v1/intern/me/dashboard');

    $response->assertOk()
        ->assertJsonPath('data.intern.intern_code', 'OJT-2026-1001')
        ->assertJsonPath('data.progress.required_minutes', 2400)
        ->assertJsonPath('data.progress.completed_minutes', 480)
        ->assertJsonPath('data.progress.remaining_minutes', 1920)
        ->assertJsonPath('data.progress.progress_percent', 20)
        ->assertJsonPath('data.today.work_date', '2026-12-16')
        ->assertJsonPath('data.today.display_status', 'in_progress')
        ->assertJsonCount(2, 'data.recent_records')
        ->assertJsonCount(5, 'data.recent_activity');
});

it('returns date-ranged DTR including derived absent days, non-working holidays, and special working absences', function (): void {
    [$admin, $schedule, $internAUser, $internA] = setupDtrEnvironment();

    // Today = Saturday Dec 19, 2026. Range Dec 14 (Mon) .. Dec 19 (Sat).
    $this->travelTo(CarbonImmutable::parse('2026-12-19 09:00:00', 'Asia/Manila'));

    // Mon Dec 14: Present (480 min)
    recordDayWithScans($internA, $schedule, $admin, '2026-12-14', AttendanceStatus::Present, 480);

    // Tue Dec 15: Confirmed non-working holiday (no attendance row) -> holiday
    Holiday::create([
        'holiday_date' => '2026-12-15',
        'name' => 'Founding Day',
        'type' => HolidayType::Local,
        'attendance_required' => false,
        'counts_toward_hours' => false,
        'created_by' => $admin->id,
    ]);

    // Wed Dec 16: Recorded day on a non-crediting holiday -> raw 480, credited 0
    Holiday::create([
        'holiday_date' => '2026-12-16',
        'name' => 'Suspension',
        'type' => HolidayType::OfficeSuspension,
        'attendance_required' => false,
        'counts_toward_hours' => false,
        'created_by' => $admin->id,
    ]);
    recordDayWithScans($internA, $schedule, $admin, '2026-12-16', AttendanceStatus::Present, 480);

    // Thu Dec 17: Past working day with no scans -> derived absent
    // Fri Dec 18: Special working holiday with attendance_required = true and no scans -> derived absent
    Holiday::create([
        'holiday_date' => '2026-12-18',
        'name' => 'Special Working Friday',
        'type' => HolidayType::SpecialWorking,
        'attendance_required' => true,
        'counts_toward_hours' => true,
        'created_by' => $admin->id,
    ]);

    Sanctum::actingAs($internAUser);

    $response = $this->getJson('/api/v1/intern/me/dtr?from=2026-12-14&to=2026-12-19');

    $response->assertOk()
        ->assertJsonPath('data.summary.from', '2026-12-14')
        ->assertJsonPath('data.summary.to', '2026-12-19')
        ->assertJsonPath('data.summary.total_rendered_minutes', 960)
        ->assertJsonPath('data.summary.total_credited_minutes', 480)
        ->assertJsonPath('data.summary.counts.present', 2)
        ->assertJsonPath('data.summary.counts.holiday', 1)
        ->assertJsonPath('data.summary.counts.absent', 2)
        ->assertJsonCount(5, 'data.records');
});

it('rejects invalid DTR date filters with 422', function (): void {
    [$admin, $schedule, $internAUser] = setupDtrEnvironment();
    Sanctum::actingAs($internAUser);

    $this->getJson('/api/v1/intern/me/dtr?from=invalid&to=2026-12-19')
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['from']);

    $this->getJson('/api/v1/intern/me/dtr?from=2026-12-20&to=2026-12-10')
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['to']);

    $this->getJson('/api/v1/intern/me/dtr?from=2025-01-01&to=2026-06-01')
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['to']);
});

it('enforces auth, account status, role, and strict intern scoping guards', function (): void {
    [$admin, $schedule, $internAUser, $internA, $internBUser, $internB] = setupDtrEnvironment();

    $this->getJson('/api/v1/intern/me/dashboard')->assertUnauthorized();
    $this->getJson('/api/v1/intern/me/dtr')->assertUnauthorized();

    $pendingIntern = User::factory()->create([
        'role' => UserRole::Intern,
        'account_status' => AccountStatus::Pending,
    ]);
    Sanctum::actingAs($pendingIntern);
    $this->getJson('/api/v1/intern/me/dashboard')->assertForbidden();

    $disabledIntern = User::factory()->create([
        'role' => UserRole::Intern,
        'account_status' => AccountStatus::Disabled,
    ]);
    Sanctum::actingAs($disabledIntern);
    $this->getJson('/api/v1/intern/me/dtr')->assertForbidden();

    Sanctum::actingAs($admin);
    $this->getJson('/api/v1/intern/me/dashboard')->assertForbidden();
    $this->getJson('/api/v1/intern/me/dtr')->assertForbidden();

    // Intern B cannot see Intern A's records on either endpoint.
    recordDayWithScans($internA, $schedule, $admin, '2026-12-14', AttendanceStatus::Present, 480);
    $this->travelTo(CarbonImmutable::parse('2026-12-14 18:00:00', 'Asia/Manila'));

    Sanctum::actingAs($internBUser);
    $this->getJson('/api/v1/intern/me/dashboard')
        ->assertOk()
        ->assertJsonPath('data.intern.intern_code', 'OJT-2026-1002')
        ->assertJsonPath('data.progress.completed_minutes', 0)
        ->assertJsonCount(0, 'data.recent_records');
});

it('prevents intern A from reading intern B DTR or QR across query params, intern routes, and admin routes', function (): void {
    [$admin, $schedule, $internAUser, $internA, $internBUser, $internB] = setupDtrEnvironment();

    $this->travelTo(CarbonImmutable::parse('2026-12-14 09:00:00', 'Asia/Manila'));

    recordDayWithScans($internB, $schedule, $admin, '2026-12-14', AttendanceStatus::Present, 480);
    recordDayWithScans($internB, $schedule, $admin, '2026-12-15', AttendanceStatus::Present, 480);

    $tokenA = str_repeat('a', 64);
    $tokenB = str_repeat('b', 64);

    QrCode::create([
        'intern_profile_id' => $internA->id,
        'token' => $tokenA,
        'issued_by' => $admin->id,
        'issued_at' => now(),
    ]);

    QrCode::create([
        'intern_profile_id' => $internB->id,
        'token' => $tokenB,
        'issued_by' => $admin->id,
        'issued_at' => now(),
    ]);

    // Authenticate with a freshly queried User without preloaded relations to prove lazy-loading safety.
    $freshInternA = User::findOrFail($internAUser->id);
    Sanctum::actingAs($freshInternA);

    $this->getJson('/api/v1/intern/me/dashboard')
        ->assertOk()
        ->assertJsonPath('data.intern.intern_code', 'OJT-2026-1001')
        ->assertJsonPath('data.progress.completed_minutes', 0)
        ->assertJsonCount(0, 'data.recent_records');

    $this->getJson("/api/v1/intern/me/dtr?from=2026-12-14&to=2026-12-15&intern_id={$internB->id}&intern_profile_id={$internB->id}&user_id={$internBUser->id}")
        ->assertOk()
        ->assertJsonPath('data.summary.total_rendered_minutes', 0)
        ->assertJsonPath('data.summary.total_credited_minutes', 0)
        ->assertJsonCount(0, 'data.records');

    $this->getJson("/api/v1/intern/{$internBUser->id}/dtr")->assertNotFound();
    $this->getJson("/api/v1/intern/interns/{$internB->id}/dtr")->assertNotFound();

    $this->getJson("/api/v1/admin/interns/{$internBUser->id}")->assertForbidden();
    $this->getJson("/api/v1/admin/interns/{$internBUser->id}/id-card")->assertForbidden();
    $this->getJson("/api/v1/admin/arrangements?intern_profile_id={$internB->id}")->assertForbidden();

    $this->getJson('/api/v1/intern/me/qr')
        ->assertOk()
        ->assertJsonPath('data.intern_code', 'OJT-2026-1001')
        ->assertJsonPath('data.qr_code.token', $tokenA);
});

it('renders the printable OJT-DTR Blade template for the authenticated intern month', function (): void {
    [$admin, $schedule, $internAUser, $internA, $internBUser, $internB] = setupDtrEnvironment();

    $internA->update([
        'last_name' => 'Santiago',
        'first_name' => 'Ryan',
        'middle_name' => 'Alvarez',
    ]);

    recordDayWithScans($internA, $schedule, $admin, '2026-12-14', AttendanceStatus::Present, 480);
    recordDayWithScans($internB, $schedule, $admin, '2026-12-15', AttendanceStatus::Present, 480);

    // Incomplete day with 10:25:31 AM -> 12:01:35 PM (credited 12:00 PM) + unpaired 01:01:10 PM = 95m (1h 35m, no Incomplete label).
    $incompleteDay = AttendanceDay::create([
        'intern_profile_id' => $internA->id,
        'work_date' => '2026-12-16',
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangementEnum::FullDay,
        'status' => AttendanceStatus::Incomplete,
        'rendered_minutes' => 0,
    ]);
    AttendanceScan::create([
        'attendance_day_id' => $incompleteDay->id,
        'scan_type' => AttendanceSession::MorningIn,
        'recorded_at' => CarbonImmutable::parse('2026-12-16 10:25:31', 'Asia/Manila')->utc(),
        'method' => ScanMethod::Qr,
        'is_late' => true,
        'recorded_by' => $admin->id,
    ]);
    AttendanceScan::create([
        'attendance_day_id' => $incompleteDay->id,
        'scan_type' => AttendanceSession::MorningOut,
        'recorded_at' => CarbonImmutable::parse('2026-12-16 12:01:35', 'Asia/Manila')->utc(),
        'method' => ScanMethod::Qr,
        'is_late' => false,
        'recorded_by' => $admin->id,
    ]);
    AttendanceScan::create([
        'attendance_day_id' => $incompleteDay->id,
        'scan_type' => AttendanceSession::AfternoonIn,
        'recorded_at' => CarbonImmutable::parse('2026-12-16 13:01:10', 'Asia/Manila')->utc(),
        'method' => ScanMethod::Qr,
        'is_late' => false,
        'recorded_by' => $admin->id,
    ]);
    app(DaySummaryService::class)->recalculate($incompleteDay);

    // 0-minute incomplete day (07:55:57 AM only) must render blank remarks, never "Incomplete".
    recordDayWithScans($internA, $schedule, $admin, '2026-12-17', AttendanceStatus::Incomplete, 0, includeMorningOnly: true);

    Holiday::create([
        'name' => 'Rizal Day',
        'holiday_date' => '2026-12-30',
        'type' => HolidayType::Regular,
        'attendance_required' => false,
        'counts_toward_hours' => false,
        'is_active' => true,
        'confirmed_by' => $admin->id,
        'confirmed_at' => now(),
    ]);

    // Guest is unauthorized; admin is forbidden.
    $this->getJson('/api/v1/intern/me/dtr/print?month=2026-12')->assertUnauthorized();

    Sanctum::actingAs($admin);
    $this->getJson('/api/v1/intern/me/dtr/print?month=2026-12')->assertForbidden();

    // Active intern receives rendered Civil Service Form No. 48 HTML for their own records only.
    Sanctum::actingAs($internAUser);
    $this->getJson('/api/v1/intern/me/dtr/print?month=invalid')->assertUnprocessable();

    $response = $this->get('/api/v1/intern/me/dtr/print?month=2026-12', [
        'Accept' => 'text/html, application/json',
    ]);

    $response->assertOk()
        ->assertSee('Civil Service Form No. 48')
        ->assertSee('SANTIAGO, RYAN A.')
        ->assertSee('Dec. 1, 2026 to Dec. 31, 2026')
        ->assertSee('08:00 am')
        ->assertSee('10:25 am')
        ->assertSee('12:00 pm')
        ->assertSee('01:00 pm')
        ->assertSee('01:01 pm')
        ->assertSee('05:00 pm')
        ->assertSee('8h')
        ->assertSee('1h 35m')
        ->assertDontSee('Incomplete')
        ->assertSee('HOLIDAY');
});

test('dtr does not derive absent days before intern approval date in Asia/Manila', function (): void {
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-16 13:30:00', 'Asia/Manila'));

    $admin = User::factory()->admin()->create();
    WorkSchedule::create([
        'name' => 'Default Schedule',
        'effective_from' => '2026-01-01',
        'working_days' => '1,2,3,4',
        'required_minutes_per_day' => 480,
        'morning_in_opens' => '07:00:00',
        'morning_in_late_after' => '08:00:00',
        'morning_out_opens' => '12:00:00',
        'afternoon_in_opens' => '12:45:00',
        'afternoon_in_late_after' => '13:00:00',
        'afternoon_out_opens' => '17:00:00',
        'day_closes' => '18:00:00',
        'created_by' => $admin->id,
    ]);

    // Intern registered with a past start_date (Dec 7) but approved on Dec 14 (Manila).
    $internUser = User::factory()->intern()->create();
    InternProfile::factory()->for($internUser)->create([
        'start_date' => '2026-12-07',
        'approved_by' => $admin->id,
        'approved_at' => CarbonImmutable::parse('2026-12-14 09:00:00', 'Asia/Manila')->utc(),
    ]);

    Sanctum::actingAs($internUser);

    $response = $this->getJson('/api/v1/intern/me/dtr?from=2026-12-01&to=2026-12-16');

    $response->assertOk()
        ->assertJsonPath('data.summary.counts.absent', 2);

    $dates = collect($response->json('data.records'))->pluck('work_date')->all();
    expect($dates)->toBe(['2026-12-14', '2026-12-15']);
});
