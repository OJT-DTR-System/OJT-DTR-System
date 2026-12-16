<?php

declare(strict_types=1);

use App\Enums\AccountStatus;
use App\Enums\AttendanceArrangement;
use App\Enums\AttendanceStatus;
use App\Enums\HolidayType;
use App\Enums\OjtStatus;
use App\Models\AttendanceDay;
use App\Models\AuditLog;
use App\Models\Holiday;
use App\Models\InternProfile;
use App\Models\User;
use App\Models\WorkSchedule;
use App\Services\Attendance\ScannerKioskService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

/**
 * Create a baseline weekday work schedule effective before the test date.
 */
function createDashboardSchedule(User $admin): WorkSchedule
{
    return WorkSchedule::create([
        'name' => 'Standard 8-5',
        'effective_from' => '2026-01-01',
        'working_days' => '1,2,3,4,5',
        'morning_in_opens' => '08:00:00',
        'morning_in_late_after' => '08:15:00',
        'morning_out_opens' => '12:00:00',
        'morning_out_closes' => '12:30:00',
        'afternoon_in_opens' => '12:30:00',
        'afternoon_start' => '13:00:00',
        'afternoon_in_late_after' => '13:15:00',
        'afternoon_out_opens' => '17:00:00',
        'day_closes' => '19:00:00',
        'grace_minutes' => 15,
        'min_scan_gap_minutes' => 10,
        'required_minutes_per_day' => 480,
        'max_minutes_per_day' => 480,
        'created_by' => $admin->id,
    ]);
}

it('returns complete admin dashboard summary, attendance, hours, calendar, holidays, activity, and scanner status', function (): void {
    // Freeze to Wednesday 2026-06-10 10:00 Asia/Manila so it is a working day.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-06-10 10:00:00', 'Asia/Manila'));

    try {
        $admin = User::factory()->admin()->create(['name' => 'DSWD Admin']);
        $schedule = createDashboardSchedule($admin);

        // 1. Active ongoing intern (present today + prior day).
        $presentUser = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
        $presentIntern = InternProfile::factory()->create([
            'user_id' => $presentUser->id,
            'intern_code' => 'OJT-2026-0001',
            'first_name' => 'Juan',
            'last_name' => 'Dela Cruz',
            'required_minutes' => 1200,
            'ojt_status' => OjtStatus::Ongoing,
        ]);

        // 2. Active ongoing intern (late today).
        $lateUser = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
        $lateIntern = InternProfile::factory()->create([
            'user_id' => $lateUser->id,
            'intern_code' => 'OJT-2026-0002',
            'first_name' => 'Maria',
            'last_name' => 'Santos',
            'required_minutes' => 1200,
            'ojt_status' => OjtStatus::Ongoing,
        ]);

        // 3. Active ongoing intern (incomplete today).
        $incompleteUser = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
        $incompleteIntern = InternProfile::factory()->create([
            'user_id' => $incompleteUser->id,
            'intern_code' => 'OJT-2026-0003',
            'first_name' => 'Pedro',
            'last_name' => 'Reyes',
            'required_minutes' => 1200,
            'ojt_status' => OjtStatus::Ongoing,
        ]);

        // 4. Active ongoing intern (no record today -> absent).
        $absentUser = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
        InternProfile::factory()->create([
            'user_id' => $absentUser->id,
            'intern_code' => 'OJT-2026-0004',
            'first_name' => 'Ana',
            'last_name' => 'Lopez',
            'required_minutes' => 1200,
            'ojt_status' => OjtStatus::Ongoing,
        ]);

        // 5. Active completed intern (should NOT be counted as absent today).
        $completedUser = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
        InternProfile::factory()->create([
            'user_id' => $completedUser->id,
            'intern_code' => 'OJT-2026-0005',
            'first_name' => 'Carlos',
            'last_name' => 'Diaz',
            'required_minutes' => 1200,
            'ojt_status' => OjtStatus::Completed,
        ]);

        // 6. Pending intern registration.
        $pendingUser = User::factory()->intern()->create(['account_status' => AccountStatus::Pending]);
        InternProfile::factory()->create([
            'user_id' => $pendingUser->id,
            'intern_code' => null,
            'first_name' => 'Elena',
            'last_name' => 'Cruz',
            'required_minutes' => 30000,
            'ojt_status' => OjtStatus::Ongoing,
        ]);

        // Create attendance days for today (2026-06-10) and a non-crediting holiday day (2026-06-01).
        AttendanceDay::create([
            'intern_profile_id' => $presentIntern->id,
            'work_date' => '2026-06-10',
            'work_schedule_id' => $schedule->id,
            'arrangement' => AttendanceArrangement::FullDay,
            'status' => AttendanceStatus::Present,
            'rendered_minutes' => 480,
        ]);
        AttendanceDay::create([
            'intern_profile_id' => $lateIntern->id,
            'work_date' => '2026-06-10',
            'work_schedule_id' => $schedule->id,
            'arrangement' => AttendanceArrangement::FullDay,
            'status' => AttendanceStatus::Late,
            'rendered_minutes' => 420,
        ]);
        AttendanceDay::create([
            'intern_profile_id' => $incompleteIntern->id,
            'work_date' => '2026-06-10',
            'work_schedule_id' => $schedule->id,
            'arrangement' => AttendanceArrangement::FullDay,
            'status' => AttendanceStatus::Incomplete,
            'rendered_minutes' => 240,
        ]);
        // Non-crediting holiday attendance must be excluded from total rendered hours.
        Holiday::create([
            'holiday_date' => '2026-06-01',
            'name' => 'Past Non-Crediting Holiday',
            'type' => HolidayType::Regular,
            'attendance_required' => false,
            'counts_toward_hours' => false,
            'is_active' => true,
            'created_by' => $admin->id,
        ]);
        AttendanceDay::create([
            'intern_profile_id' => $presentIntern->id,
            'work_date' => '2026-06-01',
            'work_schedule_id' => $schedule->id,
            'arrangement' => AttendanceArrangement::FullDay,
            'status' => AttendanceStatus::Present,
            'rendered_minutes' => 480,
        ]);

        // Upcoming confirmed holiday (should appear in upcoming_holidays and calendar.holidays).
        Holiday::create([
            'holiday_date' => '2026-06-12',
            'name' => 'Independence Day',
            'type' => HolidayType::Regular,
            'attendance_required' => false,
            'counts_toward_hours' => false,
            'is_active' => true,
            'created_by' => $admin->id,
        ]);

        // Recent audit log entry.
        AuditLog::create([
            'user_id' => $admin->id,
            'action' => 'intern.approved',
            'subject_type' => $presentUser->getMorphClass(),
            'subject_id' => $presentUser->id,
            'new_values' => ['account_status' => 'active'],
            'reason' => 'Verified endorsement letter',
            'ip_address' => '127.0.0.1',
        ]);

        // Activate a pending scanner kiosk session so scanner_status reflects live state.
        app(ScannerKioskService::class)->generateLink($admin, 1, '127.0.0.1');

        Sanctum::actingAs($admin, ['admin:full']);

        $response = $this->getJson('/api/v1/admin/dashboard')
            ->assertOk();

        // Verify summary counts.
        $response->assertJsonPath('data.summary.total_interns', 5)
            ->assertJsonPath('data.summary.pending_approvals', 1)
            ->assertJsonPath('data.summary.approved_interns', 5)
            ->assertJsonPath('data.summary.ongoing_interns', 4)
            ->assertJsonPath('data.summary.completed_interns', 1);

        // Verify today's attendance overview.
        $response->assertJsonPath('data.today.date', '2026-06-10')
            ->assertJsonPath('data.today.is_working_day', true)
            ->assertJsonPath('data.today.is_holiday', false)
            ->assertJsonPath('data.today.present', 1)
            ->assertJsonPath('data.today.late', 1)
            ->assertJsonPath('data.today.incomplete', 1)
            ->assertJsonPath('data.today.absent', 1);

        // Verify valid rendered hours exclude the non-crediting holiday (480 + 420 + 240 = 1140 mins = 19 hrs).
        $response->assertJsonPath('data.hours.total_rendered_minutes', 1140)
            ->assertJsonPath('data.hours.total_rendered_hours', 19)
            ->assertJsonPath('data.hours.total_required_minutes', 6000)
            ->assertJsonPath('data.hours.total_required_hours', 100);

        // Verify calendar, upcoming holidays, recent activity, recent records, pending queue, and scanner status.
        $response->assertJsonPath('data.calendar.month', '2026-06')
            ->assertJsonCount(2, 'data.calendar.holidays')
            ->assertJsonCount(1, 'data.upcoming_holidays')
            ->assertJsonPath('data.upcoming_holidays.0.name', 'Independence Day')
            ->assertJsonCount(2, 'data.recent_activity')
            ->assertJsonCount(4, 'data.recent_records')
            ->assertJsonCount(1, 'data.pending_registrations')
            ->assertJsonPath('data.scanner_status.status', 'pending');
    } finally {
        CarbonImmutable::setTestNow();
    }
});

