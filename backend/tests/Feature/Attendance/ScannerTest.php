<?php

declare(strict_types=1);

use App\Enums\AccountStatus;
use App\Enums\AttendanceArrangement as AttendanceArrangementEnum;
use App\Enums\AttendanceSession;
use App\Enums\AttendanceStatus;
use App\Enums\ScanMethod;
use App\Enums\UserRole;
use App\Models\AttendanceArrangement;
use App\Models\AttendanceDay;
use App\Models\AttendanceScan;
use App\Models\InternProfile;
use App\Models\QrCode;
use App\Models\User;
use App\Models\WorkSchedule;
use App\Services\Attendance\InternDtrService;
use App\Services\Attendance\ScanService;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

function createScannerAdmin(): User
{
    return User::factory()->create([
        'role' => UserRole::Admin,
        'account_status' => AccountStatus::Active,
    ]);
}

function createScannerSchedule(User $admin, array $overrides = []): WorkSchedule
{
    return WorkSchedule::create(array_merge([
        'name' => 'DSWD Compressed Mon-Thu',
        'effective_from' => '2026-01-01',
        'working_days' => '1,2,3,4,5',
        'morning_in_opens' => '07:00:00',
        'morning_in_late_after' => '08:00:00',
        'morning_out_opens' => '12:00:00',
        'morning_out_closes' => '12:20:00',
        'afternoon_in_opens' => '12:55:00',
        'afternoon_in_late_after' => '13:00:00',
        'afternoon_out_opens' => '17:00:00',
        'day_closes' => '20:00:00',
        'grace_minutes' => 15,
        'required_minutes_per_day' => 600,
        'max_minutes_per_day' => 600,
        'created_by' => $admin->id,
    ], $overrides));
}

function createInternWithQr(
    User $admin,
    AccountStatus $status = AccountStatus::Active,
    bool $revoked = false,
    ?string $internCode = null,
): array {
    static $sequence = 1;
    $resolvedCode = $internCode ?? sprintf('OJT-2026-%04d', $sequence++);

    $user = User::factory()->create([
        'name' => 'Juan Santos Dela Cruz',
        'role' => UserRole::Intern,
        'account_status' => $status,
    ]);

    $intern = InternProfile::factory()->create([
        'user_id' => $user->id,
        'first_name' => 'Juan',
        'middle_name' => 'Santos',
        'last_name' => 'Dela Cruz',
        'intern_code' => $resolvedCode,
        'approved_by' => $status === AccountStatus::Active ? $admin->id : null,
        'approved_at' => $status === AccountStatus::Active ? now() : null,
    ]);

    $qr = QrCode::create([
        'intern_profile_id' => $intern->id,
        'token' => bin2hex(random_bytes(32)),
        'issued_by' => $admin->id,
        'issued_at' => now(),
        'revoked_at' => $revoked ? now() : null,
        'revoked_by' => $revoked ? $admin->id : null,
        'revoke_reason' => $revoked ? 'ID lost' : null,
    ]);

    return [$user, $intern, $qr];
}

afterEach(function (): void {
    Carbon::setTestNow();
    CarbonImmutable::setTestNow();
});

