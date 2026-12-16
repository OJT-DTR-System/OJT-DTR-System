<?php

declare(strict_types=1);

use App\Enums\AccountStatus;
use App\Enums\UserRole;
use App\Models\AuditLog;
use App\Models\InternProfile;
use App\Models\Office;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

function makeAdmin(): User
{
    $admin = User::factory()->create([
        'role' => UserRole::Admin,
        'account_status' => AccountStatus::Active,
    ]);

    Sanctum::actingAs($admin, ['admin:full']);

    return $admin;
}

it('lists only active offices on the public registration endpoint', function (): void {
    $active = Office::factory()->create(['name' => 'Alpha Office', 'is_active' => true]);
    Office::factory()->inactive()->create(['name' => 'Inactive Office']);

    $response = $this->getJson('/api/v1/offices');

    $response->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $active->id)
        ->assertJsonPath('data.0.name', 'Alpha Office');
});

it('requires a valid active office on intern registration and rejects inactive offices', function (): void {
    Storage::fake('local');

    $activeOffice = Office::factory()->create(['name' => 'Policy and Plans Division (PPD)', 'is_active' => true]);
    $inactiveOffice = Office::factory()->inactive()->create(['name' => 'Retired Office']);

    $basePayload = [
        'first_name' => 'Juan',
        'last_name' => 'Dela Cruz',
        'school' => 'USTP',
        'course' => 'BSIT',
        'photo' => UploadedFile::fake()->image('avatar.jpg', 300, 300),
        'required_hours' => 500,
        'start_date' => '2026-06-01',
        'email' => 'juan@example.com',
        'password' => 'Password123!',
        'password_confirmation' => 'Password123!',
    ];

    /* Missing office_id is rejected */
    $this->post('/api/v1/auth/register', $basePayload, ['Accept' => 'application/json'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['office_id']);

    /* Inactive office_id is rejected */
    $this->post('/api/v1/auth/register', [
        ...$basePayload,
        'photo' => UploadedFile::fake()->image('avatar2.jpg', 300, 300),
        'office_id' => $inactiveOffice->id,
    ], ['Accept' => 'application/json'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['office_id']);

    /* Active office_id succeeds and is exposed in response */
    $this->post('/api/v1/auth/register', [
        ...$basePayload,
        'photo' => UploadedFile::fake()->image('avatar3.jpg', 300, 300),
        'office_id' => $activeOffice->id,
    ], ['Accept' => 'application/json'])
        ->assertCreated()
        ->assertJsonPath('user.intern_profile.office_id', $activeOffice->id)
        ->assertJsonPath('user.intern_profile.office.name', 'Policy and Plans Division (PPD)')
        ->assertJsonPath('user.intern_profile.section_unit', null);
});

it('allows admin to create, rename, and deactivate offices with audit logs and blocks non-admins', function (): void {
    $intern = User::factory()->create([
        'role' => UserRole::Intern,
        'account_status' => AccountStatus::Active,
    ]);
    Sanctum::actingAs($intern, ['session:web']);

    $this->getJson('/api/v1/admin/offices')->assertForbidden();
    $this->postJson('/api/v1/admin/offices', ['name' => 'Blocked Office'])->assertForbidden();

    makeAdmin();

    $created = $this->postJson('/api/v1/admin/offices', ['name' => 'New Division'])
        ->assertCreated()
        ->assertJsonPath('data.name', 'New Division')
        ->assertJsonPath('data.is_active', true);

    $officeId = (int) $created->json('data.id');

    $this->patchJson("/api/v1/admin/offices/{$officeId}", ['name' => 'Renamed Division'])
        ->assertOk()
        ->assertJsonPath('data.name', 'Renamed Division');

    $this->patchJson("/api/v1/admin/offices/{$officeId}", ['is_active' => false])
        ->assertOk()
        ->assertJsonPath('data.is_active', false);

    expect(AuditLog::where('action', 'office.created')->count())->toBe(1);
    expect(AuditLog::where('action', 'office.updated')->count())->toBe(1);
    expect(AuditLog::where('action', 'office.deactivated')->count())->toBe(1);
});

it('allows admin to update intern office and section_unit with required reason, writes audit log, and filters by office', function (): void {
    $officeA = Office::factory()->create(['name' => 'Office A']);
    $officeB = Office::factory()->create(['name' => 'Office B']);

    $internA = User::factory()->create([
        'role' => UserRole::Intern,
        'account_status' => AccountStatus::Active,
    ]);
    InternProfile::factory()->create([
        'user_id' => $internA->id,
        'office_id' => $officeA->id,
        'section_unit' => null,
    ]);

    $internB = User::factory()->create([
        'role' => UserRole::Intern,
        'account_status' => AccountStatus::Active,
    ]);
    InternProfile::factory()->create([
        'user_id' => $internB->id,
        'office_id' => $officeB->id,
    ]);

    makeAdmin();

    /* Filter admin intern list by office_id */
    $this->getJson("/api/v1/admin/interns?office_id={$officeA->id}")
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $internA->id);

    /* Reject missing reason */
    $this->patchJson("/api/v1/admin/interns/{$internA->id}/office", [
        'office_id' => $officeB->id,
        'section_unit' => 'RICT Unit',
    ])->assertUnprocessable()->assertJsonValidationErrors(['reason']);

    /* Update office & section_unit with reason */
    $this->patchJson("/api/v1/admin/interns/{$internA->id}/office", [
        'office_id' => $officeB->id,
        'section_unit' => 'RICT Unit',
        'reason' => 'Reassigned per supervisor memo',
    ])->assertOk()
        ->assertJsonPath('data.intern_profile.office_id', $officeB->id)
        ->assertJsonPath('data.intern_profile.office.name', 'Office B')
        ->assertJsonPath('data.intern_profile.section_unit', 'RICT Unit');

    $audit = AuditLog::where('action', 'intern.office_updated')->first();
    expect($audit)->not->toBeNull();
    expect($audit->reason)->toBe('Reassigned per supervisor memo');
});
