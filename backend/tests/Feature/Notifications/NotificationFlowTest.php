<?php

declare(strict_types=1);

use App\Enums\AccountStatus;
use App\Enums\AttendanceSession;
use App\Enums\OjtStatus;
use App\Models\InternProfile;
use App\Models\Office;
use App\Models\QrCode;
use App\Models\User;
use App\Models\WorkSchedule;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

function createActiveInternWithSchedule(Office $office, string $email = 'intern@example.com'): array
{
    $schedule = WorkSchedule::first() ?? WorkSchedule::create([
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
        'required_minutes_per_day' => 480,
        'created_by' => User::query()->where('role', 'admin')->value('id') ?? User::factory()->admin()->create()->id,
    ]);

    $internUser = User::factory()->intern()->create([
        'email' => $email,
        'account_status' => AccountStatus::Active,
    ]);

    $profile = InternProfile::create([
        'user_id' => $internUser->id,
        'intern_code' => 'OJT-2026-'.str_pad((string) $internUser->id, 4, '0', STR_PAD_LEFT),
        'first_name' => 'Juan',
        'last_name' => 'Dela Cruz',
        'school' => 'University of Mindanao',
        'course' => 'BSIT',
        'office_id' => $office->id,
        'required_minutes' => 30000,
        'start_date' => '2026-12-01',
        'ojt_status' => OjtStatus::Ongoing,
    ]);

    return [$internUser, $profile, $schedule];
}

it('notifies admin on correction request submission and notifies intern once on approval without duplicate attendance alert', function (): void {
    $admin = User::factory()->admin()->create();
    $office = Office::factory()->create(['name' => 'ICTMS']);
    [$internUser] = createActiveInternWithSchedule($office, 'corr.intern@example.com');

    // Intern submits a correction request.
    Sanctum::actingAs($internUser, ['session:web']);
    $created = $this->postJson('/api/v1/intern/me/correction-requests', [
        'work_date' => '2026-12-21',
        'scan_type' => AttendanceSession::MorningIn->value,
        'request_type' => 'add',
        'requested_time' => '08:05',
        'reason' => 'Forgot to scan at kiosk.',
    ])->assertCreated();

    $requestId = (int) $created->json('data.id');

    // Admin sees 1 unread correction_request_submitted notification.
    Sanctum::actingAs($admin, ['admin:full']);
    $this->getJson('/api/v1/admin/notifications')
        ->assertOk()
        ->assertJsonPath('unread_count', 1)
        ->assertJsonPath('data.0.type', 'correction_request_submitted')
        ->assertJsonPath('data.0.data.request_id', $requestId);

    // Admin approves the request -> admin notification auto-marked read.
    $this->postJson("/api/v1/admin/attendance/correction-requests/{$requestId}/approve", [
        'recorded_time' => '08:05',
        'admin_notes' => 'Verified on logbook.',
    ])->assertOk();

    $this->getJson('/api/v1/admin/notifications')
        ->assertOk()
        ->assertJsonPath('unread_count', 0);

    // Intern receives EXACTLY 1 notification (correction_request_reviewed), NOT a duplicate attendance_updated_by_admin.
    Sanctum::actingAs($internUser, ['session:web']);
    $this->getJson('/api/v1/intern/me/notifications')
        ->assertOk()
        ->assertJsonPath('unread_count', 1)
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.type', 'correction_request_reviewed')
        ->assertJsonPath('data.0.data.decision', 'approved');
});