it('records morning in, morning out, afternoon in, afternoon out, then completed', function (): void {
    $admin = createScannerAdmin();
    createScannerSchedule($admin);
    [, $intern, $qr] = createInternWithQr($admin);

    Sanctum::actingAs($admin);

    // 1. Morning Time In (on time)
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 07:45:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.message', 'Attendance Successfully Recorded')
        ->assertJsonPath('data.intern_name', 'Juan Dela Cruz')
        ->assertJsonPath('data.session', 'morning_in')
        ->assertJsonPath('data.action', 'Time-In')
        ->assertJsonPath('data.is_late', false)
        ->assertJsonPath('data.work_date', '2026-12-14');

    // Duplicate Morning Time In returns duplicate
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 07:46:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'duplicate')
        ->assertJsonPath('data.message', 'Attendance Already Recorded');

    // 2. Morning Time Out
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 12:05:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'morning_out')
        ->assertJsonPath('data.action', 'Time-Out');

    // 3. Afternoon Time In (late: after 13:15)
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 13:20:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'afternoon_in')
        ->assertJsonPath('data.is_late', true);

    // 4. Afternoon Time Out
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 18:10:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'afternoon_out');

    // 5. Subsequent scan returns completed
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 18:15:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'completed')
        ->assertJsonPath('data.message', "Today's Attendance Completed");

    expect(AttendanceScan::query()->count())->toBe(4);
    $day = AttendanceDay::query()->where('intern_profile_id', $intern->id)->first();
    expect($day?->status)->toBe(AttendanceStatus::Undertime)
        ->and($day?->undertime_minutes)->toBeGreaterThan(0);
});

it('returns invalid_qr for unknown or revoked qr codes', function (): void {
    $admin = createScannerAdmin();
    createScannerSchedule($admin);
    [, , $revokedQr] = createInternWithQr($admin, revoked: true);

    Sanctum::actingAs($admin);
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 07:30:00', 'Asia/Manila'));

    $this->postJson('/api/v1/admin/scanner/scan', ['token' => 'non-existent-token'])
        ->assertOk()
        ->assertJsonPath('data.state', 'invalid_qr')
        ->assertJsonPath('data.message', 'QR Code Not Recognized');

    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $revokedQr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'invalid_qr')
        ->assertJsonPath('data.message', 'QR Code Not Recognized');
});

it('returns not_approved for pending or disabled intern accounts', function (): void {
    $admin = createScannerAdmin();
    createScannerSchedule($admin);
    [, , $pendingQr] = createInternWithQr($admin, status: AccountStatus::Pending);

    Sanctum::actingAs($admin);
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 07:30:00', 'Asia/Manila'));

    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $pendingQr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'not_approved')
        ->assertJsonPath('data.message', 'Account Not Approved');
});

it('returns invalid_time outside schedule windows and completed for morning-only interns after morning out', function (): void {
    $admin = createScannerAdmin();
    createScannerSchedule($admin);
    [, $intern, $qr] = createInternWithQr($admin);

    AttendanceArrangement::create([
        'intern_profile_id' => $intern->id,
        'work_date' => '2026-12-14',
        'arrangement' => AttendanceArrangementEnum::MorningOnly,
        'reason' => 'School exam in afternoon',
        'set_by' => $admin->id,
    ]);

    Sanctum::actingAs($admin);

    // After day closes -> invalid_time
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 20:30:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'invalid_time')
        ->assertJsonPath('data.message', 'No Attendance Session Available');

    // Morning In + Morning Out completes MorningOnly arrangement
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 07:30:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success');

    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 12:05:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success');

    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 13:05:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'completed');
});

it('rejects scans from non-admin callers', function (): void {
    $admin = createScannerAdmin();
    createScannerSchedule($admin);
    [$internUser, , $qr] = createInternWithQr($admin);

    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertUnauthorized();

    Sanctum::actingAs($internUser);
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertForbidden();
});

it('prevents duplicate original scans via database unique constraint and service locking', function (): void {
    $admin = createScannerAdmin();
    createScannerSchedule($admin);
    [, $intern, $qr] = createInternWithQr($admin);

    $scanService = app(ScanService::class);
    $timestamp = CarbonImmutable::parse('2026-12-14 07:30:00', 'Asia/Manila');

    $first = $scanService->process($qr->token, $admin, $timestamp);
    $second = $scanService->process($qr->token, $admin, $timestamp);

    expect($first->state->value)->toBe('success')
        ->and($second->state->value)->toBe('duplicate')
        ->and(AttendanceScan::query()->count())->toBe(1);

    // Directly verify the DB unique index rejects a second original scan for the same day and session.
    $day = AttendanceDay::query()->where('intern_profile_id', $intern->id)->firstOrFail();

    expect(fn () => AttendanceScan::create([
        'attendance_day_id' => $day->id,
        'scan_type' => AttendanceSession::MorningIn,
        'recorded_at' => $timestamp->utc(),
        'method' => ScanMethod::Qr,
        'is_late' => false,
        'qr_code_id' => $qr->id,
        'recorded_by' => $admin->id,
        'is_voided' => false,
    ]))->toThrow(UniqueConstraintViolationException::class);
});

