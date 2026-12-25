<?php

declare(strict_types=1);

use App\Enums\AccountStatus;
use App\Enums\AttendanceArrangement as AttendanceArrangementEnum;
use App\Enums\AttendanceSession;
use App\Enums\AttendanceStatus;
use App\Enums\HolidayType;
use App\Enums\OjtStatus;
use App\Enums\ScanMethod;
use App\Models\AttendanceDay;
use App\Models\AttendanceScan;
use App\Models\AuditLog;
use App\Models\Holiday;
use App\Models\InternProfile;
use App\Models\User;
use App\Models\WorkSchedule;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

/**
 * Helper to create a standard Mon-Fri 08:00-17:00 schedule effective from 2026-01-01.
 */
function createAttendanceTestSchedule(User $admin): WorkSchedule
{
    return WorkSchedule::create([
        'name' => 'Standard DSWD Schedule',
        'effective_from' => '2026-01-01',
        'working_days' => '1,2,3,4,5',
        'morning_in_opens' => '07:00:00',
        'morning_in_late_after' => '08:00:00',
        'morning_out_opens' => '12:00:00',
        'afternoon_in_opens' => '12:30:00',
        'afternoon_in_late_after' => '13:00:00',
        'afternoon_out_opens' => '17:00:00',
        'day_closes' => '19:00:00',
        'grace_minutes' => 15,
        'required_minutes_per_day' => 480,
        'max_minutes_per_day' => 480,
        'created_by' => $admin->id,
    ]);
}

it('enforces authentication and admin role guards on all admin attendance endpoints', function (): void {
    $admin = User::factory()->admin()->create();
    $schedule = createAttendanceTestSchedule($admin);

    $internUser = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
    $profile = InternProfile::factory()->for($internUser)->create();

    $day = AttendanceDay::create([
        'intern_profile_id' => $profile->id,
        'work_date' => '2026-06-08',
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangementEnum::FullDay,
        'status' => AttendanceStatus::Incomplete,
        'rendered_minutes' => 0,
    ]);

    $scan = AttendanceScan::create([
        'attendance_day_id' => $day->id,
        'scan_type' => AttendanceSession::MorningIn,
        'recorded_at' => CarbonImmutable::parse('2026-06-08 08:00:00', 'Asia/Manila')->utc(),
        'method' => ScanMethod::Qr,
        'is_late' => false,
        'recorded_by' => $admin->id,
        'is_voided' => false,
    ]);

    // Unauthenticated callers receive 401.
    $this->getJson('/api/v1/admin/attendance')->assertUnauthorized();
    $this->getJson('/api/v1/admin/attendance/missing')->assertUnauthorized();
    $this->postJson('/api/v1/admin/attendance/manual', [])->assertUnauthorized();
    $this->postJson("/api/v1/admin/attendance/{$scan->id}/correct", [])->assertUnauthorized();

    // Intern callers receive 403.
    Sanctum::actingAs($internUser);
    $this->getJson('/api/v1/admin/attendance')->assertForbidden();
    $this->getJson('/api/v1/admin/attendance/missing')->assertForbidden();
    $this->postJson('/api/v1/admin/attendance/manual', [])->assertForbidden();
    $this->postJson("/api/v1/admin/attendance/{$scan->id}/correct", [])->assertForbidden();
});

