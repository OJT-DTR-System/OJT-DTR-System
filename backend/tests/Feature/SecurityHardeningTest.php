<?php

declare(strict_types=1);

use App\Enums\AccountStatus;
use App\Enums\OjtStatus;
use App\Models\InternProfile;
use App\Models\Office;
use App\Models\User;
use App\Services\Qr\QrCodeService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

it('prevents interns from accessing any admin attendance mutation endpoints', function (string $method, string $uri): void {
    $intern = User::factory()->intern()->create([
        'account_status' => AccountStatus::Active,
    ]);

    Sanctum::actingAs($intern);

    $this->json($method, $uri, [])->assertForbidden();
})->with([
    'manual attendance' => ['POST', '/api/v1/admin/attendance/manual'],
    'import logbook' => ['POST', '/api/v1/admin/attendance/import-logbook'],
    'correct scan' => ['POST', '/api/v1/admin/attendance/1/correct'],
    'set arrangement' => ['POST', '/api/v1/admin/arrangements'],
    'approve correction' => ['POST', '/api/v1/admin/attendance/correction-requests/1/approve'],
    'reject correction' => ['POST', '/api/v1/admin/attendance/correction-requests/1/reject'],
    'bulk approve corrections' => ['POST', '/api/v1/admin/attendance/correction-requests/bulk-approve'],
    'approve leave' => ['POST', '/api/v1/admin/leave-requests/1/approve'],
    'reject leave' => ['POST', '/api/v1/admin/leave-requests/1/reject'],
    'reset intern password' => ['POST', '/api/v1/admin/interns/1/reset-password'],
    'view audit logs' => ['GET', '/api/v1/admin/audit-logs'],
    'trigger backup' => ['POST', '/api/v1/admin/backups'],
]);

it('rejects unauthenticated access to protected admin and intern routes', function (string $uri): void {
    $this->getJson($uri)->assertUnauthorized();
})->with([
    'auth me' => ['/api/v1/auth/me'],
    'admin dashboard' => ['/api/v1/admin/dashboard'],
    'admin interns' => ['/api/v1/admin/interns'],
    'admin attendance' => ['/api/v1/admin/attendance'],
    'admin audit logs' => ['/api/v1/admin/audit-logs'],
    'intern dashboard' => ['/api/v1/intern/me/dashboard'],
    'intern dtr' => ['/api/v1/intern/me/dtr'],
    'intern qr' => ['/api/v1/intern/me/qr'],
]);

it('attaches baseline security headers on API responses and hides DB name outside local env', function (): void {
    $response = $this->getJson('/api/v1/health');

    $response->assertOk()
        ->assertJsonPath('status', 'ok')
        ->assertJsonPath('database', 'connected')
        ->assertHeader('X-Content-Type-Options', 'nosniff')
        ->assertHeader('X-Frame-Options', 'DENY')
        ->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
});

it('generates opaque 64-character QR tokens containing no intern PII', function (): void {
    $admin = User::factory()->admin()->create();
    $office = Office::create(['name' => 'ICT Unit', 'is_active' => true]);
    $intern = User::factory()->intern()->create([
        'name' => 'Juan Dela Cruz',
        'email' => 'juan.delacruz@example.com',
        'account_status' => AccountStatus::Active,
    ]);
    $profile = InternProfile::create([
        'user_id' => $intern->id,
        'intern_code' => 'OJT-2026-0099',
        'last_name' => 'Dela Cruz',
        'first_name' => 'Juan',
        'school' => 'USTP',
        'course' => 'BSIT',
        'office_id' => $office->id,
        'required_minutes' => 28800,
        'start_date' => '2026-01-10',
        'ojt_status' => OjtStatus::Ongoing,
    ]);

    $qr = app(QrCodeService::class)->generateForProfile($profile, $admin);

    expect(strlen($qr->token))->toBe(64)
        ->and($qr->token)->toMatch('/^[A-Za-z0-9]+$/')
        ->and(strtolower($qr->token))->not->toContain('juan')
        ->and(strtolower($qr->token))->not->toContain('0099')
        ->and(strtolower($qr->token))->not->toContain('example');
});

it('runs scanner access middleware before route-model binding to prevent scan ID probing', function (): void {
    $this->postJson('/api/v1/scanner/scans/999999/photo', [])
        ->assertForbidden();
});

it('enforces account approval before forced password change for disabled users', function (): void {
    $disabledIntern = User::factory()->intern()->create([
        'account_status' => AccountStatus::Disabled,
        'must_change_password' => true,
    ]);

    Sanctum::actingAs($disabledIntern);

    $this->getJson('/api/v1/intern/me/dashboard')
        ->assertForbidden()
        ->assertJsonPath('account_status', AccountStatus::Disabled->value);
});

it('scopes intern login tokens to session:web and admin login tokens to session:web and admin:full', function (): void {
    $admin = User::factory()->admin()->create([
        'email' => 'scoped-admin@dswd.gov.ph',
        'password' => 'AdminPass1234',
    ]);
    $intern = User::factory()->intern()->create([
        'email' => 'scoped-intern@example.com',
        'password' => 'InternPass1234',
        'account_status' => AccountStatus::Active,
    ]);

    $this->postJson('/api/v1/auth/login', [
        'email' => $admin->email,
        'password' => 'AdminPass1234',
    ])->assertOk();

    $this->postJson('/api/v1/auth/login', [
        'email' => $intern->email,
        'password' => 'InternPass1234',
    ])->assertOk();

    expect($admin->tokens()->latest('id')->first()?->abilities)->toBe(['session:web', 'admin:full'])
        ->and($intern->tokens()->latest('id')->first()?->abilities)->toBe(['session:web']);
});