it('assigns late-night Asia/Manila scans to the correct Manila work date while storing UTC', function (): void {
    $admin = createScannerAdmin();
    createScannerSchedule($admin, [
        'working_days' => '1,2,3,4,5,6,7',
        'morning_in_opens' => '00:00:00',
        'day_closes' => '23:59:59',
    ]);
    [, $intern, $qr] = createInternWithQr($admin);

    Sanctum::actingAs($admin);

    // 11:59 PM Manila on Dec 14 = 15:59 UTC on Dec 14.
    $lateNightManila = CarbonImmutable::parse('2026-12-14 23:59:00', 'Asia/Manila');
    CarbonImmutable::setTestNow($lateNightManila);

    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.work_date', '2026-12-14')
        ->assertJsonPath('data.session', 'afternoon_in');

    $scan = AttendanceScan::query()->firstOrFail();
    expect($scan->attendanceDay->work_date->toDateString())->toBe('2026-12-14')
        ->and($scan->getRawOriginal('recorded_at'))->toBe('2026-12-14 15:59:00');

    // 00:15 AM Manila on Dec 15 = 16:15 UTC on Dec 14 (different UTC date, must map to Dec 15 Manila!).
    $afterMidnightManila = CarbonImmutable::parse('2026-12-15 00:15:00', 'Asia/Manila');
    CarbonImmutable::setTestNow($afterMidnightManila);

    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.work_date', '2026-12-15')
        ->assertJsonPath('data.session', 'morning_in');

    expect(AttendanceDay::query()->where('intern_profile_id', $intern->id)->count())->toBe(2);
});

it('returns today\'s non-voided QR scans newest-first for the scanner log panel', function (): void {
    $admin = createScannerAdmin();
    createScannerSchedule($admin);
    [$internUser, $intern, $qr] = createInternWithQr($admin);
    $intern->update(['photo_path' => 'intern-photos/avatar.jpg']);

    Sanctum::actingAs($admin);

    // Record a scan yesterday (must be excluded).
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-11 07:50:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])->assertOk();

    // Record two scans today (Dec 14): morning_in then morning_out.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 07:55:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])->assertOk();

    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 12:05:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])->assertOk();

    $response = $this->getJson('/api/v1/admin/scanner/recent')
        ->assertOk()
        ->assertJsonCount(2, 'data');

    expect($response->json('data.0.session'))->toBe('morning_out')
        ->and($response->json('data.1.session'))->toBe('morning_in')
        ->and($response->json('data.0.work_date'))->toBe('2026-12-14')
        ->and($response->json('data.0.intern_email'))->toBe($internUser->email)
        ->and($response->json('data.0.photo_url'))->toBeString()->toContain('/intern-photos/');
});

it('returns active schedule and today\'s recent scans in one bootstrap payload', function (): void {
    $admin = createScannerAdmin();
    $schedule = createScannerSchedule($admin);
    [$internUser, , $qr] = createInternWithQr($admin);

    // Non-admin callers are blocked.
    $this->getJson('/api/v1/admin/scanner/bootstrap')->assertUnauthorized();
    Sanctum::actingAs($internUser);
    $this->getJson('/api/v1/admin/scanner/bootstrap')->assertForbidden();

    Sanctum::actingAs($admin);
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 07:55:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])->assertOk();

    $response = $this->getJson('/api/v1/admin/scanner/bootstrap')
        ->assertOk()
        ->assertJsonPath('data.active_schedule.id', $schedule->id)
        ->assertJsonPath('data.active_schedule.name', $schedule->name)
        ->assertJsonCount(1, 'data.recent_scans');

    expect($response->json('data.recent_scans.0.session'))->toBe('morning_in')
        ->and($response->json('data.recent_scans.0.work_date'))->toBe('2026-12-14');
});

