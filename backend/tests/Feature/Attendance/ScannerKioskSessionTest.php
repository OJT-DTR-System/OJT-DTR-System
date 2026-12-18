<?php

declare(strict_types=1);

use App\Enums\AccountStatus;
use App\Enums\UserRole;
use App\Models\InternProfile;
use App\Models\QrCode;
use App\Models\User;
use App\Models\WorkSchedule;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

function createKioskAdmin(): User
{
    return User::factory()->create([
        'name' => 'DSWD Kiosk Admin',
        'role' => UserRole::Admin,
        'account_status' => AccountStatus::Active,
    ]);
}

function createKioskSchedule(User $admin): WorkSchedule
{
    return WorkSchedule::create([
        'name' => 'DSWD Mon-Thu Schedule',
        'effective_from' => '2026-01-01',
        'working_days' => '1,2,3,4',
        'morning_in_opens' => '07:00:00',
        'morning_in_late_after' => '08:00:00',
        'morning_out_opens' => '12:00:00',
        'morning_out_closes' => '12:20:00',
        'afternoon_in_opens' => '12:45:00',
        'afternoon_start' => '13:00:00',
        'afternoon_in_late_after' => '13:00:00',
        'afternoon_out_opens' => '17:00:00',
        'day_closes' => '19:00:00',
        'grace_minutes' => 15,
        'min_scan_gap_minutes' => 10,
        'required_minutes_per_day' => 600,
        'max_minutes_per_day' => 600,
        'created_by' => $admin->id,
    ]);
}

function createApprovedKioskIntern(User $admin): QrCode
{
    $internUser = User::factory()->create([
        'name' => 'Maria Clara Santos',
        'role' => UserRole::Intern,
        'account_status' => AccountStatus::Active,
    ]);

    $profile = InternProfile::factory()->create([
        'user_id' => $internUser->id,
        'first_name' => 'Maria Clara',
        'last_name' => 'Santos',
        'intern_code' => 'OJT-2026-0101',
        'approved_by' => $admin->id,
        'approved_at' => now(),
    ]);

    return QrCode::create([
        'intern_profile_id' => $profile->id,
        'token' => str_repeat('k', 64),
        'is_active' => true,
        'issued_at' => now(),
        'issued_by' => $admin->id,
    ]);
}

afterEach(function (): void {
    Carbon::setTestNow();
    CarbonImmutable::setTestNow();
});

it('serves fixed scanner kiosk endpoints directly without claim tokens or expiry', function (): void {
    $mondayManila = CarbonImmutable::create(2026, 6, 15, 8, 5, 0, 'Asia/Manila');
    Carbon::setTestNow($mondayManila);
    CarbonImmutable::setTestNow($mondayManila);

    $admin = createKioskAdmin();
    createKioskSchedule($admin);
    $qr = createApprovedKioskIntern($admin);

    // Kiosk status and bootstrap work directly on the fixed /scanner endpoints with authoritative server time.
    $this->getJson('/api/v1/scanner/status')
        ->assertOk()
        ->assertJsonPath('data.active', true)
        ->assertJsonPath('data.expires_at', null)
        ->assertJsonPath('data.server_time', $mondayManila->toIso8601String())
        ->assertJsonPath('data.server_timestamp_ms', $mondayManila->getTimestampMs());

    $this->getJson('/api/v1/scanner/bootstrap')
        ->assertOk()
        ->assertJsonPath('data.session_expires_at', null)
        ->assertJsonPath('data.server_time', $mondayManila->toIso8601String())
        ->assertJsonPath('data.server_timestamp_ms', $mondayManila->getTimestampMs());

    // Kiosk scans record attendance directly without needing a generated link or admin token.
    $this->postJson('/api/v1/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success');

    $this->getJson('/api/v1/scanner/recent')
        ->assertOk()
        ->assertJsonCount(1, 'data');

    // Admin session status reports always active with no expiry and reflects latest scan time.
    $adminWebToken = $admin->createToken('web', ['admin:full'])->plainTextToken;
    $this->withToken($adminWebToken)
        ->getJson('/api/v1/admin/scanner/session')
        ->assertOk()
        ->assertJsonPath('data.status', 'active')
        ->assertJsonPath('data.expires_at', null)
        ->assertJsonMissingPath('data.claim_token');
});

it('does not expose scanner link generation or revocation endpoints', function (): void {
    $admin = createKioskAdmin();
    $adminWebToken = $admin->createToken('web', ['admin:full'])->plainTextToken;

    $this->withToken($adminWebToken)
        ->postJson('/api/v1/admin/scanner/session', ['duration_days' => 4])
        ->assertMethodNotAllowed();

    $this->withToken($adminWebToken)
        ->deleteJson('/api/v1/admin/scanner/session')
        ->assertMethodNotAllowed();
});
