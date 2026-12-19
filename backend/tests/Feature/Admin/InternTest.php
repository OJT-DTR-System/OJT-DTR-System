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
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

it('lists approved and disabled interns with search and pagination while excluding pending and rejected accounts', function (): void {
    $admin = User::factory()->admin()->create();
    Sanctum::actingAs($admin);

    $maria = User::factory()->intern()->create([
        'name' => 'Maria Clara',
        'account_status' => AccountStatus::Active,
    ]);
    InternProfile::factory()->for($maria)->create([
        'intern_code' => 'OJT-2026-0001',
        'first_name' => 'Maria',
        'last_name' => 'Clara',
        'school' => 'UP Diliman',
        'ojt_status' => OjtStatus::Ongoing,
    ]);

    $juan = User::factory()->intern()->create([
        'name' => 'Juan Dela Cruz',
        'account_status' => AccountStatus::Disabled,
    ]);
    InternProfile::factory()->for($juan)->create([
        'intern_code' => 'OJT-2026-0002',
        'first_name' => 'Juan',
        'last_name' => 'Dela Cruz',
        'school' => 'PUP Manila',
        'ojt_status' => OjtStatus::Completed,
    ]);

    $pending = User::factory()->intern()->create(['account_status' => AccountStatus::Pending]);
    InternProfile::factory()->for($pending)->create();

    $rejected = User::factory()->intern()->create(['account_status' => AccountStatus::Rejected]);
    InternProfile::factory()->for($rejected)->create();

    $this->getJson('/api/v1/admin/interns?per_page=1')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('meta.total', 2);

    $this->getJson('/api/v1/admin/interns?search=OJT-2026-0001')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $maria->id);

    $this->getJson('/api/v1/admin/interns?search=PUP')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $juan->id);

    $this->getJson('/api/v1/admin/interns?account_status=disabled&ojt_status=completed')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $juan->id);
});

it('shows intern detail and blocks viewing pending or non-intern users', function (): void {
    $admin = User::factory()->admin()->create();
    Sanctum::actingAs($admin);

    $intern = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
    InternProfile::factory()->for($intern)->create(['intern_code' => 'OJT-2026-0010']);

    $pending = User::factory()->intern()->create(['account_status' => AccountStatus::Pending]);
    InternProfile::factory()->for($pending)->create();

    $this->getJson("/api/v1/admin/interns/{$intern->id}")
        ->assertOk()
        ->assertJsonPath('data.id', $intern->id)
        ->assertJsonPath('data.intern_profile.intern_code', 'OJT-2026-0010');

    $this->getJson("/api/v1/admin/interns/{$pending->id}")
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['intern']);
});

it('updates intern profile fields and required hours with old and new values audit-logged', function (): void {
    $admin = User::factory()->admin()->create();
    Sanctum::actingAs($admin);

    $intern = User::factory()->intern()->create([
        'name' => 'Ana Santos',
        'account_status' => AccountStatus::Active,
    ]);
    $profile = InternProfile::factory()->for($intern)->create([
        'first_name' => 'Ana',
        'middle_name' => null,
        'last_name' => 'Santos',
        'school' => 'Old School',
        'required_minutes' => 480 * 60,
        'start_date' => '2026-06-01',
    ]);

    $this->patchJson("/api/v1/admin/interns/{$intern->id}", [
        'first_name' => 'Ana Maria',
        'school' => 'New University',
        'required_hours' => 600,
        'reason' => 'Updated endorsement letter with 600 hours requirement.',
    ])
        ->assertOk()
        ->assertJsonPath('data.name', 'Ana Maria Santos')
        ->assertJsonPath('data.intern_profile.school', 'New University')
        ->assertJsonPath('data.intern_profile.required_minutes', 36000)
        ->assertJsonPath('data.intern_profile.required_hours', 600);

    $this->assertDatabaseHas('intern_profiles', [
        'id' => $profile->id,
        'school' => 'New University',
        'required_minutes' => 36000,
    ]);

    /** @var AuditLog|null $audit */
    $audit = AuditLog::query()
        ->where('action', 'intern.updated')
        ->where('subject_id', $intern->id)
        ->first();

    expect($audit)->not->toBeNull();
    expect($audit->user_id)->toBe($admin->id);
    expect($audit->old_values)->toMatchArray([
        'first_name' => 'Ana',
        'school' => 'Old School',
        'required_minutes' => 28800,
        'required_hours' => 480,
    ]);
    expect($audit->new_values)->toMatchArray([
        'first_name' => 'Ana Maria',
        'school' => 'New University',
        'required_minutes' => 36000,
        'required_hours' => 600,
    ]);
});