it('handles forgotten morning out sequentially with late-out indicator and enforces the 2-minute lunch gap before afternoon_in', function (): void {
    $admin = createScannerAdmin();
    createScannerSchedule($admin, [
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
    ]);
    [, $intern, $qr] = createInternWithQr($admin);

    Sanctum::actingAs($admin);

    // 1) Early Morning In at 6:30 AM -> credited as 7:00 AM, not late.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 06:30:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'morning_in')
        ->assertJsonPath('data.credited_time', '7:00 AM')
        ->assertJsonPath('data.is_late', false)
        ->assertJsonPath('data.is_late_out_scan', false);

    // 2) Accidental double scan 2 minutes later -> blocked as duplicate citing already-recorded morning_in.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 06:32:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'duplicate')
        ->assertJsonPath('data.session', 'morning_in');

    // 3) Forgot Morning Out, scans at 1:10 PM -> recorded as Morning Out, credited 12:00 PM, no Late Out flag (TC-60).
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 13:10:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'morning_out')
        ->assertJsonPath('data.credited_time', '12:00 PM')
        ->assertJsonPath('data.is_late', false)
        ->assertJsonPath('data.is_late_out_scan', false);

    // 4) Scan 1 minute later -> blocked by the 2-minute minimum lunch break gap with remaining wait seconds.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 13:11:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'duplicate')
        ->assertJsonPath('data.session', 'morning_out')
        ->assertJsonPath('data.retry_after_seconds', 60);

    // 5) Intentional 2nd scan 2 minutes later -> recorded as Afternoon In at 1:12 PM, not late.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 13:12:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'afternoon_in')
        ->assertJsonPath('data.credited_time', '1:12 PM')
        ->assertJsonPath('data.is_late', false)
        ->assertJsonPath('data.is_late_out_scan', false);

    // 6) Afternoon Out at 6:00 PM -> 5h morning (7:00-12:00) + 4h48m afternoon (1:12-6:00) = 588m.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 18:00:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'afternoon_out');

    $day = AttendanceDay::query()->where('intern_profile_id', $intern->id)->firstOrFail();
    expect($day->rendered_minutes)->toBe(588);
});

it('allows morning out at morning_out_opens even when morning_in was within min_scan_gap_minutes, while keeping cooldown before the out window', function (): void {
    $admin = createScannerAdmin();
    createScannerSchedule($admin, [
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
    ]);
    [, , $qr] = createInternWithQr($admin);

    Sanctum::actingAs($admin);

    // 1) Late Morning In at 11:53:12 AM (7 minutes before lunch).
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 11:53:12', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'morning_in')
        ->assertJsonPath('data.is_late', true);

    // 2) Double scan at 11:55:12 AM (before 12:00 PM) is still blocked by min_scan_gap_minutes with retry_after_seconds.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 11:55:12', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'duplicate')
        ->assertJsonPath('data.session', 'morning_in')
        ->assertJsonPath('data.retry_after_seconds', 480);

    // 3) At 12:00:00 PM (morning_out_opens), Morning Out succeeds despite <10 min since 11:53:12 AM.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 12:00:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'morning_out')
        ->assertJsonPath('data.credited_time', '12:00 PM');

    // 4) Late Afternoon In at 5:55:00 PM -> Afternoon Out at 6:00:00 PM (afternoon_out_opens) also succeeds.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 17:55:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'afternoon_in');

    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 18:00:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'afternoon_out');
});