it('lists attendance days and filters by search, date, status, incomplete_only, and intern_id', function (): void {
    $admin = User::factory()->admin()->create();
    $schedule = createAttendanceTestSchedule($admin);
    Sanctum::actingAs($admin);

    $userA = User::factory()->intern()->create(['name' => 'Maria Santos', 'account_status' => AccountStatus::Active]);
    $profileA = InternProfile::factory()->for($userA)->create([
        'intern_code' => 'OJT-2026-0001',
        'first_name' => 'Maria',
        'last_name' => 'Santos',
    ]);

    $userB = User::factory()->intern()->create(['name' => 'Juan Dela Cruz', 'account_status' => AccountStatus::Active]);
    $profileB = InternProfile::factory()->for($userB)->create([
        'intern_code' => 'OJT-2026-0002',
        'first_name' => 'Juan',
        'last_name' => 'Dela Cruz',
    ]);

    $dayA = AttendanceDay::create([
        'intern_profile_id' => $profileA->id,
        'work_date' => '2026-06-08',
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangementEnum::FullDay,
        'status' => AttendanceStatus::Present,
        'rendered_minutes' => 480,
    ]);

    AttendanceScan::create([
        'attendance_day_id' => $dayA->id,
        'scan_type' => AttendanceSession::MorningIn,
        'recorded_at' => CarbonImmutable::parse('2026-06-08 08:00:00', 'Asia/Manila')->utc(),
        'method' => ScanMethod::Qr,
        'is_late' => false,
        'recorded_by' => $admin->id,
        'is_voided' => false,
    ]);

    $dayB = AttendanceDay::create([
        'intern_profile_id' => $profileB->id,
        'work_date' => '2026-06-09',
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangementEnum::FullDay,
        'status' => AttendanceStatus::Incomplete,
        'rendered_minutes' => 0,
    ]);

    AttendanceScan::create([
        'attendance_day_id' => $dayB->id,
        'scan_type' => AttendanceSession::MorningIn,
        'recorded_at' => CarbonImmutable::parse('2026-06-09 08:25:00', 'Asia/Manila')->utc(),
        'method' => ScanMethod::Qr,
        'is_late' => true,
        'recorded_by' => $admin->id,
        'is_voided' => false,
    ]);

    // Search by intern_code.
    $this->getJson('/api/v1/admin/attendance?search=OJT-2026-0001')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.intern.intern_code', 'OJT-2026-0001')
        ->assertJsonPath('data.0.morning_in.recorded_time_24', '08:00')
        ->assertJsonPath('data.0.rendered_hours', 8);

    // Search by name.
    $this->getJson('/api/v1/admin/attendance?search=dela cruz')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.intern.intern_code', 'OJT-2026-0002');

    // Filter by exact date.
    $this->getJson('/api/v1/admin/attendance?date=2026-06-08')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $dayA->id);

    // Filter by status.
    $this->getJson('/api/v1/admin/attendance?status=present')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $dayA->id);

    // Filter by incomplete_only.
    $this->getJson('/api/v1/admin/attendance?incomplete_only=true')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $dayB->id);

    // Filter by intern_id.
    $this->getJson("/api/v1/admin/attendance?intern_id={$profileB->id}")
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $dayB->id);

    // Filter by `to` alone without `from` succeeds, while `from > to` fails with 422.
    $this->getJson('/api/v1/admin/attendance?to=2026-12-10')
        ->assertOk()
        ->assertJsonCount(2, 'data');

    $this->getJson('/api/v1/admin/attendance?from=2026-06-10&to=2026-06-08')
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['to']);
});

