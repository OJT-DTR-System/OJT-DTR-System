<?php

declare(strict_types=1);

use App\Enums\AccountStatus;
use App\Enums\OjtStatus;
use App\Enums\UserRole;
use App\Models\AuditLog;
use App\Models\InternProfile;
use App\Models\Office;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

it('registers an intern with a pending account and intern profile', function (): void {
    Storage::fake('local');
    $office = Office::create([
        'name' => 'Administrative Division',
        'is_active' => true,
    ]);

    $response = $this->post('/api/v1/auth/register', [
        'last_name' => 'Dela Cruz',
        'first_name' => 'Juan',
        'middle_name' => 'Santos',
        'school' => 'University of Cebu',
        'course' => 'BSIT',
        'office_id' => $office->id,
        'contact_number' => '09171234567',
        'photo' => UploadedFile::fake()->image('avatar.png', 1600, 1200),
        'required_hours' => 500,
        'start_date' => '2026-01-12',
        'expected_end_date' => '2026-04-30',
        'email' => 'juan@example.com',
        'password' => 'secret1234',
        'password_confirmation' => 'secret1234',
    ], ['Accept' => 'application/json']);

    $response->assertCreated()
        ->assertJsonPath('user.email', 'juan@example.com')
        ->assertJsonPath('user.role', UserRole::Intern->value)
        ->assertJsonPath('user.account_status', AccountStatus::Pending->value)
        ->assertJsonPath('user.intern_profile.required_minutes', 30000)
        ->assertJsonPath('user.intern_profile.required_hours', 500)
        ->assertJsonPath('user.intern_profile.ojt_status', OjtStatus::Ongoing->value);

    $profile = InternProfile::where('last_name', 'Dela Cruz')->firstOrFail();
    expect($profile->photo_path)->not->toBeNull()
        ->and($profile->photo_path)->toEndWith('.jpg');
    Storage::disk('local')->assertExists($profile->photo_path);

    $photoInfo = getimagesizefromstring(Storage::disk('local')->get($profile->photo_path));
    expect($photoInfo)->not->toBeFalse()
        ->and($photoInfo['mime'])->toBe('image/jpeg')
        ->and($photoInfo[0])->toBe(800)
        ->and($photoInfo[1])->toBe(600);

    // Signed URL streams the photo with nosniff; unsigned URL is rejected.
    $photoUrl = $response->json('user.intern_profile.photo_url');
    expect($photoUrl)->toBeString();
    $this->get($photoUrl)
        ->assertOk()
        ->assertHeader('X-Content-Type-Options', 'nosniff');
    $this->get("/api/v1/intern-photos/{$profile->id}")->assertForbidden();

    $this->assertDatabaseHas('users', [
        'email' => 'juan@example.com',
        'name' => 'Juan Santos Dela Cruz',
        'role' => UserRole::Intern->value,
        'account_status' => AccountStatus::Pending->value,
    ]);

    $this->assertDatabaseHas('intern_profiles', [
        'last_name' => 'Dela Cruz',
        'first_name' => 'Juan',
        'required_minutes' => 30000,
    ]);
});

it('blocks login for pending, rejected, and disabled accounts', function (AccountStatus $status): void {
    $user = User::factory()->intern()->create([
        'email' => 'intern@example.com',
        'password' => 'secret1234',
        'account_status' => $status,
    ]);

    $this->postJson('/api/v1/auth/login', [
        'email' => $user->email,
        'password' => 'secret1234',
    ])
        ->assertForbidden()
        ->assertJsonPath('account_status', $status->value);
})->with([
    'pending' => [AccountStatus::Pending],
    'rejected' => [AccountStatus::Rejected],
    'disabled' => [AccountStatus::Disabled],
]);

it('rejects login with invalid credentials', function (): void {
    User::factory()->intern()->create([
        'email' => 'active@example.com',
        'password' => 'secret1234',
        'account_status' => AccountStatus::Active,
    ]);

    $this->postJson('/api/v1/auth/login', [
        'email' => 'active@example.com',
        'password' => 'wrong-password',
    ])->assertUnprocessable();
});