it('enforces the 2-minute minimum lunch break gap on the server and ignores client-submitted timestamps', function (): void {
    $admin = createScannerAdmin();
    createScannerSchedule($admin, [
        'morning_out_opens' => '12:00:00',
        'afternoon_in_opens' => '12:00:00',
    ]);
    [, , $qr] = createInternWithQr($admin);

    Sanctum::actingAs($admin);

    // Morning In at 7:45 AM.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 07:45:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.session', 'morning_in');

    // Lunch Out at 12:00:00 PM.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 12:00:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'morning_out');

    // Lunch In at 12:01:00 PM with spoofed client timestamp -> rejected using server clock.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 12:01:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', [
        'token' => $qr->token,
        'recorded_at' => '2026-12-14T12:05:00+08:00',
        'timestamp' => '2026-12-14 12:05:00',
    ])
        ->assertOk()
        ->assertJsonPath('data.state', 'duplicate')
        ->assertJsonPath('data.session', 'morning_out')
        ->assertJsonPath('data.retry_after_seconds', 60);

    // Lunch In at 12:02:00 PM (exact 2-minute gap) -> accepted.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 12:02:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'afternoon_in');
});

it('rate limits repeated invalid QR scans with 429 Too Many Requests', function (): void {
    $admin = createScannerAdmin();
    createScannerSchedule($admin);

    Sanctum::actingAs($admin);
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 07:45:00', 'Asia/Manila'));

    for ($i = 0; $i < 10; $i++) {
        $this->postJson('/api/v1/admin/scanner/scan', ['token' => "invalid-token-{$i}"])
            ->assertOk()
            ->assertJsonPath('data.state', 'invalid_qr');
    }

    // 11th invalid scan within 60 seconds is throttled.
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => 'invalid-token-10'])
        ->assertStatus(429)
        ->assertJsonStructure(['message', 'retry_after']);
});

it('resolves standardized DTR remark abbreviations (U, L, A, M, P) including multi-remark combinations', function (): void {
    $makeScan = static fn (AttendanceSession $session, bool $isLate = false): AttendanceScan => new AttendanceScan([
        'scan_type' => $session,
        'is_late' => $isLate,
    ]);

    $fullScans = [
        AttendanceSession::MorningIn->value => $makeScan(AttendanceSession::MorningIn),
        AttendanceSession::MorningOut->value => $makeScan(AttendanceSession::MorningOut),
        AttendanceSession::AfternoonIn->value => $makeScan(AttendanceSession::AfternoonIn),
        AttendanceSession::AfternoonOut->value => $makeScan(AttendanceSession::AfternoonOut),
    ];

    expect(InternDtrService::resolveRemarks('present', AttendanceArrangementEnum::FullDay, $fullScans))
        ->toBe(['P'])
        ->and(InternDtrService::resolveRemarks('absent', AttendanceArrangementEnum::FullDay, []))
        ->toBe(['A'])
        ->and(InternDtrService::resolveRemarks('undertime', AttendanceArrangementEnum::FullDay, [
            ...$fullScans,
            AttendanceSession::MorningIn->value => $makeScan(AttendanceSession::MorningIn, isLate: true),
        ], undertimeMinutes: 30))
        ->toBe(['L', 'U'])
        ->and(InternDtrService::resolveRemarks('incomplete', AttendanceArrangementEnum::FullDay, [
            AttendanceSession::MorningIn->value => $makeScan(AttendanceSession::MorningIn, isLate: true),
        ]))
        ->toBe(['L', 'M']);
});

it('records afternoon_in at 12:15 PM for morning-absent interns with warning and admin flag (TC-56, TC-62)', function (): void {
    $admin = createScannerAdmin();
    createScannerSchedule($admin, [
        'morning_in_opens' => '07:00:00',
        'morning_in_late_after' => '08:00:00',
        'morning_out_opens' => '12:00:00',
        'afternoon_in_opens' => '12:45:00',
        'afternoon_start' => '13:00:00',
        'afternoon_in_late_after' => '13:15:00',
        'afternoon_out_opens' => '18:00:00',
        'day_closes' => '19:00:00',
    ]);
    [, , $qr] = createInternWithQr($admin);

    Sanctum::actingAs($admin);
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 12:15:00', 'Asia/Manila'));

    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'afternoon_in')
        ->assertJsonPath('data.credited_time', '1:00 PM')
        ->assertJsonPath('data.flagged_for_review', true);

    expect($admin->fresh()->notifications()->where('type', 'attendance_flagged')->count())->toBe(1);
});

