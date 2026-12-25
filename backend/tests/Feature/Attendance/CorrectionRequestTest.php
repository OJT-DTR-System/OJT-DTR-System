<?php

declare(strict_types=1);

use App\Enums\AccountStatus;
use App\Enums\AttendanceArrangement;
use App\Enums\AttendanceSession;
use App\Enums\AttendanceStatus;
use App\Enums\CorrectionRequestStatus;
use App\Enums\OjtStatus;
use App\Enums\ScanMethod;
use App\Enums\UserRole;
use App\Models\AttendanceCorrectionRequest;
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

function createCorrectionRequestFixture(): array
{
    $admin = User::factory()->create([
        'name' => 'Admin Reviewer',
        'role' => UserRole::Admin,
        'account_status' => AccountStatus::Active,
    ]);

    $schedule = WorkSchedule::create([
        'name' => 'Default Schedule',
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
        'min_scan_gap_minutes' => 2,
        'required_minutes_per_day' => 600,
        'max_minutes_per_day' => 600,
        'created_by' => $admin->id,
    ]);

    $internUser = User::factory()->create([
        'name' => 'Juan Dela Cruz',
        'role' => UserRole::Intern,
        'account_status' => AccountStatus::Active,
    ]);

    $intern = InternProfile::create([
        'user_id' => $internUser->id,
        'intern_code' => 'OJT-2026-0001',
        'first_name' => 'Juan',
        'last_name' => 'Dela Cruz',
        'school' => 'USTP',
        'course' => 'BSIT',
        'required_minutes' => 30000,
        'start_date' => '2026-01-01',
        'expected_end_date' => '2026-06-30',
        'ojt_status' => OjtStatus::Ongoing,
        'approved_by' => $admin->id,
        'approved_at' => now(),
    ]);

    return [$admin, $schedule, $internUser, $intern];
}

it('allows an approved intern to submit and list only their own correction requests', function (): void {
    [$admin, , $internUser, $intern] = createCorrectionRequestFixture();

    $otherInternUser = User::factory()->create([
        'role' => UserRole::Intern,
        'account_status' => AccountStatus::Active,
    ]);
    $otherIntern = InternProfile::create([
        'user_id' => $otherInternUser->id,
        'intern_code' => 'OJT-2026-0002',
        'first_name' => 'Maria',
        'last_name' => 'Santos',
        'school' => 'XU',
        'course' => 'BSCS',
        'required_minutes' => 30000,
        'start_date' => '2026-01-01',
        'expected_end_date' => '2026-06-30',
        'ojt_status' => OjtStatus::Ongoing,
        'approved_by' => $admin->id,
        'approved_at' => now(),
    ]);

    AttendanceCorrectionRequest::create([
        'intern_profile_id' => $otherIntern->id,
        'work_date' => '2026-12-18',
        'scan_type' => AttendanceSession::MorningOut,
        'requested_time' => '12:00:00',
        'reason' => 'Other intern request',
        'status' => CorrectionRequestStatus::Pending,
    ]);

    Sanctum::actingAs($internUser, ['session:web']);

    // Submit valid correction request
    $this->postJson('/api/v1/intern/me/correction-requests', [
        'work_date' => '2026-12-18',
        'scan_type' => 'afternoon_out',
        'requested_time' => '18:00',
        'reason' => 'Accidentally scanned early after lunch break.',
    ])
        ->assertCreated()
        ->assertJsonPath('data.status', 'pending')
        ->assertJsonPath('data.scan_type', 'afternoon_out')
        ->assertJsonPath('data.requested_time', '18:00');

    // Duplicate pending for same date and session is blocked
    $this->postJson('/api/v1/intern/me/correction-requests', [
        'work_date' => '2026-12-18',
        'scan_type' => 'afternoon_out',
        'requested_time' => '18:05',
        'reason' => 'Duplicate submission attempt.',
    ])->assertUnprocessable()->assertJsonValidationErrors(['scan_type']);

    // Future date is blocked
    $futureDate = CarbonImmutable::now('Asia/Manila')->addDay()->toDateString();
    $this->postJson('/api/v1/intern/me/correction-requests', [
        'work_date' => $futureDate,
        'scan_type' => 'morning_in',
        'requested_time' => '08:00',
        'reason' => 'Future date should fail validation.',
    ])->assertUnprocessable()->assertJsonValidationErrors(['work_date']);

    // Listing returns only own requests
    $this->getJson('/api/v1/intern/me/correction-requests')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.intern_profile_id', $intern->id);

    // Intern cannot access admin correction-request endpoint
    $this->getJson('/api/v1/admin/attendance/correction-requests')->assertForbidden();
});

