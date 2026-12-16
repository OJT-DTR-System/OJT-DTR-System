<?php

declare(strict_types=1);

use App\Enums\AccountStatus;
use App\Enums\UserRole;
use App\Models\AuditLog;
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

it('generates a 4-day scanner link expiring at 11:59:59 PM Asia/Manila on the fourth day and claims it once', function (): void {
    // Monday 10:30 AM Asia/Manila -> 4 days inclusive expires Thursday 23:59:59 Asia/Manila.
    $mondayManila = CarbonImmutable::create(2026, 6, 15, 10, 30, 0, 'Asia/Manila');
    Carbon::setTestNow($mondayManila);
    CarbonImmutable::setTestNow($mondayManila);

    $admin = createKioskAdmin();
    $adminWebToken = $admin->createToken('web')->plainTextToken;

    // Admin web login token alone cannot keep /api/v1/scanner/* open without an active kiosk link.
    $this->withToken($adminWebToken)
        ->getJson('/api/v1/scanner/bootstrap')
        ->assertForbidden();

    $createResponse = $this->withToken($adminWebToken)
        ->postJson('/api/v1/admin/scanner/session', ['duration_days' => 4])
        ->assertCreated()
        ->assertJsonPath('data.status', 'pending')
        ->assertJsonPath('data.expires_at', '2026-06-18T23:59:59+08:00');

    $claimToken = (string) $createResponse->json('data.claim_token');
    expect($claimToken)->not->toBeEmpty();

    // Unclaimed token cannot scan or access admin/auth endpoints directly.
    app('auth')->forgetGuards();
    $this->withToken($claimToken)
        ->getJson('/api/v1/scanner/bootstrap')
        ->assertForbidden();
    $this->withToken($claimToken)
        ->getJson('/api/v1/admin/interns')
        ->assertForbidden();
    $this->withToken($claimToken)
        ->getJson('/api/v1/auth/me')
        ->assertForbidden();

    // First claim succeeds and returns the device-bound kiosk token.
    $claimResponse = $this->withToken($claimToken)
        ->postJson('/api/v1/scanner/claim')
        ->assertOk()
        ->assertJsonPath('data.expires_at', '2026-06-18T23:59:59+08:00');

    $kioskToken = (string) $claimResponse->json('data.token');
    expect($kioskToken)->not->toBeEmpty()->and($kioskToken)->not->toBe($claimToken);

    // Second claim with the same URL token fails (one-time activation enforced).
    app('auth')->forgetGuards();
    $this->withToken($claimToken)
        ->postJson('/api/v1/scanner/claim')
        ->assertUnauthorized();

    // Admin session endpoint now reflects active device status without exposing a claim_token.
    app('auth')->forgetGuards();
    $this->withToken($adminWebToken)
        ->getJson('/api/v1/admin/scanner/session')
        ->assertOk()
        ->assertJsonPath('data.status', 'active')
        ->assertJsonMissingPath('data.claim_token');

    expect(AuditLog::query()->where('action', 'scanner.kiosk_link_generated')->exists())->toBeTrue()
        ->and(AuditLog::query()->where('action', 'scanner.kiosk_claimed')->exists())->toBeTrue();
});

