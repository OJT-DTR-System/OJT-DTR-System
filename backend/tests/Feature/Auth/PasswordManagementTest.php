<?php

declare(strict_types=1);

use App\Enums\AccountStatus;
use App\Enums\OjtStatus;
use App\Models\AuditLog;
use App\Models\InternProfile;
use App\Models\Office;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

function makeManagedIntern(string $email = 'intern@example.com', string $password = 'OldPass1234'): User
{
    $office = Office::firstOrCreate(
        ['name' => 'Administrative Division'],
        ['is_active' => true],
    );

    $user = User::factory()->intern()->create([
        'name' => 'Maria Clara Santos',
        'email' => $email,
        'password' => $password,
        'account_status' => AccountStatus::Active,
    ]);

    InternProfile::create([
        'user_id' => $user->id,
        'intern_code' => 'OJT-2026-'.str_pad((string) $user->id, 4, '0', STR_PAD_LEFT),
        'last_name' => 'Santos',
        'first_name' => 'Maria Clara',
        'school' => 'Xavier University',
        'course' => 'BSIT',
        'office_id' => $office->id,
        'required_minutes' => 28800,
        'start_date' => '2026-01-10',
        'ojt_status' => OjtStatus::Ongoing,
    ]);

    return $user->load('internProfile.office');
}

it('notifies active admins when an active intern submits a forgot-password request and deduplicates spam', function (): void {
    $admin = User::factory()->admin()->create();
    $intern = makeManagedIntern('maria@example.com');

    $this->postJson('/api/v1/auth/forgot-password', [
        'email' => 'MARIA@example.com',
    ])
        ->assertOk()
        ->assertJsonStructure(['message']);

    expect($admin->unreadNotifications()->where('type', 'password_reset_requested')->count())->toBe(1);

    $notification = $admin->unreadNotifications()->where('type', 'password_reset_requested')->firstOrFail();
    expect($notification->data['user_id'])->toBe($intern->id)
        ->and($notification->data['email'])->toBe('maria@example.com');

    $this->assertDatabaseHas('audit_logs', [
        'action' => 'auth.password_reset_requested',
        'subject_id' => $intern->id,
    ]);

    // A repeated request within 15 minutes does not flood admins with duplicate unread notifications.
    $this->postJson('/api/v1/auth/forgot-password', [
        'email' => 'maria@example.com',
    ])->assertOk();

    expect($admin->unreadNotifications()->where('type', 'password_reset_requested')->count())->toBe(1);
});

it('returns an identical anti-enumeration response for unknown, pending, or admin emails without notifying admins', function (): void {
    $admin = User::factory()->admin()->create(['email' => 'admin@dswd.gov.ph']);
    User::factory()->intern()->pending()->create(['email' => 'pending@example.com']);

    foreach (['unknown@example.com', 'pending@example.com', 'admin@dswd.gov.ph'] as $email) {
        $this->postJson('/api/v1/auth/forgot-password', ['email' => $email])
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'If an active intern account matches that email, the administrator has been notified. Please coordinate with the admin to receive your temporary password.',
            ]);
    }

    expect($admin->notifications()->count())->toBe(0);
});

it('allows admin to reset intern password with generated temp password, revokes tokens, audits safely, and clears reset notifications', function (): void {
    $admin = User::factory()->admin()->create();
    $intern = makeManagedIntern('resetme@example.com', 'OriginalPass99');

    // Create an existing intern token and a pending forgot-password notification.
    $intern->createToken('web');
    expect($intern->tokens()->count())->toBe(1);

    $this->postJson('/api/v1/auth/forgot-password', ['email' => 'resetme@example.com'])->assertOk();
    expect($admin->unreadNotifications()->where('type', 'password_reset_requested')->count())->toBe(1);

    Sanctum::actingAs($admin);

    $response = $this->postJson("/api/v1/admin/interns/{$intern->id}/reset-password", [
        'reason' => 'Intern forgot password and verified identity in person.',
    ]);

    $response->assertOk()
        ->assertJsonPath('user.id', $intern->id)
        ->assertJsonPath('user.must_change_password', true);

    $tempPassword = (string) $response->json('temporary_password');
    expect(strlen($tempPassword))->toBe(12);

    $intern->refresh();
    expect($intern->mustChangePassword())->toBeTrue()
        ->and(Hash::check($tempPassword, $intern->password))->toBeTrue()
        ->and($intern->tokens()->count())->toBe(0);

    // Unread password reset notification is automatically marked read.
    expect($admin->unreadNotifications()->where('type', 'password_reset_requested')->count())->toBe(0);

    // Audit log records the action and reason without leaking the temporary password.
    $audit = AuditLog::where('action', 'intern.password_reset')->where('subject_id', $intern->id)->firstOrFail();
    expect($audit->user_id)->toBe($admin->id)
        ->and($audit->reason)->toBe('Intern forgot password and verified identity in person.')
        ->and(json_encode($audit->toArray()))->not->toContain($tempPassword);
});