it('does not count ongoing interns as absent on a confirmed non-working holiday', function (): void {
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-06-12 09:00:00', 'Asia/Manila'));

    try {
        $admin = User::factory()->admin()->create();
        createDashboardSchedule($admin);

        $internUser = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
        InternProfile::factory()->create([
            'user_id' => $internUser->id,
            'ojt_status' => OjtStatus::Ongoing,
        ]);

        Holiday::create([
            'holiday_date' => '2026-06-12',
            'name' => 'Independence Day',
            'type' => HolidayType::Regular,
            'attendance_required' => false,
            'counts_toward_hours' => false,
            'is_active' => true,
            'created_by' => $admin->id,
        ]);

        Sanctum::actingAs($admin, ['admin:full']);

        $this->getJson('/api/v1/admin/dashboard')
            ->assertOk()
            ->assertJsonPath('data.today.is_holiday', true)
            ->assertJsonPath('data.today.holiday_name', 'Independence Day')
            ->assertJsonPath('data.today.absent', 0);
    } finally {
        CarbonImmutable::setTestNow();
    }
});

it('validates the optional calendar month query parameter', function (): void {
    $admin = User::factory()->admin()->create();
    Sanctum::actingAs($admin, ['admin:full']);

    $this->getJson('/api/v1/admin/dashboard?month=2026-13')
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['month']);

    $this->getJson('/api/v1/admin/dashboard?month=2026-07')
        ->assertOk()
        ->assertJsonPath('data.calendar.month', '2026-07');
});

it('forbids interns and unauthenticated requests from accessing the admin dashboard', function (): void {
    $this->getJson('/api/v1/admin/dashboard')->assertUnauthorized();

    $intern = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
    Sanctum::actingAs($intern);

    $this->getJson('/api/v1/admin/dashboard')->assertForbidden();
});