it('notifies admin on leave request submission and intern on approval or rejection', function (): void {
    $admin = User::factory()->admin()->create();
    $office = Office::factory()->create(['name' => 'ICTMS']);
    [$internUser] = createActiveInternWithSchedule($office, 'leave.intern@example.com');

    Sanctum::actingAs($internUser, ['session:web']);
    $created = $this->postJson('/api/v1/intern/me/leave-requests', [
        'leave_date' => '2026-12-22',
        'leave_type' => 'sick_leave',
        'reason' => 'Medical check-up at clinic.',
    ])->assertCreated();

    $leaveId = (int) $created->json('data.id');

    Sanctum::actingAs($admin, ['admin:full']);
    $this->getJson('/api/v1/admin/notifications')
        ->assertOk()
        ->assertJsonPath('unread_count', 1)
        ->assertJsonPath('data.0.type', 'leave_request_submitted')
        ->assertJsonPath('data.0.data.request_id', $leaveId);

    $this->postJson("/api/v1/admin/leave-requests/{$leaveId}/reject", [
        'review_notes' => 'Please attach medical certificate.',
    ])->assertOk();

    $this->getJson('/api/v1/admin/notifications')
        ->assertOk()
        ->assertJsonPath('unread_count', 0);

    Sanctum::actingAs($internUser, ['session:web']);
    $this->getJson('/api/v1/intern/me/notifications')
        ->assertOk()
        ->assertJsonPath('unread_count', 1)
        ->assertJsonPath('data.0.type', 'leave_request_reviewed')
        ->assertJsonPath('data.0.data.decision', 'rejected');
});

it('notifies intern when admin directly records manual attendance or corrects a scan', function (): void {
    $admin = User::factory()->admin()->create();
    $office = Office::factory()->create(['name' => 'ICTMS']);
    [$internUser, $profile] = createActiveInternWithSchedule($office, 'manual.intern@example.com');

    Sanctum::actingAs($admin, ['admin:full']);
    $manualResponse = $this->postJson('/api/v1/admin/attendance/manual', [
        'intern_profile_id' => $profile->id,
        'work_date' => '2026-12-23',
        'scan_type' => AttendanceSession::MorningIn->value,
        'recorded_time' => '08:10',
        'reason' => 'Recorded from physical logbook.',
    ])->assertCreated();

    $scanId = (int) $manualResponse->json('data.scans.0.id');

    $this->postJson("/api/v1/admin/attendance/{$scanId}/correct", [
        'recorded_time' => '08:05',
        'is_voided' => false,
        'reason' => 'Adjusted per supervisor log.',
    ])->assertOk();

    Sanctum::actingAs($internUser, ['session:web']);
    $this->getJson('/api/v1/intern/me/notifications')
        ->assertOk()
        ->assertJsonPath('unread_count', 2)
        ->assertJsonPath('data.0.type', 'attendance_updated_by_admin');
});

it('notifies intern on QR replace and revoke, but not on initial registration approval', function (): void {
    Storage::fake('local');
    $admin = User::factory()->admin()->create();
    $office = Office::factory()->create(['name' => 'ICTMS']);

    // Register a new intern and approve them — initial QR generation must NOT send qr_status_changed.
    $reg = $this->postJson('/api/v1/auth/register', [
        'first_name' => 'Ana',
        'middle_name' => null,
        'last_name' => 'Santos',
        'email' => 'qr.intern@example.com',
        'password' => 'Password123!',
        'password_confirmation' => 'Password123!',
        'school' => 'UM',
        'course' => 'BSIT',
        'office_id' => $office->id,
        'contact_number' => '+639171234567',
        'required_hours' => 500,
        'start_date' => '2026-12-17',
        'photo' => UploadedFile::fake()->image('intern.jpg', 300, 300),
    ])->assertCreated();

    $internId = (int) $reg->json('user.id');

    Sanctum::actingAs($admin, ['admin:full']);
    $this->postJson("/api/v1/admin/registrations/{$internId}/approve")->assertOk();

    $internUser = User::findOrFail($internId);
    expect($internUser->notifications()->where('type', 'qr_status_changed')->count())->toBe(0);

    // Replace QR -> intern receives qr_status_changed (replaced).
    $this->postJson("/api/v1/admin/interns/{$internId}/qr/replace", [
        'reason' => 'Damaged ID card.',
    ])->assertCreated();

    // Revoke QR -> intern receives qr_status_changed (revoked).
    $this->postJson("/api/v1/admin/interns/{$internId}/qr/revoke", [
        'reason' => 'Lost ID card.',
    ])->assertOk();

    expect($internUser->notifications()->where('type', 'qr_status_changed')->count())->toBe(2);
});