it('allows admin to approve a missing-scan request and creates an audited manual entry', function (): void {
    [$admin, , , $intern] = createCorrectionRequestFixture();

    $requestModel = AttendanceCorrectionRequest::create([
        'intern_profile_id' => $intern->id,
        'work_date' => '2026-12-17',
        'scan_type' => AttendanceSession::MorningIn,
        'requested_time' => '08:00:00',
        'reason' => 'Scanner camera froze during morning arrival.',
        'status' => CorrectionRequestStatus::Pending,
    ]);

    Sanctum::actingAs($admin, ['admin:full']);

    $this->postJson("/api/v1/admin/attendance/correction-requests/{$requestModel->id}/approve", [
        'recorded_time' => '08:00',
        'admin_notes' => 'Verified with supervisor logbook.',
    ])
        ->assertOk()
        ->assertJsonPath('data.status', 'approved')
        ->assertJsonPath('data.admin_notes', 'Verified with supervisor logbook.');

    expect(AttendanceScan::query()->where('scan_type', AttendanceSession::MorningIn)->count())->toBe(1);
    expect(AuditLog::query()->where('action', 'attendance.correction_request_approved')->exists())->toBeTrue();
    expect(AuditLog::query()->where('action', 'attendance.manual_created')->exists())->toBeTrue();

    // Re-approving an already reviewed request returns 422
    $this->postJson("/api/v1/admin/attendance/correction-requests/{$requestModel->id}/approve", [])
        ->assertUnprocessable();
});

it('allows admin to approve an existing-scan request by appending an immutable correction', function (): void {
    [$admin, $schedule, , $intern] = createCorrectionRequestFixture();

    $day = AttendanceDay::create([
        'intern_profile_id' => $intern->id,
        'work_date' => '2026-12-17',
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangement::FullDay,
        'status' => AttendanceStatus::Incomplete,
        'rendered_minutes' => 0,
    ]);

    $originalScan = AttendanceScan::create([
        'attendance_day_id' => $day->id,
        'scan_type' => AttendanceSession::AfternoonOut,
        'recorded_at' => CarbonImmutable::parse('2026-12-17 13:05:00', 'Asia/Manila')->utc(),
        'method' => ScanMethod::Qr,
        'is_late' => false,
        'is_voided' => false,
    ]);

    $requestModel = AttendanceCorrectionRequest::create([
        'intern_profile_id' => $intern->id,
        'work_date' => '2026-12-17',
        'scan_type' => AttendanceSession::AfternoonOut,
        'requested_time' => '18:00:00',
        'reason' => 'Accidental double scan right after afternoon time-in.',
        'status' => CorrectionRequestStatus::Pending,
    ]);

    Sanctum::actingAs($admin, ['admin:full']);

    $this->postJson("/api/v1/admin/attendance/correction-requests/{$requestModel->id}/approve", [
        'admin_notes' => 'Confirmed intern stayed until 6:00 PM.',
    ])
        ->assertOk()
        ->assertJsonPath('data.status', 'approved');

    // Original scan stays immutable and a new correction scan references it
    $scans = AttendanceScan::query()->where('attendance_day_id', $day->id)->orderBy('id')->get();
    expect($scans)->toHaveCount(2);
    expect($scans[1]->corrects_scan_id)->toBe($originalScan->id);
    expect($scans[1]->method)->toBe(ScanMethod::Correction);
});

