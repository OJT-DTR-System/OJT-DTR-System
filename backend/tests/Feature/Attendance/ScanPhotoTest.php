<?php

declare(strict_types=1);

use App\Enums\AccountStatus;
use App\Enums\AttendanceArrangement;
use App\Enums\AttendanceSession;
use App\Enums\AttendanceStatus;
use App\Enums\ScanMethod;
use App\Enums\ScanPhotoStatus;
use App\Enums\UserRole;
use App\Models\AttendanceDay;
use App\Models\AttendanceScan;
use App\Models\AttendanceScanPhoto;
use App\Models\InternProfile;
use App\Models\User;
use App\Models\WorkSchedule;
use App\Services\Attendance\ScannerKioskService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

function createPhotoTestAdmin(): User
{
    return User::factory()->create([
        'role' => UserRole::Admin,
        'account_status' => AccountStatus::Active,
        'name' => 'Admin Reviewer',
    ]);
}

function createPhotoTestIntern(string $code = 'OJT-2026-0101', string $firstName = 'Maria', string $lastName = 'Santos'): array
{
    $user = User::factory()->create([
        'role' => UserRole::Intern,
        'account_status' => AccountStatus::Active,
        'name' => "{$firstName} {$lastName}",
    ]);

    $profile = InternProfile::create([
        'user_id' => $user->id,
        'intern_code' => $code,
        'first_name' => $firstName,
        'last_name' => $lastName,
        'school' => 'DSWD State University',
        'course' => 'BSIT',
        'required_minutes' => 28800,
        'start_date' => '2026-12-01',
    ]);

    return [$user, $profile];
}

function createRecentQrScan(InternProfile $profile, AttendanceSession $session = AttendanceSession::MorningIn, ?CarbonImmutable $recordedAtUtc = null): AttendanceScan
{
    $recordedAtUtc ??= CarbonImmutable::now('UTC');
    $workDate = $recordedAtUtc->setTimezone('Asia/Manila')->toDateString();

    $schedule = WorkSchedule::query()->first();
    if ($schedule === null) {
        if (! User::query()->where('role', UserRole::Admin)->exists()) {
            createPhotoTestAdmin();
        }
        (new \Database\Seeders\ScheduleSeeder)->run();
        $schedule = WorkSchedule::query()->firstOrFail();
    }

    $day = AttendanceDay::query()
        ->where('intern_profile_id', $profile->id)
        ->whereDate('work_date', $workDate)
        ->first();

    if ($day === null) {
        $day = AttendanceDay::create([
            'intern_profile_id' => $profile->id,
            'work_date' => $workDate,
            'work_schedule_id' => $schedule->id,
            'arrangement' => AttendanceArrangement::FullDay,
            'status' => AttendanceStatus::Present,
            'rendered_minutes' => 0,
            'undertime_minutes' => 0,
        ]);
    }

    return AttendanceScan::create([
        'attendance_day_id' => $day->id,
        'scan_type' => $session,
        'recorded_at' => $recordedAtUtc,
        'method' => ScanMethod::Qr,
        'is_late' => false,
        'is_voided' => false,
        'created_at' => $recordedAtUtc,
    ]);
}

it('stores a compressed scan photo on private local disk via kiosk code without mutating attendance_scans', function (): void {
    Storage::fake('local');
    [, $profile] = createPhotoTestIntern();
    $scan = createRecentQrScan($profile);
    $kioskCode = app(ScannerKioskService::class)->getKioskCode();

    $file = UploadedFile::fake()->image('capture.jpg', 640, 480);

    $response = $this->withHeader('X-Scanner-Code', $kioskCode)
        ->post("/api/v1/scanner/scans/{$scan->id}/photo", [
            'photo' => $file,
        ]);

    $response->assertCreated()
        ->assertJsonPath('data.scan_id', $scan->id)
        ->assertJsonPath('data.photo_status', 'captured')
        ->assertJsonPath('data.has_photo', true);

    $photo = AttendanceScanPhoto::where('attendance_scan_id', $scan->id)->first();
    expect($photo)->not->toBeNull()
        ->and($photo->status)->toBe(ScanPhotoStatus::Captured)
        ->and($photo->photo_path)->not->toBeNull();

    Storage::disk('local')->assertExists($photo->photo_path);
});

it('rejects overwriting an already captured photo and rejects expired capture windows', function (): void {
    Storage::fake('local');
    [, $profile] = createPhotoTestIntern();
    $kioskCode = app(ScannerKioskService::class)->getKioskCode();

    $recentScan = createRecentQrScan($profile);
    $this->withHeader('X-Scanner-Code', $kioskCode)
        ->post("/api/v1/scanner/scans/{$recentScan->id}/photo", [
            'photo' => UploadedFile::fake()->image('first.jpg', 320, 240),
        ])
        ->assertCreated();

    $this->withHeader('X-Scanner-Code', $kioskCode)
        ->post("/api/v1/scanner/scans/{$recentScan->id}/photo", [
            'photo' => UploadedFile::fake()->image('overwrite.jpg', 320, 240),
        ])
        ->assertStatus(409);

    $oldScan = createRecentQrScan($profile, AttendanceSession::MorningOut, CarbonImmutable::now('UTC')->subMinutes(5));
    $this->withHeader('X-Scanner-Code', $kioskCode)
        ->post("/api/v1/scanner/scans/{$oldScan->id}/photo", [
            'photo' => UploadedFile::fake()->image('late.jpg', 320, 240),
        ])
        ->assertUnprocessable();
});