it('warns and flags admin on late Morning In near lunch (TC-62)', function (): void {
    $admin = createScannerAdmin();
    createScannerSchedule($admin, [
        'morning_in_opens' => '07:00:00',
        'morning_in_late_after' => '08:00:00',
        'morning_out_opens' => '12:00:00',
        'afternoon_in_opens' => '12:45:00',
        'afternoon_start' => '13:00:00',
        'afternoon_out_opens' => '18:00:00',
        'day_closes' => '19:00:00',
        'min_scan_gap_minutes' => 10,
    ]);
    [, , $qrLateIn] = createInternWithQr($admin);

    Sanctum::actingAs($admin);

    // TC-62: first scan at 11:30 AM -> allowed as Morning In with warning + admin notification.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 11:30:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qrLateIn->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'morning_in')
        ->assertJsonPath('data.flagged_for_review', true);

    expect($admin->fresh()->notifications()->where('type', 'attendance_flagged')->count())->toBe(1);
});

it('allows and flags admin on early Morning Out before lunch window (TC-64)', function (): void {
    $admin = createScannerAdmin();
    createScannerSchedule($admin, [
        'morning_in_opens' => '07:00:00',
        'morning_in_late_after' => '08:00:00',
        'morning_out_opens' => '12:00:00',
        'afternoon_in_opens' => '12:45:00',
        'afternoon_start' => '13:00:00',
        'afternoon_out_opens' => '18:00:00',
        'day_closes' => '19:00:00',
        'min_scan_gap_minutes' => 10,
    ]);
    [, , $qrEarlyOut] = createInternWithQr($admin);

    Sanctum::actingAs($admin);

    // TC-64: Morning In at 8:00 AM, early Morning Out at 9:00 AM -> allowed + flagged for admin review.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 08:00:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qrEarlyOut->token])->assertOk();

    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 09:00:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qrEarlyOut->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'morning_out')
        ->assertJsonPath('data.flagged_for_review', true);

    expect($admin->fresh()->notifications()->where('type', 'attendance_flagged')->count())->toBe(1);
});

it('rejects afternoon_in after cutoff so AM-only day stays half_day (TC-83)', function (): void {
    $admin = createScannerAdmin();
    createScannerSchedule($admin, [
        'morning_in_opens' => '07:00:00',
        'morning_in_late_after' => '08:00:00',
        'morning_out_opens' => '12:00:00',
        'afternoon_in_opens' => '12:45:00',
        'afternoon_start' => '13:00:00',
        'afternoon_out_opens' => '18:00:00',
        'day_closes' => '19:00:00',
    ]);
    [, $intern, $qr] = createInternWithQr($admin);

    Sanctum::actingAs($admin);

    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 07:30:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])->assertOk();

    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 12:00:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])->assertOk();

    // Forgot Lunch In, scans at 6:00 PM -> rejected as invalid_time; day stays half_day.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 18:00:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'invalid_time');

    $day = AttendanceDay::query()->where('intern_profile_id', $intern->id)->firstOrFail();
    expect($day->status->value)->toBe('half_day');
});