it('allows admin to reject a pending request with a required reason without altering attendance', function (): void {
    [$admin, , , $intern] = createCorrectionRequestFixture();

    $requestModel = AttendanceCorrectionRequest::create([
        'intern_profile_id' => $intern->id,
        'work_date' => '2026-12-17',
        'scan_type' => AttendanceSession::MorningIn,
        'requested_time' => '07:30:00',
        'reason' => 'Forgot to scan on arrival.',
        'status' => CorrectionRequestStatus::Pending,
    ]);

    Sanctum::actingAs($admin, ['admin:full']);

    // Reject without reason fails validation
    $this->postJson("/api/v1/admin/attendance/correction-requests/{$requestModel->id}/reject", [
        'admin_notes' => 'No',
    ])->assertUnprocessable()->assertJsonValidationErrors(['admin_notes']);

    $this->postJson("/api/v1/admin/attendance/correction-requests/{$requestModel->id}/reject", [
        'admin_notes' => 'No supporting logbook entry found for that date.',
    ])
        ->assertOk()
        ->assertJsonPath('data.status', 'rejected');

    expect(AttendanceScan::query()->count())->toBe(0);
    expect(AuditLog::query()->where('action', 'attendance.correction_request_rejected')->exists())->toBeTrue();
});

it('supports void requests for accidental scans and intern self-cancellation of pending requests', function (): void {
    [$admin, $schedule, $internUser, $intern] = createCorrectionRequestFixture();

    Sanctum::actingAs($internUser, ['session:web']);

    // Void request without an existing scan fails validation
    $this->postJson('/api/v1/intern/me/correction-requests', [
        'work_date' => '2026-12-17',
        'scan_type' => 'afternoon_out',
        'request_type' => 'void',
        'reason' => 'No scan exists yet.',
    ])->assertUnprocessable()->assertJsonValidationErrors(['request_type']);

    // Create an accidental Afternoon Out scan at 1:05 PM
    $day = AttendanceDay::create([
        'intern_profile_id' => $intern->id,
        'work_date' => '2026-12-17',
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangement::FullDay,
        'status' => AttendanceStatus::Incomplete,
        'rendered_minutes' => 0,
    ]);
    $accidentalScan = AttendanceScan::create([
        'attendance_day_id' => $day->id,
        'scan_type' => AttendanceSession::AfternoonOut,
        'recorded_at' => CarbonImmutable::parse('2026-12-17 13:05:00', 'Asia/Manila')->utc(),
        'method' => ScanMethod::Qr,
        'is_late' => false,
        'is_voided' => false,
    ]);

    // Submit void request (no requested_time needed) and verify current_time_display snapshot
    $voidResponse = $this->postJson('/api/v1/intern/me/correction-requests', [
        'work_date' => '2026-12-17',
        'scan_type' => 'afternoon_out',
        'request_type' => 'void',
        'reason' => 'Accidental double scan right after afternoon time-in.',
    ])
        ->assertCreated()
        ->assertJsonPath('data.request_type', 'void')
        ->assertJsonPath('data.current_time_display', '1:05 PM')
        ->assertJsonPath('data.requested_time', null);

    $voidId = $voidResponse->json('data.id');
    $voidRef = $voidResponse->json('data.reference_number');
    expect($voidRef)->toMatch('/^CR-\d{4}-\d{4,}$/')
        ->and($voidResponse->json('data.status_label'))->toBe('Pending – For In-Person Verification');

    // Intern can cancel their own pending request (TC-204: kept in history as Cancelled)
    $this->deleteJson("/api/v1/intern/me/correction-requests/{$voidId}")->assertNoContent();
    expect(AttendanceCorrectionRequest::query()->find($voidId)?->status)
        ->toBe(CorrectionRequestStatus::Cancelled);

    // Admin can search by reference number (TC-188)
    $existingAdmin = User::query()->where('role', UserRole::Admin)->firstOrFail();
    Sanctum::actingAs($existingAdmin);
    $this->getJson("/api/v1/admin/attendance/correction-requests?search={$voidRef}")
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.reference_number', $voidRef)
        ->assertJsonPath('data.0.status', 'cancelled');

    Sanctum::actingAs($internUser);

    // Resubmit void request and have Admin approve it
    $resubmittedId = $this->postJson('/api/v1/intern/me/correction-requests', [
        'work_date' => '2026-12-17',
        'scan_type' => 'afternoon_out',
        'request_type' => 'void',
        'reason' => 'Accidental double scan right after afternoon time-in.',
    ])->assertCreated()->json('data.id');

    Sanctum::actingAs($admin, ['admin:full']);

    $this->getJson('/api/v1/admin/attendance/correction-requests')
        ->assertOk()
        ->assertJsonPath('pending_count', 1)
        ->assertJsonPath('data.0.current_time_display', '1:05 PM');

    $this->postJson("/api/v1/admin/attendance/correction-requests/{$resubmittedId}/approve", [
        'admin_notes' => 'Voided accidental scan.',
    ])
        ->assertOk()
        ->assertJsonPath('data.status', 'approved');

    // Original scan stays immutable; appended correction scan has is_voided = true
    $scans = AttendanceScan::query()->where('attendance_day_id', $day->id)->orderBy('id')->get();
    expect($scans)->toHaveCount(2);
    expect($scans[1]->corrects_scan_id)->toBe($accidentalScan->id);
    expect($scans[1]->is_voided)->toBeTrue();
});

