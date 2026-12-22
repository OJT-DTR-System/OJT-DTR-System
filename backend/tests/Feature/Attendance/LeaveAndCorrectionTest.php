<?php

declare(strict_types=1);

use App\Enums\AccountStatus;
use App\Enums\AttendanceArrangement;
use App\Enums\AttendanceSession;
use App\Enums\AttendanceStatus;
use App\Enums\HolidayType;
use App\Enums\LeaveRequestStatus;
use App\Enums\LeaveType;
use App\Enums\OjtStatus;
use App\Enums\ScanMethod;
use App\Enums\UserRole;
use App\Models\AttendanceDay;
use App\Models\AttendanceScan;
use App\Models\AuditLog;
use App\Models\Holiday;
use App\Models\InternProfile;
use App\Models\LeaveRequest;
use App\Models\User;
use App\Models\WorkSchedule;
use App\Services\Attendance\InternDtrService;
use App\Services\Reports\DtrInternSheet;
use Carbon\CarbonImmutable;
use Illuminate\Http\UploadedFile;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

function seedAdminAndIntern(): array
{
    $admin = User::factory()->create([
        'role' => UserRole::Admin,
        'account_status' => AccountStatus::Active,
    ]);

    $internUser = User::factory()->create([
        'role' => UserRole::Intern,
        'account_status' => AccountStatus::Active,
    ]);

    $intern = InternProfile::create([
        'user_id' => $internUser->id,
        'intern_code' => 'DSWD-2026-'.random_int(1000, 9999),
        'first_name' => 'Juan',
        'last_name' => 'Dela Cruz',
        'course' => 'BSIT',
        'school' => 'University of the Philippines',
        'required_minutes' => 28800,
        'ojt_status' => OjtStatus::Ongoing,
        'start_date' => '2026-12-01',
        'approved_at' => CarbonImmutable::parse('2026-12-01 08:00:00', 'Asia/Manila')->utc(),
    ]);

    $schedule = WorkSchedule::create([
        'name' => 'Default 8-5',
        'effective_from' => '2026-12-01',
        'working_days' => json_encode([1, 2, 3, 4, 5]),
        'morning_in_opens' => '07:00',
        'morning_in_late_after' => '08:15',
        'morning_in_time' => '08:00',
        'grace_minutes' => 15,
        'morning_out_opens' => '11:30',
        'morning_out_closes' => '12:30',
        'afternoon_in_opens' => '12:30',
        'afternoon_in_late_after' => '13:15',
        'afternoon_out_opens' => '16:30',
        'day_closes' => '19:00',
        'required_minutes_per_day' => 480,
        'min_scan_gap_minutes' => 2,
        'is_active' => true,
        'created_by' => $admin->id,
    ]);

    return [$admin, $internUser, $intern, $schedule];
}

it('TC-115: voids an attendance scan with a required reason, preserves the original scan, and writes an audit log', function (): void {
    [$admin, $internUser, $intern, $schedule] = seedAdminAndIntern();

    $day = AttendanceDay::create([
        'intern_profile_id' => $intern->id,
        'work_date' => '2026-12-10',
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangement::FullDay,
        'status' => AttendanceStatus::Incomplete,
        'rendered_minutes' => 0,
        'undertime_minutes' => 0,
    ]);

    $scan = AttendanceScan::create([
        'attendance_day_id' => $day->id,
        'scan_type' => AttendanceSession::MorningIn,
        'recorded_at' => CarbonImmutable::parse('2026-12-10 08:00:00', 'Asia/Manila')->utc(),
        'method' => ScanMethod::Qr,
        'is_late' => false,
        'recorded_by' => $admin->id,
    ]);

    Sanctum::actingAs($admin, ['session:web']);

    // Missing reason must be rejected.
    $this->postJson("/api/v1/admin/attendance/{$scan->id}/correct", [
        'is_voided' => true,
    ])->assertUnprocessable();

    // Valid void with reason succeeds, preserves original scan, and logs audit.
    $this->postJson("/api/v1/admin/attendance/{$scan->id}/correct", [
        'is_voided' => true,
        'reason' => 'Intern left premises without permission',
    ])->assertOk();

    expect($scan->fresh())->not->toBeNull();
    expect(AttendanceScan::where('corrects_scan_id', $scan->id)->where('is_voided', true)->exists())->toBeTrue();
    expect(AuditLog::count())->toBeGreaterThanOrEqual(1);
});