it('persists invalid and rate-limited scans and exposes them via failed-scans endpoint (TC-99, TC-141)', function (): void {
    $admin = createScannerAdmin();
    Sanctum::actingAs($admin);
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 09:00:00', 'Asia/Manila'));

    for ($i = 0; $i < 10; $i++) {
        $this->postJson('/api/v1/admin/scanner/scan', ['token' => 'fake-invalid-token-1234567890'])
            ->assertOk()
            ->assertJsonPath('data.state', 'invalid_qr');
    }

    // 11th attempt is rate-limited (429) and also persisted.
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => 'fake-invalid-token-1234567890'])
        ->assertStatus(429);

    $this->getJson('/api/v1/admin/scanner/failed-scans?date=2026-12-14&per_page=20')
        ->assertOk()
        ->assertJsonPath('meta.total', 11)
        ->assertJsonPath('data.0.reason', 'rate_limited');

    $this->getJson('/api/v1/admin/scanner/failed-scans?reason=rate_limited')
        ->assertOk()
        ->assertJsonPath('meta.total', 1);
});

it('returns authoritative server timezone and timestamp on scanner status and bootstrap (TC-179)', function (): void {
    $admin = createScannerAdmin();
    Sanctum::actingAs($admin);

    $this->getJson('/api/v1/scanner/status')
        ->assertOk()
        ->assertJsonPath('data.timezone', 'Asia/Manila')
        ->assertJsonStructure(['data' => ['server_time', 'server_timestamp_ms', 'timezone']]);

    $this->getJson('/api/v1/admin/scanner/bootstrap')
        ->assertOk()
        ->assertJsonPath('data.timezone', 'Asia/Manila')
        ->assertJsonStructure(['data' => ['server_time', 'server_timestamp_ms', 'timezone']]);
});

it('allows login-free kiosk scanning with valid X-Scanner-Code and rejects invalid or missing codes', function (): void {
    config()->set('scanner.kiosk_code', 'DSWD-KIOSK-SECRET-2026');

    $admin = createScannerAdmin();
    createScannerSchedule($admin);
    [, , $qr] = createInternWithQr($admin);

    // Admin session endpoint exposes the secret kiosk_code for copying the link.
    Sanctum::actingAs($admin);
    $this->getJson('/api/v1/admin/scanner/session')
        ->assertOk()
        ->assertJsonPath('data.kiosk_code', 'DSWD-KIOSK-SECRET-2026');

    // Even while logged in as Admin, a modified code (missing 1 char) must return 403.
    $this->getJson('/api/v1/scanner/bootstrap', ['X-Scanner-Code' => 'DSWD-KIOSK-SECRET-202'])
        ->assertStatus(403);

    // Clear auth to simulate a fresh kiosk browser with no admin login.
    auth()->forgetGuards();

    // Missing or wrong code is rejected with 403.
    $this->getJson('/api/v1/scanner/bootstrap')->assertStatus(403);
    $this->getJson('/api/v1/scanner/bootstrap', ['X-Scanner-Code' => 'wrong-code'])->assertStatus(403);
    $this->postJson('/api/v1/scanner/scan', ['token' => $qr->token], ['X-Scanner-Code' => 'wrong-code'])->assertStatus(403);

    // Valid X-Scanner-Code allows bootstrap and scanning without admin login.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 07:45:00', 'Asia/Manila'));
    $this->getJson('/api/v1/scanner/bootstrap', ['X-Scanner-Code' => 'DSWD-KIOSK-SECRET-2026'])
        ->assertOk()
        ->assertJsonPath('data.timezone', 'Asia/Manila');

    $this->postJson('/api/v1/scanner/scan', ['token' => $qr->token], ['X-Scanner-Code' => 'DSWD-KIOSK-SECRET-2026'])
        ->assertOk()
        ->assertJsonPath('data.state', 'success');
});