it('rejects out-of-order chronological times and non-working holiday additions on submit', function (): void {
    [$admin, $schedule, $internUser, $intern] = createCorrectionRequestFixture();

    $day = AttendanceDay::create([
        'intern_profile_id' => $intern->id,
        'work_date' => '2026-12-17',
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangement::FullDay,
        'status' => AttendanceStatus::Incomplete,
        'rendered_minutes' => 0,
    ]);

    AttendanceScan::create([
        'attendance_day_id' => $day->id,
        'scan_type' => AttendanceSession::MorningIn,
        'recorded_at' => CarbonImmutable::parse('2026-12-17 08:00:00', 'Asia/Manila')->utc(),
        'method' => ScanMethod::Qr,
        'is_late' => false,
        'is_voided' => false,
    ]);
    AttendanceScan::create([
        'attendance_day_id' => $day->id,
        'scan_type' => AttendanceSession::AfternoonIn,
        'recorded_at' => CarbonImmutable::parse('2026-12-17 13:00:00', 'Asia/Manila')->utc(),
        'method' => ScanMethod::Qr,
        'is_late' => false,
        'is_voided' => false,
    ]);

    Sanctum::actingAs($internUser, ['session:web']);

    // Morning Out earlier than Morning In -> 422
    $this->postJson('/api/v1/intern/me/correction-requests', [
        'work_date' => '2026-12-17',
        'scan_type' => 'morning_out',
        'request_type' => 'add',
        'requested_time' => '07:50',
        'reason' => 'Missed morning out scan.',
    ])->assertUnprocessable()->assertJsonValidationErrors(['requested_time']);

    // Morning Out later than Afternoon In -> 422
    $this->postJson('/api/v1/intern/me/correction-requests', [
        'work_date' => '2026-12-17',
        'scan_type' => 'morning_out',
        'request_type' => 'add',
        'requested_time' => '13:15',
        'reason' => 'Missed morning out scan.',
    ])->assertUnprocessable()->assertJsonValidationErrors(['requested_time']);

    // Valid chronological Morning Out -> 201
    $this->postJson('/api/v1/intern/me/correction-requests', [
        'work_date' => '2026-12-17',
        'scan_type' => 'morning_out',
        'request_type' => 'add',
        'requested_time' => '12:00',
        'reason' => 'Missed morning out scan.',
    ])->assertCreated();

    // Non-working holiday blocks adding a new scan
    Holiday::create([
        'holiday_date' => '2026-12-16',
        'name' => 'Local Non-Working Holiday',
        'type' => 'local',
        'attendance_required' => false,
        'counts_toward_hours' => false,
        'is_active' => true,
        'created_by' => $admin->id,
    ]);

    $this->postJson('/api/v1/intern/me/correction-requests', [
        'work_date' => '2026-12-16',
        'scan_type' => 'morning_in',
        'request_type' => 'add',
        'requested_time' => '08:00',
        'reason' => 'Forgot to scan on holiday.',
    ])->assertUnprocessable()->assertJsonValidationErrors(['work_date']);
});