it('TC-116: allows intern to submit leave with optional document and admin to approve as Excused with 0 credited hours', function (): void {
    Storage::fake('local');
    [$admin, $internUser, $intern] = seedAdminAndIntern();

    Sanctum::actingAs($internUser, ['session:web']);

    $file = UploadedFile::fake()->create('medcert.pdf', 100, 'application/pdf');

    $response = $this->post('/api/v1/intern/me/leave-requests', [
        'leave_date' => '2026-12-11',
        'leave_type' => LeaveType::SickLeave->value,
        'reason' => 'Fever and medical checkup',
        'document' => $file,
    ]);

    $response->assertCreated()
        ->assertJsonPath('data.status', LeaveRequestStatus::Pending->value)
        ->assertJsonPath('data.has_document', true);

    $leaveId = $response->json('data.id');

    Sanctum::actingAs($admin, ['session:web']);

    $this->postJson("/api/v1/admin/leave-requests/{$leaveId}/approve", [
        'review_notes' => 'Medical certificate verified',
    ])->assertOk()
        ->assertJsonPath('data.status', LeaveRequestStatus::Approved->value);

    $day = AttendanceDay::where('intern_profile_id', $intern->id)
        ->whereDate('work_date', '2026-12-11')
        ->first();

    expect($day)->not->toBeNull();
    expect($day->status)->toBe(AttendanceStatus::Excused);
    expect($day->rendered_minutes)->toBe(0);
    expect(app(\App\Services\Hours\OjtProgressService::class)->recalculate($intern->fresh())->completedMinutes)->toBe(0);
    expect(AuditLog::where('action', 'leave_request.approved')->exists())->toBeTrue();
});

it('TC-176: reflects holidays and approved leave in DTR and reports without counting them as unauthorized absences', function (): void {
    [$admin, $internUser, $intern, $schedule] = seedAdminAndIntern();

    Holiday::create([
        'holiday_date' => '2026-12-08',
        'name' => 'Feast of the Immaculate Conception',
        'type' => HolidayType::SpecialNonWorking,
        'attendance_required' => false,
        'counts_toward_hours' => false,
        'is_active' => true,
        'created_by' => $admin->id,
    ]);

    AttendanceDay::create([
        'intern_profile_id' => $intern->id,
        'work_date' => '2026-12-09',
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangement::FullDay,
        'status' => AttendanceStatus::Excused,
        'rendered_minutes' => 0,
        'undertime_minutes' => 0,
    ]);

    /** @var InternDtrService $dtrService */
    $dtrService = app(InternDtrService::class);
    $dtr = $dtrService->getDtr($internUser, '2026-12-08', '2026-12-09');

    expect($dtr['summary']['counts']['holiday'])->toBe(1);
    expect($dtr['summary']['counts']['excused'])->toBe(1);
    expect($dtr['summary']['counts']['absent'])->toBe(0);
    expect($dtr['summary']['total_credited_minutes'])->toBe(0);

    $report = [
        'intern' => [
            'intern_code' => $intern->intern_code,
            'printable_name' => 'DELA CRUZ, Juan',
            'full_name' => 'Juan Dela Cruz',
            'course' => $intern->course,
            'school' => $intern->school,
            'required_hours' => 480,
        ],
        'summary' => $dtr['summary'],
        'records' => $dtr['records'],
    ];

    $sheet = new DtrInternSheet('DTR Report', 'DSWD', 'Manila', '2026-12-08', '2026-12-09', $report);
    $rows = $sheet->array();
    $summaryRow = collect($rows)->first(fn (array $row): bool => ($row[0] ?? null) === 'Summary Counts');

    expect($summaryRow)->not->toBeNull();
    expect(implode(' | ', $summaryRow))->toContain('Excused: 1');
    expect(implode(' | ', $summaryRow))->toContain('Holiday: 1');
    expect(implode(' | ', $summaryRow))->toContain('Absent: 0');
});