it('returns incomplete and absent interns on a working day and excludes absent interns on a non-working holiday', function (): void {
    $admin = User::factory()->admin()->create();
    $schedule = createAttendanceTestSchedule($admin);
    Sanctum::actingAs($admin);

    $completeUser = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
    $completeProfile = InternProfile::factory()->for($completeUser)->create(['intern_code' => 'OJT-2026-0001']);

    $incompleteUser = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
    $incompleteProfile = InternProfile::factory()->for($incompleteUser)->create(['intern_code' => 'OJT-2026-0002']);

    $absentUser = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
    $absentProfile = InternProfile::factory()->for($absentUser)->create(['intern_code' => 'OJT-2026-0003']);

    // Active intern who already completed OJT must not be flagged absent on future working days.
    $completedOjtUser = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
    InternProfile::factory()->for($completedOjtUser)->create([
        'intern_code' => 'OJT-2026-0004',
        'ojt_status' => OjtStatus::Completed,
        'completed_at' => CarbonImmutable::parse('2026-06-05 17:00:00', 'Asia/Manila')->utc(),
    ]);

    // Monday 2026-06-08: one present, one incomplete, one absent.
    AttendanceDay::create([
        'intern_profile_id' => $completeProfile->id,
        'work_date' => '2026-06-08',
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangementEnum::FullDay,
        'status' => AttendanceStatus::Present,
        'rendered_minutes' => 480,
    ]);

    $incompleteDay = AttendanceDay::create([
        'intern_profile_id' => $incompleteProfile->id,
        'work_date' => '2026-06-08',
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangementEnum::FullDay,
        'status' => AttendanceStatus::Incomplete,
        'rendered_minutes' => 0,
    ]);

    AttendanceScan::create([
        'attendance_day_id' => $incompleteDay->id,
        'scan_type' => AttendanceSession::MorningIn,
        'recorded_at' => CarbonImmutable::parse('2026-06-08 08:00:00', 'Asia/Manila')->utc(),
        'method' => ScanMethod::Qr,
        'is_late' => false,
        'recorded_by' => $admin->id,
        'is_voided' => false,
    ]);

    $this->getJson('/api/v1/admin/attendance/missing?date=2026-06-08')
        ->assertOk()
        ->assertJsonPath('data.date', '2026-06-08')
        ->assertJsonPath('data.is_holiday', false)
        ->assertJsonPath('data.is_working_day', true)
        ->assertJsonCount(2, 'data.records')
        ->assertJsonPath('data.records.0.type', 'incomplete')
        ->assertJsonPath('data.records.0.intern.intern_code', 'OJT-2026-0002')
        ->assertJsonPath('data.records.0.missing_sessions', ['morning_out', 'afternoon_in', 'afternoon_out'])
        ->assertJsonPath('data.records.1.type', 'absent')
        ->assertJsonPath('data.records.1.intern.intern_code', 'OJT-2026-0003');

    // Friday 2026-06-12: Independence Day (non-working holiday) excludes absent interns.
    Holiday::create([
        'holiday_date' => '2026-06-12',
        'name' => 'Independence Day',
        'type' => HolidayType::Regular,
        'attendance_required' => false,
        'counts_toward_hours' => false,
        'created_by' => $admin->id,
    ]);

    $this->getJson('/api/v1/admin/attendance/missing?date=2026-06-12')
        ->assertOk()
        ->assertJsonPath('data.is_holiday', true)
        ->assertJsonPath('data.holiday_name', 'Independence Day')
        ->assertJsonCount(0, 'data.records');
});