it('records missing photo fallback (TC-168) and blocks visually verifying a missing photo', function (): void {
    $admin = createPhotoTestAdmin();
    [, $profile] = createPhotoTestIntern();
    $scan = createRecentQrScan($profile);
    $kioskCode = app(ScannerKioskService::class)->getKioskCode();

    $this->withHeader('X-Scanner-Code', $kioskCode)
        ->postJson("/api/v1/scanner/scans/{$scan->id}/photo", [
            'missing' => true,
            'missing_reason' => 'Camera frame unavailable',
        ])
        ->assertCreated()
        ->assertJsonPath('data.photo_status', 'missing')
        ->assertJsonPath('data.has_photo', false);

    Sanctum::actingAs($admin);
    $this->postJson("/api/v1/admin/attendance/photos/{$scan->id}/verify")
        ->assertUnprocessable();
});

it('restricts private scan photo image streaming to admins only (TC-169)', function (): void {
    Storage::fake('local');
    $admin = createPhotoTestAdmin();
    [$internUser, $profile] = createPhotoTestIntern();
    $scan = createRecentQrScan($profile);
    $kioskCode = app(ScannerKioskService::class)->getKioskCode();

    $this->withHeader('X-Scanner-Code', $kioskCode)
        ->post("/api/v1/scanner/scans/{$scan->id}/photo", [
            'photo' => UploadedFile::fake()->image('face.jpg', 320, 240),
        ])
        ->assertCreated();

    // Unauthenticated -> 401
    $this->getJson("/api/v1/admin/attendance/photos/{$scan->id}/image")
        ->assertUnauthorized();

    // Intern -> 403
    Sanctum::actingAs($internUser);
    $this->getJson("/api/v1/admin/attendance/photos/{$scan->id}/image")
        ->assertForbidden();

    // Admin -> 200 image stream
    Sanctum::actingAs($admin);
    $this->get("/api/v1/admin/attendance/photos/{$scan->id}/image")
        ->assertOk();
});

it('filters admin scan photos and supports visual verification & flagging without altering attendance status (TC-140, TC-147)', function (): void {
    Storage::fake('local');
    $admin = createPhotoTestAdmin();
    [, $maria] = createPhotoTestIntern('OJT-2026-0201', 'Maria', 'Clara');
    [, $juan] = createPhotoTestIntern('OJT-2026-0202', 'Juan', 'Dela Cruz');
    $kioskCode = app(ScannerKioskService::class)->getKioskCode();

    $mariaScan = createRecentQrScan($maria, AttendanceSession::MorningIn);
    $juanScan = createRecentQrScan($juan, AttendanceSession::AfternoonIn);

    $this->withHeader('X-Scanner-Code', $kioskCode)
        ->post("/api/v1/scanner/scans/{$mariaScan->id}/photo", [
            'photo' => UploadedFile::fake()->image('maria.jpg', 320, 240),
        ])
        ->assertCreated();

    Sanctum::actingAs($admin);

    // Filter by intern search & session
    $this->getJson('/api/v1/admin/attendance/photos?search=Maria&scan_type=morning_in')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.scan_id', $mariaScan->id)
        ->assertJsonPath('data.0.photo_status', 'captured');

    // Filter by missing photo
    $this->getJson('/api/v1/admin/attendance/photos?photo_status=missing')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.scan_id', $juanScan->id);

    // Visually verify Maria's photo -> attendance_days.status stays Present & audit log written
    $this->postJson("/api/v1/admin/attendance/photos/{$mariaScan->id}/verify")
        ->assertOk()
        ->assertJsonPath('data.verified_by_name', 'Admin Reviewer')
        ->assertJsonPath('data.attendance_status', 'present');

    expect($mariaScan->attendanceDay->fresh()->status)->toBe(AttendanceStatus::Present);

    // Flag for identity review with note -> attendance_days.status still stays Present
    $this->postJson("/api/v1/admin/attendance/photos/{$mariaScan->id}/flag", [
        'flagged' => true,
        'review_note' => 'Verify face angle with supervisor',
    ])
        ->assertOk()
        ->assertJsonPath('data.flagged_for_review', true)
        ->assertJsonPath('data.review_note', 'Verify face angle with supervisor');

    expect($mariaScan->attendanceDay->fresh()->status)->toBe(AttendanceStatus::Present);

    $this->assertDatabaseHas('audit_logs', [
        'action' => 'attendance.photo_verified',
        'user_id' => $admin->id,
    ]);
    $this->assertDatabaseHas('audit_logs', [
        'action' => 'attendance.photo_flagged',
        'user_id' => $admin->id,
    ]);
});