it('allows admin to set a custom temporary password and enforces validation and authorization', function (): void {
    $admin = User::factory()->admin()->create();
    $otherAdmin = User::factory()->admin()->create();
    $intern = makeManagedIntern('custom@example.com');

    // Intern cannot call admin reset endpoint.
    Sanctum::actingAs($intern);
    $this->postJson("/api/v1/admin/interns/{$intern->id}/reset-password", [
        'reason' => 'Self reset attempt',
    ])->assertForbidden();

    Sanctum::actingAs($admin);

    // Missing/short reason is rejected.
    $this->postJson("/api/v1/admin/interns/{$intern->id}/reset-password", [
        'reason' => 'no',
    ])->assertUnprocessable()->assertJsonValidationErrors(['reason']);

    // Cannot reset another admin via intern reset endpoint.
    $this->postJson("/api/v1/admin/interns/{$otherAdmin->id}/reset-password", [
        'reason' => 'Trying to reset another admin',
    ])->assertUnprocessable();

    // Custom password succeeds.
    $this->postJson("/api/v1/admin/interns/{$intern->id}/reset-password", [
        'reason' => 'Issued custom temporary password at desk.',
        'password' => 'TempPass2026!',
    ])
        ->assertOk()
        ->assertJsonPath('temporary_password', 'TempPass2026!')
        ->assertJsonPath('user.must_change_password', true);

    expect(Hash::check('TempPass2026!', $intern->fresh()->password))->toBeTrue();
});

it('forces intern to change temporary password before accessing intern portal routes and blocks voluntary intern self-changes', function (): void {
    $admin = User::factory()->admin()->create();
    $intern = makeManagedIntern('forced@example.com', 'InitialPass123');

    // Voluntary self-change by an intern whose password was not reset by admin is blocked.
    $initialLogin = $this->postJson('/api/v1/auth/login', [
        'email' => 'forced@example.com',
        'password' => 'InitialPass123',
    ])->assertOk();
    $initialToken = (string) $initialLogin->json('token');

    $this->withToken($initialToken)->postJson('/api/v1/auth/change-password', [
        'current_password' => 'InitialPass123',
        'password' => 'NewSelfPass456',
        'password_confirmation' => 'NewSelfPass456',
    ])->assertForbidden();

    // Admin resets password.
    Sanctum::actingAs($admin);
    $resetRes = $this->postJson("/api/v1/admin/interns/{$intern->id}/reset-password", [
        'reason' => 'Intern requested reset at HR desk.',
        'password' => 'TempDesk2026',
    ])->assertOk();
    expect($resetRes->json('user.must_change_password'))->toBeTrue();

    // Intern logs in with temporary password.
    $this->app['auth']->forgetGuards();
    $tempLogin = $this->postJson('/api/v1/auth/login', [
        'email' => 'forced@example.com',
        'password' => 'TempDesk2026',
    ])
        ->assertOk()
        ->assertJsonPath('user.must_change_password', true);
    $tempToken = (string) $tempLogin->json('token');

    // Portal routes are blocked until password is changed, while /auth/me remains accessible.
    $this->withToken($tempToken)->getJson('/api/v1/intern/me/dashboard')
        ->assertForbidden()
        ->assertJsonPath('code', 'password_change_required');

    $this->withToken($tempToken)->getJson('/api/v1/auth/me')
        ->assertOk()
        ->assertJsonPath('data.must_change_password', true);

    // Reusing the temporary password as the new password is rejected.
    $this->withToken($tempToken)->postJson('/api/v1/auth/change-password', [
        'current_password' => 'TempDesk2026',
        'password' => 'TempDesk2026',
        'password_confirmation' => 'TempDesk2026',
    ])->assertUnprocessable()->assertJsonValidationErrors(['password']);

    // Completing forced change clears the flag and unlocks the portal.
    $this->withToken($tempToken)->postJson('/api/v1/auth/change-password', [
        'current_password' => 'TempDesk2026',
        'password' => 'MyStrongNewPass99',
        'password_confirmation' => 'MyStrongNewPass99',
    ])
        ->assertOk()
        ->assertJsonPath('user.must_change_password', false);

    $this->withToken($tempToken)->getJson('/api/v1/intern/me/dashboard')->assertOk();

    // Subsequent voluntary self-change is blocked again.
    $this->withToken($tempToken)->postJson('/api/v1/auth/change-password', [
        'current_password' => 'MyStrongNewPass99',
        'password' => 'AnotherPass888',
        'password_confirmation' => 'AnotherPass888',
    ])->assertForbidden();

    // Audit log recorded the change without leaking the password.
    $audit = AuditLog::where('action', 'auth.password_changed')->where('subject_id', $intern->id)->firstOrFail();
    expect(json_encode($audit->toArray()))->not->toContain('MyStrongNewPass99');
});

it('allows an admin to change their own password anytime and revokes other sessions', function (): void {
    $admin = User::factory()->admin()->create([
        'email' => 'chief@dswd.gov.ph',
        'password' => 'AdminOldPass123',
    ]);

    $otherToken = $admin->createToken('other-device')->plainTextToken;

    $login = $this->postJson('/api/v1/auth/login', [
        'email' => 'chief@dswd.gov.ph',
        'password' => 'AdminOldPass123',
    ])->assertOk();
    $currentToken = (string) $login->json('token');

    // Wrong current password rejected.
    $this->withToken($currentToken)->postJson('/api/v1/auth/change-password', [
        'current_password' => 'WrongPassword',
        'password' => 'AdminNewPass456',
        'password_confirmation' => 'AdminNewPass456',
    ])->assertUnprocessable()->assertJsonValidationErrors(['current_password']);

    // Valid password change succeeds.
    $this->withToken($currentToken)->postJson('/api/v1/auth/change-password', [
        'current_password' => 'AdminOldPass123',
        'password' => 'AdminNewPass456',
        'password_confirmation' => 'AdminNewPass456',
    ])->assertOk();

    expect(Hash::check('AdminNewPass456', $admin->fresh()->password))->toBeTrue()
        ->and($admin->tokens()->count())->toBe(1);

    // Current token still works; other device token was revoked.
    $this->withToken($currentToken)->getJson('/api/v1/auth/me')->assertOk();

    $this->app['auth']->forgetGuards();
    $this->withToken($otherToken)->getJson('/api/v1/auth/me')->assertUnauthorized();
});