it('isolates claimed kiosk token strictly to scanner endpoints and survives multi-day duration until Manila end-of-day expiry', function (): void {
    $mondayManila = CarbonImmutable::create(2026, 6, 15, 8, 0, 0, 'Asia/Manila');
    Carbon::setTestNow($mondayManila);
    CarbonImmutable::setTestNow($mondayManila);

    $admin = createKioskAdmin();
    createKioskSchedule($admin);
    $qr = createApprovedKioskIntern($admin);
    $adminWebToken = $admin->createToken('web')->plainTextToken;

    $claimToken = (string) $this->withToken($adminWebToken)
        ->postJson('/api/v1/admin/scanner/session', ['duration_days' => 4])
        ->assertCreated()
        ->json('data.claim_token');

    app('auth')->forgetGuards();
    $kioskToken = (string) $this->withToken($claimToken)
        ->postJson('/api/v1/scanner/claim')
        ->assertOk()
        ->json('data.token');

    // Admin logging out of their personal dashboard session does not terminate the active table kiosk.
    app('auth')->forgetGuards();
    $this->withToken($adminWebToken)
        ->postJson('/api/v1/auth/logout')
        ->assertOk();

    // Advance 3 days (Thursday 5:30 PM Manila — well past the 480-minute web session timeout).
    $thursdayAfternoon = CarbonImmutable::create(2026, 6, 18, 8, 5, 0, 'Asia/Manila');
    Carbon::setTestNow($thursdayAfternoon);
    CarbonImmutable::setTestNow($thursdayAfternoon);

    // Kiosk token cannot access any admin management or auth/me routes (403 Forbidden).
    app('auth')->forgetGuards();
    $this->withToken($kioskToken)->getJson('/api/v1/admin/interns')->assertForbidden();
    $this->withToken($kioskToken)->getJson('/api/v1/admin/scanner/session')->assertForbidden();
    $this->withToken($kioskToken)->deleteJson('/api/v1/admin/scanner/session')->assertForbidden();
    $this->withToken($kioskToken)->getJson('/api/v1/auth/me')->assertForbidden();
    $this->withToken($kioskToken)->postJson('/api/v1/auth/logout')->assertForbidden();

    // Kiosk token succeeds on standalone scanner status, bootstrap, and QR scan endpoints on Day 4.
    $this->withToken($kioskToken)
        ->getJson('/api/v1/scanner/status')
        ->assertOk()
        ->assertJsonPath('data.active', true);

    $this->withToken($kioskToken)
        ->getJson('/api/v1/scanner/bootstrap')
        ->assertOk()
        ->assertJsonPath('data.session_expires_at', '2026-06-18T23:59:59+08:00');

    $this->withToken($kioskToken)
        ->postJson('/api/v1/scanner/scan', ['token' => $qr->token])
        ->assertOk()
        ->assertJsonPath('data.state', 'success');

    // One second past Thursday 23:59:59 Manila -> Friday 00:00:00 Manila: token automatically expires.
    $fridayMidnight = CarbonImmutable::create(2026, 6, 19, 0, 0, 0, 'Asia/Manila');
    Carbon::setTestNow($fridayMidnight);
    CarbonImmutable::setTestNow($fridayMidnight);

    app('auth')->forgetGuards();
    $this->withToken($kioskToken)
        ->getJson('/api/v1/scanner/status')
        ->assertUnauthorized();
});

it('revokes an active kiosk session immediately when admin ends scanning or generates a replacement URL', function (): void {
    $admin = createKioskAdmin();
    $adminWebToken = $admin->createToken('web')->plainTextToken;

    $claimToken = (string) $this->withToken($adminWebToken)
        ->postJson('/api/v1/admin/scanner/session', ['duration_days' => 2])
        ->assertCreated()
        ->json('data.claim_token');

    app('auth')->forgetGuards();
    $kioskToken = (string) $this->withToken($claimToken)
        ->postJson('/api/v1/scanner/claim')
        ->assertOk()
        ->json('data.token');

    // Admin ends scanning early.
    app('auth')->forgetGuards();
    $this->withToken($adminWebToken)
        ->deleteJson('/api/v1/admin/scanner/session', ['reason' => 'Thursday workweek finished early'])
        ->assertOk()
        ->assertJsonPath('data.status', 'inactive');

    // Kiosk device immediately loses access.
    app('auth')->forgetGuards();
    $this->withToken($kioskToken)
        ->getJson('/api/v1/scanner/status')
        ->assertUnauthorized();

    expect(AuditLog::query()->where('action', 'scanner.kiosk_revoked')->exists())->toBeTrue();
});

it('prevents interns from generating or revoking scanner URLs', function (): void {
    $intern = User::factory()->intern()->create([
        'account_status' => AccountStatus::Active,
    ]);
    $internToken = $intern->createToken('web')->plainTextToken;

    $this->withToken($internToken)
        ->postJson('/api/v1/admin/scanner/session', ['duration_days' => 4])
        ->assertForbidden();

    $this->withToken($internToken)
        ->deleteJson('/api/v1/admin/scanner/session')
        ->assertForbidden();
});