it('logs in an active intern, fetches me, and logs out cleanly', function (): void {
    $user = User::factory()->intern()->create([
        'email' => 'approved@example.com',
        'password' => 'secret1234',
        'account_status' => AccountStatus::Active,
    ]);
    InternProfile::factory()->for($user)->create();

    $loginResponse = $this->postJson('/api/v1/auth/login', [
        'email' => 'approved@example.com',
        'password' => 'secret1234',
    ]);

    $loginResponse->assertOk()
        ->assertJsonStructure(['token', 'user' => ['id', 'name', 'email', 'role', 'account_status', 'intern_profile']]);

    $token = $loginResponse->json('token');

    $this->withToken($token)
        ->getJson('/api/v1/auth/me')
        ->assertOk()
        ->assertJsonPath('data.email', 'approved@example.com');

    $this->withToken($token)
        ->postJson('/api/v1/auth/logout')
        ->assertOk();

    $this->assertDatabaseCount('personal_access_tokens', 0);
});

it('enforces role middleware with 403 for wrong role', function (): void {
    Route::middleware(['auth:sanctum', 'approved', 'role:admin'])
        ->get('/api/v1/_test/admin-only', fn () => response()->json(['ok' => true]));

    $intern = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
    $admin = User::factory()->admin()->create();

    $this->actingAs($intern, 'sanctum')
        ->getJson('/api/v1/_test/admin-only')
        ->assertForbidden();

    $this->actingAs($admin, 'sanctum')
        ->getJson('/api/v1/_test/admin-only')
        ->assertOk();
});

it('blocks authenticated requests when account is no longer active', function (): void {
    $user = User::factory()->intern()->disabled()->create();

    $this->actingAs($user, 'sanctum')
        ->getJson('/api/v1/auth/me')
        ->assertForbidden()
        ->assertJsonPath('account_status', AccountStatus::Disabled->value);
});

it('rate limits login attempts per email and IP address', function (): void {
    User::factory()->intern()->create([
        'email' => 'victim@example.com',
        'password' => 'Secret123!',
        'account_status' => AccountStatus::Active,
    ]);

    for ($i = 0; $i < 5; $i++) {
        $this->postJson('/api/v1/auth/login', [
            'email' => 'victim@example.com',
            'password' => 'WrongPassword1!',
        ])->assertUnprocessable();
    }

    $this->postJson('/api/v1/auth/login', [
        'email' => 'victim@example.com',
        'password' => 'WrongPassword1!',
    ])
        ->assertTooManyRequests()
        ->assertJsonStructure(['message', 'retry_after'])
        ->assertHeader('Retry-After');

    // A different email from the same IP is not blocked by the per-email bucket.
    $this->postJson('/api/v1/auth/login', [
        'email' => 'other@example.com',
        'password' => 'WrongPassword1!',
    ])->assertUnprocessable();
});

it('rate limits registration attempts per email and IP address', function (): void {
    for ($i = 0; $i < 5; $i++) {
        $this->postJson('/api/v1/auth/register', [
            'email' => 'spammer@example.com',
        ])->assertUnprocessable();
    }

    $this->postJson('/api/v1/auth/register', [
        'email' => 'spammer@example.com',
    ])
        ->assertTooManyRequests()
        ->assertJsonStructure(['message', 'retry_after'])
        ->assertHeader('Retry-After');
});

it('writes audit logs for failed and succeeded admin logins and includes security headers', function (): void {
    $admin = User::factory()->admin()->create([
        'email' => 'sec-admin@dswd.gov.ph',
        'password' => 'AdminPass123!',
    ]);

    $this->postJson('/api/v1/auth/login', [
        'email' => 'sec-admin@dswd.gov.ph',
        'password' => 'WrongPass123!',
    ])
        ->assertUnprocessable()
        ->assertHeader('X-Content-Type-Options', 'nosniff')
        ->assertHeader('X-Frame-Options', 'DENY')
        ->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    $this->postJson('/api/v1/auth/login', [
        'email' => 'sec-admin@dswd.gov.ph',
        'password' => 'AdminPass123!',
    ])->assertOk();

    expect(AuditLog::query()->where('action', 'auth.admin_login_failed')->where('subject_id', $admin->id)->exists())->toBeTrue();
    expect(AuditLog::query()->where('action', 'auth.admin_login_succeeded')->where('subject_id', $admin->id)->exists())->toBeTrue();
});

it('expires sanctum tokens after the configured expiration window', function (): void {
    expect(config('sanctum.expiration'))->toBe(480);

    $user = User::factory()->intern()->create([
        'email' => 'expiring@example.com',
        'password' => 'Secret123!',
        'account_status' => AccountStatus::Active,
    ]);

    $token = $this->postJson('/api/v1/auth/login', [
        'email' => 'expiring@example.com',
        'password' => 'Secret123!',
    ])->assertOk()->json('token');

    // Travel past the 480-minute Sanctum expiration window.
    $this->travel(481)->minutes();

    $this->withToken($token)
        ->getJson('/api/v1/auth/me')
        ->assertUnauthorized();
});