it('hydrates day_summary on admin listing and supports bulk-approving pending requests', function (): void {
    [$admin, $schedule, $internUser, $intern] = createCorrectionRequestFixture();

    $day = AttendanceDay::create([
        'intern_profile_id' => $intern->id,
        'work_date' => '2026-12-17',
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangement::FullDay,
        'status' => AttendanceStatus::Incomplete,
        'rendered_minutes' => 0,
    ]);
    AttendanceScan::create([
        'attendance_day_id' => $day->id,
        'scan_type' => AttendanceSession::MorningIn,
        'recorded_at' => CarbonImmutable::parse('2026-12-17 07:55:00', 'Asia/Manila')->utc(),
        'method' => ScanMethod::Qr,
        'is_late' => false,
        'is_voided' => false,
    ]);

    $req1 = AttendanceCorrectionRequest::create([
        'intern_profile_id' => $intern->id,
        'work_date' => '2026-12-17',
        'scan_type' => AttendanceSession::MorningOut,
        'requested_time' => '12:00:00',
        'reason' => 'Missed morning out.',
        'status' => CorrectionRequestStatus::Pending,
    ]);
    $req2 = AttendanceCorrectionRequest::create([
        'intern_profile_id' => $intern->id,
        'work_date' => '2026-12-17',
        'scan_type' => AttendanceSession::AfternoonIn,
        'requested_time' => '13:00:00',
        'reason' => 'Missed afternoon in.',
        'status' => CorrectionRequestStatus::Pending,
    ]);
    $alreadyApproved = AttendanceCorrectionRequest::create([
        'intern_profile_id' => $intern->id,
        'work_date' => '2026-12-16',
        'scan_type' => AttendanceSession::MorningIn,
        'requested_time' => '08:00:00',
        'reason' => 'Already handled.',
        'status' => CorrectionRequestStatus::Approved,
    ]);

    // Intern forbidden from bulk-approve
    Sanctum::actingAs($internUser, ['session:web']);
    $this->postJson('/api/v1/admin/attendance/correction-requests/bulk-approve', [
        'ids' => [$req1->id],
    ])->assertForbidden();

    // Admin listing includes 4-slot day_summary
    Sanctum::actingAs($admin, ['admin:full']);
    $this->getJson('/api/v1/admin/attendance/correction-requests?status=pending')
        ->assertOk()
        ->assertJsonPath('data.0.day_summary.morning_in', '7:55 AM')
        ->assertJsonPath('data.0.day_summary.morning_out', null);

    // Bulk approve approves pending items and skips already-reviewed items
    $this->postJson('/api/v1/admin/attendance/correction-requests/bulk-approve', [
        'ids' => [$req1->id, $req2->id, $alreadyApproved->id],
    ])
        ->assertOk()
        ->assertJsonPath('data.approved_count', 2)
        ->assertJsonPath('data.skipped_ids.0', $alreadyApproved->id);

    expect($req1->fresh()->status)->toBe(CorrectionRequestStatus::Approved);
    expect($req2->fresh()->status)->toBe(CorrectionRequestStatus::Approved);
    expect(AuditLog::query()->where('action', 'attendance.correction_request_approved')->count())->toBe(2);
});
