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

function createApprovedIntern(?string $photoPath = null): User
{
    $office = Office::factory()->create();
    $user = User::factory()->create([
        'role' => UserRole::Intern,
        'account_status' => AccountStatus::Active,
    ]);

    InternProfile::factory()->create([
        'user_id' => $user->id,
        'office_id' => $office->id,
        'photo_path' => $photoPath,
    ]);

    return $user->fresh('internProfile');
}

it('allows an approved intern without a photo to upload their initial photo', function (): void {
    Storage::fake('local');
    $intern = createApprovedIntern(null);

    Sanctum::actingAs($intern, ['session:web']);

    $response = $this->post('/api/v1/intern/me/photo', [
        'photo' => UploadedFile::fake()->image('id.jpg', 300, 300),
    ], ['Accept' => 'application/json']);

    $response->assertOk()
        ->assertJsonPath('data.id', $intern->id);

    expect($response->json('data.intern_profile.photo_url'))->not->toBeNull();

    $profile = $intern->internProfile->fresh();
    expect($profile->photo_path)->not->toBeNull();
    Storage::disk('local')->assertExists($profile->photo_path);

    $log = AuditLog::query()->where('action', 'intern.photo_uploaded')->first();
    expect($log)->not->toBeNull()
        ->and($log->user_id)->toBe($intern->id);
});

it('rejects intern self-upload when a photo already exists', function (): void {
    Storage::fake('local');
    Storage::disk('local')->put('intern-photos/existing.jpg', 'old-image');
    $intern = createApprovedIntern('intern-photos/existing.jpg');

    Sanctum::actingAs($intern, ['session:web']);

    $response = $this->post('/api/v1/intern/me/photo', [
        'photo' => UploadedFile::fake()->image('new.jpg', 300, 300),
    ], ['Accept' => 'application/json']);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['photo']);

    expect($intern->internProfile->fresh()->photo_path)->toBe('intern-photos/existing.jpg');
    Storage::disk('local')->assertExists('intern-photos/existing.jpg');
});

it('allows an admin to replace an intern photo and removes the old file', function (): void {
    Storage::fake('local');
    Storage::disk('local')->put('intern-photos/old.jpg', 'old-image');

    $admin = User::factory()->create([
        'role' => UserRole::Admin,
        'account_status' => AccountStatus::Active,
    ]);
    $intern = createApprovedIntern('intern-photos/old.jpg');

    Sanctum::actingAs($admin, ['admin:full']);

    $response = $this->post("/api/v1/admin/interns/{$intern->id}/photo", [
        'photo' => UploadedFile::fake()->image('replacement.png', 1600, 1200),
        'reason' => 'Blurry original ID photo',
    ], ['Accept' => 'application/json']);

    $response->assertOk();

    $newPath = $intern->internProfile->fresh()->photo_path;
    expect($newPath)->not->toBe('intern-photos/old.jpg')
        ->and($newPath)->toEndWith('.jpg');
    Storage::disk('local')->assertExists($newPath);
    Storage::disk('local')->assertMissing('intern-photos/old.jpg');

    $info = getimagesizefromstring(Storage::disk('local')->get($newPath));
    expect($info)->not->toBeFalse()
        ->and($info['mime'])->toBe('image/jpeg')
        ->and($info[0])->toBe(800)
        ->and($info[1])->toBe(600);

    $log = AuditLog::query()->where('action', 'intern.photo_updated')->first();
    expect($log)->not->toBeNull()
        ->and($log->user_id)->toBe($admin->id)
        ->and($log->reason)->toBe('Blurry original ID photo');
});
