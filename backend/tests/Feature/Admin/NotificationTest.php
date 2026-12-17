<?php

declare(strict_types=1);

use App\Models\Office;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

function registerSampleIntern(Office $office, string $email, string $firstName = 'Juan', string $lastName = 'Dela Cruz'): int
{
    Storage::fake('local');

    $response = test()->postJson('/api/v1/auth/register', [
        'first_name' => $firstName,
        'middle_name' => null,
        'last_name' => $lastName,
        'email' => $email,
        'password' => 'Password123!',
        'password_confirmation' => 'Password123!',
        'school' => 'University of Mindanao',
        'course' => 'BS Information Technology',
        'office_id' => $office->id,
        'contact_number' => '+639171234567',
        'required_hours' => 500,
        'start_date' => '2026-12-17',
        'photo' => UploadedFile::fake()->image('intern.jpg', 300, 300),
    ])->assertCreated();

    return (int) $response->json('user.id');
}

it('creates an unread notification for admin when an intern registers', function (): void {
    $admin = User::factory()->admin()->create();
    $office = Office::factory()->create(['name' => 'ICTMS']);

    $internId = registerSampleIntern($office, 'juan.intern@example.com');

    Sanctum::actingAs($admin);

    $this->getJson('/api/v1/admin/notifications')
        ->assertOk()
        ->assertJsonPath('unread_count', 1)
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.type', 'new_registration')
        ->assertJsonPath('data.0.data.user_id', $internId)
        ->assertJsonPath('data.0.data.intern_name', 'Juan Dela Cruz')
        ->assertJsonPath('data.0.data.email', 'juan.intern@example.com')
        ->assertJsonPath('data.0.data.school', 'University of Mindanao')
        ->assertJsonPath('data.0.data.office_name', 'ICTMS')
        ->assertJsonPath('data.0.read_at', null);
});

it('marks a single notification as read and decrements unread count', function (): void {
    $admin = User::factory()->admin()->create();
    $office = Office::factory()->create(['name' => 'ICTMS']);

    registerSampleIntern($office, 'first@example.com', 'Ana', 'Reyes');
    registerSampleIntern($office, 'second@example.com', 'Ben', 'Santos');

    Sanctum::actingAs($admin);

    $list = $this->getJson('/api/v1/admin/notifications')
        ->assertOk()
        ->assertJsonPath('unread_count', 2);

    $notificationId = (string) $list->json('data.0.id');

    $this->postJson("/api/v1/admin/notifications/{$notificationId}/read")
        ->assertOk()
        ->assertJsonPath('data.id', $notificationId);

    $this->getJson('/api/v1/admin/notifications')
        ->assertOk()
        ->assertJsonPath('unread_count', 1);
});

it('marks all notifications as read for admin', function (): void {
    $admin = User::factory()->admin()->create();
    $office = Office::factory()->create(['name' => 'ICTMS']);

    registerSampleIntern($office, 'one@example.com', 'Maria', 'Clara');
    registerSampleIntern($office, 'two@example.com', 'Jose', 'Rizal');

    Sanctum::actingAs($admin);

    $this->postJson('/api/v1/admin/notifications/read-all')
        ->assertOk()
        ->assertJsonPath('marked_count', 2)
        ->assertJsonPath('unread_count', 0);

    $this->getJson('/api/v1/admin/notifications')
        ->assertOk()
        ->assertJsonPath('unread_count', 0);
});

it('auto-marks registration notification read when admin approves or rejects intern', function (): void {
    $admin = User::factory()->admin()->create();
    $office = Office::factory()->create(['name' => 'ICTMS']);

    $approvedInternId = registerSampleIntern($office, 'approve@example.com', 'Carlo', 'Mendoza');
    $rejectedInternId = registerSampleIntern($office, 'reject@example.com', 'Liza', 'Bautista');

    Sanctum::actingAs($admin);

    $this->getJson('/api/v1/admin/notifications')
        ->assertOk()
        ->assertJsonPath('unread_count', 2);

    $this->postJson("/api/v1/admin/registrations/{$approvedInternId}/approve")
        ->assertOk();

    $this->getJson('/api/v1/admin/notifications')
        ->assertOk()
        ->assertJsonPath('unread_count', 1);

    $this->postJson("/api/v1/admin/registrations/{$rejectedInternId}/reject", [
        'reason' => 'Missing endorsement letter from school.',
    ])->assertOk();

    $this->getJson('/api/v1/admin/notifications')
        ->assertOk()
        ->assertJsonPath('unread_count', 0);
});

it('forbids interns from accessing admin notifications endpoints', function (): void {
    $intern = User::factory()->intern()->create();
    Sanctum::actingAs($intern);

    $this->getJson('/api/v1/admin/notifications')->assertForbidden();
    $this->postJson('/api/v1/admin/notifications/read-all')->assertForbidden();
});