it('allows early afternoon_in from 12:00 PM credited as 1:00 PM with per-intern 2-minute lunch gap (TC-65 to TC-68)', function (): void {
    $admin = createScannerAdmin();
    createScannerSchedule($admin, [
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
        'min_scan_gap_minutes' => 2,
    ]);
    [, $internA, $qrA] = createInternWithQr($admin);
    [, , $qrB] = createInternWithQr($admin);

    Sanctum::actingAs($admin);

    // Both interns complete Morning In.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 07:00:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qrA->token])->assertOk();
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qrB->token])->assertOk();

    // Intern B scans Morning Out at 11:58 AM; Intern A scans Morning Out at 12:00 PM.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 11:58:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qrB->token])
        ->assertOk()
        ->assertJsonPath('data.session', 'morning_out');

    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 12:00:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qrA->token])
        ->assertOk()
        ->assertJsonPath('data.session', 'morning_out')
        ->assertJsonPath('data.credited_time', '12:00 PM');

    // 12:01 PM: Intern A is blocked by 2-min lunch gap (60s left), while Intern B succeeds independently.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 12:01:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qrA->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'duplicate')
        ->assertJsonPath('data.session', 'morning_out')
        ->assertJsonPath('data.retry_after_seconds', 60);

    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qrB->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'afternoon_in')
        ->assertJsonPath('data.recorded_time', '12:01 PM')
        ->assertJsonPath('data.credited_time', '1:00 PM')
        ->assertJsonPath('data.is_late', false);

    // 12:02 PM: Intern A passes exact 2-min boundary -> accepted and credited as 1:00 PM.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 12:02:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qrA->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'afternoon_in')
        ->assertJsonPath('data.recorded_time', '12:02 PM')
        ->assertJsonPath('data.credited_time', '1:00 PM')
        ->assertJsonPath('data.is_late', false);

    // 6:00 PM: Intern A completes PM Out -> full 600 rendered minutes (7:00-12:00 + 13:00-18:00).
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 18:00:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qrA->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'afternoon_out');

    $dayA = AttendanceDay::query()->where('intern_profile_id', $internA->id)->firstOrFail();
    expect($dayA->rendered_minutes)->toBe(600)
        ->and($dayA->status)->toBe(AttendanceStatus::Present);
});

it('rejects afternoon_in before 12:00 PM after early morning_out and accepts it at 12:00 PM credited as 1:00 PM', function (): void {
    $admin = createScannerAdmin();
    createScannerSchedule($admin, [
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
        'min_scan_gap_minutes' => 2,
    ]);
    [, , $qr] = createInternWithQr($admin);

    Sanctum::actingAs($admin);

    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 08:00:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])->assertOk();

    // Emergency early Morning Out at 10:30 AM -> allowed and flagged.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 10:30:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'morning_out')
        ->assertJsonPath('data.flagged_for_review', true);

    // 11:45 AM: still before 12:00 PM -> Afternoon In rejected as invalid_time.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 11:45:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'invalid_time');

    // 12:00 PM: Afternoon In accepted and credited as 1:00 PM.
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 12:00:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'afternoon_in')
        ->assertJsonPath('data.recorded_time', '12:00 PM')
        ->assertJsonPath('data.credited_time', '1:00 PM')
        ->assertJsonPath('data.is_late', false);
});

it('enforces exact afternoon_in late boundary at 1:15:00 PM on-time vs 1:15:01 PM late', function (): void {
    $admin = createScannerAdmin();
    createScannerSchedule($admin, [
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
        'min_scan_gap_minutes' => 2,
    ]);
    [, , $qrOnTime] = createInternWithQr($admin);
    [, , $qrLate] = createInternWithQr($admin);

    Sanctum::actingAs($admin);

    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 08:00:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qrOnTime->token])->assertOk();
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qrLate->token])->assertOk();

    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 12:00:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qrOnTime->token])->assertOk();
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qrLate->token])->assertOk();

    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 13:15:00', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qrOnTime->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'afternoon_in')
        ->assertJsonPath('data.is_late', false)
        ->assertJsonPath('data.credited_time', '1:15 PM');

    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 13:15:01', 'Asia/Manila'));
    $this->postJson('/api/v1/admin/scanner/scan', ['token' => $qrLate->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success')
        ->assertJsonPath('data.session', 'afternoon_in')
        ->assertJsonPath('data.is_late', true)
        ->assertJsonPath('data.credited_time', '1:15 PM');
});