it('records manual attendance with validation, late detection, progress update, audit log, and voided chain support', function (): void {
    $admin = User::factory()->admin()->create();
    createAttendanceTestSchedule($admin);
    Sanctum::actingAs($admin);

    $internUser = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
    $profile = InternProfile::factory()->for($internUser)->create([
        'required_minutes' => 480,
        'ojt_status' => OjtStatus::Ongoing,
    ]);

    // Missing or short reason fails validation.
    $this->postJson('/api/v1/admin/attendance/manual', [
        'intern_profile_id' => $profile->id,
        'work_date' => '2026-06-08',
        'scan_type' => AttendanceSession::MorningIn->value,
        'recorded_time' => '08:20',
        'reason' => 'abc',
    ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['reason']);

    // Valid manual entry computes is_late (08:20 > 08:15) and writes audit log.
    $response = $this->postJson('/api/v1/admin/attendance/manual', [
        'intern_profile_id' => $profile->id,
        'work_date' => '2026-06-08',
        'scan_type' => AttendanceSession::MorningIn->value,
        'recorded_time' => '08:20',
        'reason' => 'Scanner offline during morning rush',
    ])
        ->assertCreated()
        ->assertJsonPath('data.status', AttendanceStatus::Incomplete->value)
        ->assertJsonPath('data.morning_in.recorded_time_24', '08:20')
        ->assertJsonPath('data.morning_in.is_late', true)
        ->assertJsonPath('data.morning_in.method', ScanMethod::Manual->value);

    $firstScanId = (int) $response->json('data.morning_in.id');

    $audit = AuditLog::query()->where('action', 'attendance.manual_created')->first();
    expect($audit)->not->toBeNull();
    expect($audit->reason)->toBe('Scanner offline during morning rush');
    expect($audit->new_values['scan_id'])->toBe($firstScanId);

    // Duplicate active session is rejected with 422.
    $this->postJson('/api/v1/admin/attendance/manual', [
        'intern_profile_id' => $profile->id,
        'work_date' => '2026-06-08',
        'scan_type' => AttendanceSession::MorningIn->value,
        'recorded_time' => '08:05',
        'reason' => 'Attempting duplicate morning in',
    ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['scan_type']);

    // Void the first scan, then record manual MorningIn again: it should chain onto the voided tail cleanly.
    $voidResponse = $this->postJson("/api/v1/admin/attendance/{$firstScanId}/correct", [
        'is_voided' => true,
        'reason' => 'Wrong intern selected initially',
    ])->assertOk();

    $voidScanId = (int) collect($voidResponse->json('data.scans'))->last()['id'];

    $this->postJson('/api/v1/admin/attendance/manual', [
        'intern_profile_id' => $profile->id,
        'work_date' => '2026-06-08',
        'scan_type' => AttendanceSession::MorningIn->value,
        'recorded_time' => '08:00',
        'reason' => 'Re-recording verified morning arrival',
    ])
        ->assertCreated()
        ->assertJsonPath('data.morning_in.recorded_time_24', '08:00')
        ->assertJsonPath('data.morning_in.is_late', false);

    $reRecordedScan = AttendanceScan::query()->orderByDesc('id')->first();
    expect($reRecordedScan?->corrects_scan_id)->toBe($voidScanId);
    expect($reRecordedScan?->method)->toBe(ScanMethod::Manual);

    // Complete remaining sessions to reach 480 minutes and verify OJT completion updates.
    $this->postJson('/api/v1/admin/attendance/manual', [
        'intern_profile_id' => $profile->id,
        'work_date' => '2026-06-08',
        'scan_type' => AttendanceSession::MorningOut->value,
        'recorded_time' => '12:00',
        'reason' => 'Manual morning time out entry',
    ])->assertCreated();

    $this->postJson('/api/v1/admin/attendance/manual', [
        'intern_profile_id' => $profile->id,
        'work_date' => '2026-06-08',
        'scan_type' => AttendanceSession::AfternoonIn->value,
        'recorded_time' => '13:00',
        'reason' => 'Manual afternoon time in entry',
    ])->assertCreated();

    $this->postJson('/api/v1/admin/attendance/manual', [
        'intern_profile_id' => $profile->id,
        'work_date' => '2026-06-08',
        'scan_type' => AttendanceSession::AfternoonOut->value,
        'recorded_time' => '17:00',
        'reason' => 'Manual afternoon time out entry',
    ])
        ->assertCreated()
        ->assertJsonPath('data.status', AttendanceStatus::Present->value)
        ->assertJsonPath('data.rendered_minutes', 480);

    $profile->refresh();
    expect($profile->ojt_status)->toBe(OjtStatus::Completed);
    expect($profile->completed_at)->not->toBeNull();
});

it('corrects and voids scans immutably, recalculates OJT completion status, writes audit logs, and blocks superseded scans', function (): void {
    $admin = User::factory()->admin()->create();
    createAttendanceTestSchedule($admin);
    Sanctum::actingAs($admin);

    $internUser = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
    $profile = InternProfile::factory()->for($internUser)->create([
        'required_minutes' => 480,
        'ojt_status' => OjtStatus::Ongoing,
    ]);

    // Seed a complete 8-hour day via manual entries so intern reaches Completed status.
    $morningInRes = $this->postJson('/api/v1/admin/attendance/manual', [
        'intern_profile_id' => $profile->id,
        'work_date' => '2026-06-08',
        'scan_type' => AttendanceSession::MorningIn->value,
        'recorded_time' => '08:25',
        'reason' => 'Manual morning in entry',
    ])->assertCreated();

    $originalScanId = (int) $morningInRes->json('data.morning_in.id');
    $originalScanBefore = AttendanceScan::query()->findOrFail($originalScanId);

    $this->postJson('/api/v1/admin/attendance/manual', [
        'intern_profile_id' => $profile->id,
        'work_date' => '2026-06-08',
        'scan_type' => AttendanceSession::MorningOut->value,
        'recorded_time' => '12:00',
        'reason' => 'Manual morning out entry',
    ])->assertCreated();

    $this->postJson('/api/v1/admin/attendance/manual', [
        'intern_profile_id' => $profile->id,
        'work_date' => '2026-06-08',
        'scan_type' => AttendanceSession::AfternoonIn->value,
        'recorded_time' => '13:00',
        'reason' => 'Manual afternoon in entry',
    ])->assertCreated();

    $afternoonOutRes = $this->postJson('/api/v1/admin/attendance/manual', [
        'intern_profile_id' => $profile->id,
        'work_date' => '2026-06-08',
        'scan_type' => AttendanceSession::AfternoonOut->value,
        'recorded_time' => '17:00',
        'reason' => 'Manual afternoon out entry',
    ])->assertCreated();

    $afternoonOutScanId = (int) $afternoonOutRes->json('data.afternoon_out.id');

    // Missing reason fails validation.
    $this->postJson("/api/v1/admin/attendance/{$originalScanId}/correct", [
        'recorded_time' => '08:00',
    ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['reason']);

    // Correct MorningIn from 08:25 (late) to 08:00 (on time) -> day reaches 480m and status becomes Present, intern Completed.
    $correctedRes = $this->postJson("/api/v1/admin/attendance/{$originalScanId}/correct", [
        'recorded_time' => '08:00',
        'reason' => 'Verified arrival on supervisor logbook',
    ])
        ->assertOk()
        ->assertJsonPath('data.status', AttendanceStatus::Present->value)
        ->assertJsonPath('data.rendered_minutes', 480)
        ->assertJsonPath('data.morning_in.recorded_time_24', '08:00')
        ->assertJsonPath('data.morning_in.is_late', false)
        ->assertJsonPath('data.morning_in.method', ScanMethod::Correction->value);

    $correctedScanId = (int) $correctedRes->json('data.morning_in.id');
    expect($correctedScanId)->not->toBe($originalScanId);

    // Original scan row remains completely untouched (immutable).
    $originalScanAfter = AttendanceScan::query()->findOrFail($originalScanId);
    expect($originalScanAfter->recorded_at->toIso8601String())->toBe($originalScanBefore->recorded_at->toIso8601String());
    expect($originalScanAfter->is_late)->toBeTrue();
    expect($originalScanAfter->is_voided)->toBeFalse();

    $correctedScan = AttendanceScan::query()->findOrFail($correctedScanId);
    expect($correctedScan->corrects_scan_id)->toBe($originalScanId);
    expect($correctedScan->method)->toBe(ScanMethod::Correction);

    $profile->refresh();
    expect($profile->ojt_status)->toBe(OjtStatus::Completed);

    // Audit log captured both old_values and new_values.
    $audit = AuditLog::query()->where('action', 'attendance.corrected')->latest('id')->first();
    expect($audit)->not->toBeNull();
    expect($audit->old_values['scan_id'])->toBe($originalScanId);
    expect($audit->old_values['is_late'])->toBeTrue();
    expect($audit->new_values['scan_id'])->toBe($correctedScanId);
    expect($audit->new_values['is_late'])->toBeFalse();
    expect($audit->reason)->toBe('Verified arrival on supervisor logbook');

    // Correcting an already-superseded scan is rejected with 422.
    $this->postJson("/api/v1/admin/attendance/{$originalScanId}/correct", [
        'recorded_time' => '07:55',
        'reason' => 'Trying to branch from superseded scan',
    ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['scan']);

    // Voiding AfternoonOut drops rendered minutes from 480 to 240 and moves intern from Completed back to Ongoing.
    $voidRes = $this->postJson("/api/v1/admin/attendance/{$afternoonOutScanId}/correct", [
        'is_voided' => true,
        'reason' => 'Erroneous afternoon out entry voided',
    ])
        ->assertOk()
        ->assertJsonPath('data.status', AttendanceStatus::Incomplete->value)
        ->assertJsonPath('data.rendered_minutes', 240)
        ->assertJsonPath('data.afternoon_out', null);

    $profile->refresh();
    expect($profile->ojt_status)->toBe(OjtStatus::Ongoing);
    expect($profile->completed_at)->toBeNull();

    // Re-voiding an already-voided scan returns 422 and does not append a duplicate scan or audit row.
    $voidedScanId = (int) collect($voidRes->json('data.scans'))->last()['id'];
    $scanCountBefore = AttendanceScan::query()->count();
    $auditCountBefore = AuditLog::query()->count();

    $this->postJson("/api/v1/admin/attendance/{$voidedScanId}/correct", [
        'is_voided' => true,
        'reason' => 'Attempting to void an already voided scan',
    ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['is_voided']);

    expect(AttendanceScan::query()->count())->toBe($scanCountBefore);
    expect(AuditLog::query()->count())->toBe($auditCountBefore);
});

it('rejects out-of-order timestamps on manual attendance and corrections (TC-174)', function (): void {
    $admin = User::factory()->admin()->create();
    createAttendanceTestSchedule($admin);
    Sanctum::actingAs($admin);

    $internUser = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
    $profile = InternProfile::factory()->for($internUser)->create([
        'required_minutes' => 480,
        'ojt_status' => OjtStatus::Ongoing,
    ]);

    // Record valid Morning In at 08:00.
    $this->postJson('/api/v1/admin/attendance/manual', [
        'intern_profile_id' => $profile->id,
        'work_date' => '2026-06-08',
        'scan_type' => AttendanceSession::MorningIn->value,
        'recorded_time' => '08:00',
        'reason' => 'Manual morning time-in',
    ])->assertCreated();

    // Manual Morning Out at 07:30 (< 08:00) must be rejected.
    $this->postJson('/api/v1/admin/attendance/manual', [
        'intern_profile_id' => $profile->id,
        'work_date' => '2026-06-08',
        'scan_type' => AttendanceSession::MorningOut->value,
        'recorded_time' => '07:30',
        'reason' => 'Invalid earlier morning out',
    ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['recorded_time']);

    // Record valid Morning Out at 12:00.
    $outResponse = $this->postJson('/api/v1/admin/attendance/manual', [
        'intern_profile_id' => $profile->id,
        'work_date' => '2026-06-08',
        'scan_type' => AttendanceSession::MorningOut->value,
        'recorded_time' => '12:00',
        'reason' => 'Manual lunch out',
    ])->assertCreated();

    $morningOutId = (int) $outResponse->json('data.morning_out.id');

    // Correcting Morning Out to 07:45 (< 08:00 Morning In) must be rejected.
    $this->postJson("/api/v1/admin/attendance/{$morningOutId}/correct", [
        'recorded_time' => '07:45',
        'reason' => 'Attempt invalid chronological correction',
    ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['recorded_time']);

    // Voiding the Morning Out scan remains allowed.
    $this->postJson("/api/v1/admin/attendance/{$morningOutId}/correct", [
        'is_voided' => true,
        'reason' => 'Void duplicate manual entry',
    ])->assertOk();
});

it('sorts admin attendance chronologically across months using actual date values (TC-136)', function (): void {
    $admin = User::factory()->admin()->create();
    $schedule = createAttendanceTestSchedule($admin);
    Sanctum::actingAs($admin);

    $internUser = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
    $profile = InternProfile::factory()->for($internUser)->create([
        'required_minutes' => 480,
        'ojt_status' => OjtStatus::Ongoing,
    ]);

    foreach (['2026-12-01', '2026-01-15', '2026-02-02'] as $workDate) {
        AttendanceDay::create([
            'intern_profile_id' => $profile->id,
            'work_date' => $workDate,
            'work_schedule_id' => $schedule->id,
            'arrangement' => AttendanceArrangementEnum::FullDay,
            'status' => AttendanceStatus::Present,
            'rendered_minutes' => 480,
            'undertime_minutes' => 0,
        ]);
    }

    // Ascending chronological sort across months (Jan -> Feb -> Dec, never alphabetical).
    $ascResponse = $this->getJson('/api/v1/admin/attendance?sort_by=work_date&sort_dir=asc&per_page=5')
        ->assertOk();

    expect(array_column($ascResponse->json('data'), 'work_date'))
        ->toBe(['2026-01-15', '2026-02-02', '2026-12-01']);

    // Descending chronological sort across months (Dec -> Feb -> Jan) with per_page=100.
    $descResponse = $this->getJson('/api/v1/admin/attendance?sort_by=work_date&sort_dir=desc&per_page=100')
        ->assertOk();

    expect(array_column($descResponse->json('data'), 'work_date'))
        ->toBe(['2026-12-01', '2026-02-02', '2026-01-15']);
});