it('enforces intern notification isolation and supports mark-read and mark-all-read', function (): void {
    $admin = User::factory()->admin()->create();
    $office = Office::factory()->create(['name' => 'ICTMS']);
    [$internA, $profileA] = createActiveInternWithSchedule($office, 'intern.a@example.com');
    [$internB] = createActiveInternWithSchedule($office, 'intern.b@example.com');

    QrCode::create([
        'intern_profile_id' => $profileA->id,
        'token' => bin2hex(random_bytes(32)),
        'issued_by' => $admin->id,
        'issued_at' => CarbonImmutable::now('UTC'),
    ]);

    Sanctum::actingAs($admin, ['admin:full']);
    $this->postJson("/api/v1/admin/interns/{$internA->id}/qr/revoke", [
        'reason' => 'Temporary suspension.',
    ])->assertOk();

    // Admin token is forbidden from intern notification endpoints.
    $this->getJson('/api/v1/intern/me/notifications')->assertForbidden();

    // Intern A sees 1 unread notification.
    Sanctum::actingAs($internA, ['session:web']);
    $list = $this->getJson('/api/v1/intern/me/notifications')
        ->assertOk()
        ->assertJsonPath('unread_count', 1);

    $notificationId = (string) $list->json('data.0.id');

    // Intern B cannot mark Intern A's notification as read (404).
    Sanctum::actingAs($internB, ['session:web']);
    $this->postJson("/api/v1/intern/me/notifications/{$notificationId}/read")->assertNotFound();

    // Intern A marks it read and unread count drops to 0.
    Sanctum::actingAs($internA, ['session:web']);
    $this->postJson("/api/v1/intern/me/notifications/{$notificationId}/read")->assertOk();
    $this->getJson('/api/v1/intern/me/notifications')
        ->assertOk()
        ->assertJsonPath('unread_count', 0);

    $this->postJson('/api/v1/intern/me/notifications/read-all')
        ->assertOk()
        ->assertJsonPath('unread_count', 0);
});

it('runs notifications:test artisan command in testing environment for admin and intern', function (): void {
    $admin = User::factory()->admin()->create(['email' => 'cmd.admin@example.com']);
    $office = Office::factory()->create();
    [$internUser] = createActiveInternWithSchedule($office, 'cmd.intern@example.com');

    $this->artisan('notifications:test', [
        'role' => 'admin',
        '--type' => 'correction_request_submitted',
        '--count' => 2,
    ])->assertSuccessful();

    expect($admin->unreadNotifications()->count())->toBe(2);

    $this->artisan('notifications:test', [
        'role' => 'intern',
        '--type' => 'qr_status_changed',
        '--count' => 1,
    ])->assertSuccessful();

    expect($internUser->unreadNotifications()->count())->toBe(1);
});

it('supports paginated and unread-filtered notification listing for admin and intern', function (): void {
    $admin = User::factory()->admin()->create();
    $office = Office::factory()->create();
    [$internUser] = createActiveInternWithSchedule($office, 'page.intern@example.com');

    $this->artisan('notifications:test', [
        'role' => 'admin',
        '--type' => 'correction_request_submitted',
        '--count' => 3,
    ])->assertSuccessful();

    // Mark 1 of the 3 admin notifications read.
    $admin->notifications()->latest()->first()->markAsRead();

    Sanctum::actingAs($admin, ['admin:full']);
    $this->getJson('/api/v1/admin/notifications?page=1&per_page=2')
        ->assertOk()
        ->assertJsonPath('unread_count', 2)
        ->assertJsonCount(2, 'data')
        ->assertJsonPath('meta.current_page', 1)
        ->assertJsonPath('meta.last_page', 2)
        ->assertJsonPath('meta.total', 3);

    $this->getJson('/api/v1/admin/notifications?page=1&per_page=2&filter=unread')
        ->assertOk()
        ->assertJsonPath('unread_count', 2)
        ->assertJsonCount(2, 'data')
        ->assertJsonPath('meta.total', 2);

    // Verify intern paginated endpoint too.
    $this->artisan('notifications:test', [
        'role' => 'intern',
        '--type' => 'qr_status_changed',
        '--count' => 2,
    ])->assertSuccessful();

    Sanctum::actingAs($internUser, ['session:web']);
    $this->getJson('/api/v1/intern/me/notifications?page=1&per_page=1&filter=unread')
        ->assertOk()
        ->assertJsonPath('unread_count', 2)
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('meta.last_page', 2)
        ->assertJsonPath('meta.total', 2);
});