it('deactivates and reactivates an intern account, revokes tokens on disable, and writes audit logs', function (): void {
    $admin = User::factory()->admin()->create();
    Sanctum::actingAs($admin);

    $intern = User::factory()->intern()->create([
        'email' => 'active-intern@example.com',
        'password' => 'secret1234',
        'account_status' => AccountStatus::Active,
    ]);
    InternProfile::factory()->for($intern)->create();
    $intern->createToken('web');

    expect($intern->tokens()->count())->toBe(1);

    $this->patchJson("/api/v1/admin/interns/{$intern->id}/status", [
        'account_status' => AccountStatus::Disabled->value,
    ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['reason']);

    $this->patchJson("/api/v1/admin/interns/{$intern->id}/status", [
        'account_status' => AccountStatus::Disabled->value,
        'reason' => 'Intern withdrew from the OJT program.',
    ])
        ->assertOk()
        ->assertJsonPath('data.account_status', AccountStatus::Disabled->value);

    expect($intern->fresh()->tokens()->count())->toBe(0);

    $this->assertDatabaseHas('audit_logs', [
        'user_id' => $admin->id,
        'action' => 'intern.deactivated',
        'subject_type' => User::class,
        'subject_id' => $intern->id,
        'reason' => 'Intern withdrew from the OJT program.',
    ]);

    $this->postJson('/api/v1/auth/login', [
        'email' => 'active-intern@example.com',
        'password' => 'secret1234',
    ])->assertForbidden();

    Sanctum::actingAs($admin);

    $this->patchJson("/api/v1/admin/interns/{$intern->id}/status", [
        'account_status' => AccountStatus::Active->value,
    ])
        ->assertOk()
        ->assertJsonPath('data.account_status', AccountStatus::Active->value);

    $this->assertDatabaseHas('audit_logs', [
        'user_id' => $admin->id,
        'action' => 'intern.activated',
        'subject_type' => User::class,
        'subject_id' => $intern->id,
    ]);
});

it('forbids non-admin users from accessing intern management endpoints', function (): void {
    $intern = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
    InternProfile::factory()->for($intern)->create();
    Sanctum::actingAs($intern);

    $this->getJson('/api/v1/admin/interns')->assertForbidden();
    $this->getJson("/api/v1/admin/interns/{$intern->id}")->assertForbidden();
    $this->patchJson("/api/v1/admin/interns/{$intern->id}", ['school' => 'Hacked'])->assertForbidden();
    $this->patchJson("/api/v1/admin/interns/{$intern->id}/status", [
        'account_status' => AccountStatus::Disabled->value,
        'reason' => 'Not allowed',
    ])->assertForbidden();
});

it('includes credited OJT progress and remaining hours on the admin intern list while excluding non-crediting holidays', function (): void {
    $admin = User::factory()->admin()->create();
    Sanctum::actingAs($admin);

    $intern = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
    $profile = InternProfile::factory()->for($intern)->create([
        'required_minutes' => 500 * 60,
        'ojt_status' => OjtStatus::Ongoing,
    ]);

    $schedule = App\Models\WorkSchedule::create([
        'name' => 'Default Schedule',
        'effective_from' => '2026-01-01',
        'working_days' => '1,2,3,4,5',
        'morning_in_opens' => '07:00:00',
        'morning_in_late_after' => '08:00:00',
        'morning_out_opens' => '12:00:00',
        'afternoon_in_opens' => '12:45:00',
        'afternoon_start' => '13:00:00',
        'afternoon_in_late_after' => '13:15:00',
        'afternoon_out_opens' => '18:00:00',
        'day_closes' => '19:00:00',
        'grace_minutes' => 0,
        'min_scan_gap_minutes' => 2,
        'required_minutes_per_day' => 600,
        'max_minutes_per_day' => 600,
        'created_by' => $admin->id,
    ]);

    AttendanceDay::create([
        'intern_profile_id' => $profile->id,
        'work_date' => '2026-12-10',
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangement::FullDay,
        'rendered_minutes' => 100 * 60,
        'undertime_minutes' => 0,
        'status' => AttendanceStatus::Present,
    ]);

    // Non-crediting active holiday must not be counted toward completed hours.
    Holiday::create([
        'holiday_date' => '2026-12-11',
        'name' => 'Non-Crediting Holiday',
        'type' => HolidayType::Regular,
        'attendance_required' => false,
        'counts_toward_hours' => false,
        'is_active' => true,
        'created_by' => $admin->id,
    ]);

    AttendanceDay::create([
        'intern_profile_id' => $profile->id,
        'work_date' => '2026-12-11',
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangement::FullDay,
        'rendered_minutes' => 480,
        'undertime_minutes' => 0,
        'status' => AttendanceStatus::Present,
    ]);

    $this->getJson('/api/v1/admin/interns')
        ->assertOk()
        ->assertJsonPath('data.0.intern_profile.required_hours', 500)
        ->assertJsonPath('data.0.intern_profile.completed_minutes', 6000)
        ->assertJsonPath('data.0.intern_profile.completed_hours', 100)
        ->assertJsonPath('data.0.intern_profile.remaining_minutes', 24000)
        ->assertJsonPath('data.0.intern_profile.remaining_hours', 400)
        ->assertJsonPath('data.0.intern_profile.progress_percent', 20);

    $this->getJson("/api/v1/admin/interns/{$intern->id}")
        ->assertOk()
        ->assertJsonPath('data.intern_profile.completed_hours', 100)
        ->assertJsonPath('data.intern_profile.remaining_hours', 400)
        ->assertJsonPath('data.intern_profile.progress_percent', 20);
});

it('includes completed DTR and OJT progress summary on admin interns index (TC-145)', function (): void {
    $admin = User::factory()->admin()->create();
    Sanctum::actingAs($admin);

    $today = Carbon\CarbonImmutable::now('Asia/Manila')->toDateString();
    $schedule = App\Models\WorkSchedule::create([
        'name' => 'Default Schedule',
        'effective_from' => '2026-01-01',
        'working_days' => '1,2,3,4,5',
        'morning_in_opens' => '07:00:00',
        'morning_in_late_after' => '08:00:00',
        'morning_out_opens' => '12:00:00',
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

    $activeIntern1 = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
    $profile1 = InternProfile::factory()->for($activeIntern1)->create([
        'intern_code' => 'OJT-2026-9001',
        'ojt_status' => OjtStatus::Ongoing,
    ]);

    $activeIntern2 = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
    $profile2 = InternProfile::factory()->for($activeIntern2)->create([
        'intern_code' => 'OJT-2026-9002',
        'ojt_status' => OjtStatus::Completed,
    ]);

    AttendanceDay::create([
        'intern_profile_id' => $profile1->id,
        'work_date' => $today,
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangement::FullDay,
        'rendered_minutes' => 480,
        'undertime_minutes' => 0,
        'status' => AttendanceStatus::Present,
    ]);

    AttendanceDay::create([
        'intern_profile_id' => $profile2->id,
        'work_date' => $today,
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangement::FullDay,
        'rendered_minutes' => 0,
        'undertime_minutes' => 0,
        'status' => AttendanceStatus::Incomplete,
    ]);

    $this->getJson('/api/v1/admin/interns')
        ->assertOk()
        ->assertJsonPath('summary.total_interns', 2)
        ->assertJsonPath('summary.active_interns', 2)
        ->assertJsonPath('summary.completed_ojt', 1)
        ->assertJsonPath('summary.today_completed_dtr', 1)
        ->assertJsonPath('summary.today_incomplete_dtr', 1);
});
