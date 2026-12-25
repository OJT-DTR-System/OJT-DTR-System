<?php

declare(strict_types=1);

use App\Enums\AccountStatus;
use App\Models\AuditLog;
use App\Models\User;
use App\Models\WorkSchedule;
use App\Services\Schedule\ScheduleService;
use Database\Seeders\ScheduleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

function validSchedulePayload(array $overrides = []): array
{
    return array_merge([
        'name' => 'Compressed Week 2026',
        'effective_from' => '2026-06-01',
        'working_days' => [1, 2, 3, 4],
        'morning_in_opens' => '07:00',
        'morning_in_late_after' => '08:00',
        'morning_out_opens' => '12:00',
        'morning_out_closes' => '12:20',
        'afternoon_in_opens' => '12:55',
        'afternoon_in_late_after' => '13:00',
        'afternoon_out_opens' => '18:00',
        'day_closes' => '19:00',
        'grace_minutes' => 0,
        'required_minutes_per_day' => 600,
        'max_minutes_per_day' => 600,
        'reason' => 'Adopt compressed Monday-to-Thursday schedule',
    ], $overrides);
}

it('creates a new schedule version, lists version history, and writes an audit log', function (): void {
    $admin = User::factory()->admin()->create();
    Sanctum::actingAs($admin);

    $response = $this->postJson('/api/v1/admin/schedules', validSchedulePayload());

    $response
        ->assertCreated()
        ->assertJsonPath('data.name', 'Compressed Week 2026')
        ->assertJsonPath('data.effective_from', '2026-06-01')
        ->assertJsonPath('data.working_days', [1, 2, 3, 4])
        ->assertJsonPath('data.morning_out_closes', '12:20')
        ->assertJsonPath('data.required_minutes_per_day', 600)
        ->assertJsonPath('data.creator.id', $admin->id);

    $scheduleId = (int) $response->json('data.id');

    $audit = AuditLog::query()
        ->where('action', 'schedule.created')
        ->where('subject_id', $scheduleId)
        ->first();

    expect($audit)->not->toBeNull();
    expect($audit->user_id)->toBe($admin->id);
    expect($audit->reason)->toBe('Adopt compressed Monday-to-Thursday schedule');

    $this->getJson('/api/v1/admin/schedules')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $scheduleId)
        ->assertJsonPath('current_schedule_id', $scheduleId);
});

it('does not alter the schedule version resolved for a past date when a newer version is created', function (): void {
    $admin = User::factory()->admin()->create();
    Sanctum::actingAs($admin);

    $v1Response = $this->postJson('/api/v1/admin/schedules', validSchedulePayload([
        'name' => 'Original Mon-Thu 10h',
        'effective_from' => '2026-01-01',
        'working_days' => [1, 2, 3, 4],
        'required_minutes_per_day' => 600,
        'max_minutes_per_day' => 600,
    ]))->assertCreated();

    $v2Response = $this->postJson('/api/v1/admin/schedules', validSchedulePayload([
        'name' => 'Standard Mon-Fri 8h',
        'effective_from' => '2026-07-01',
        'working_days' => [1, 2, 3, 4, 5],
        'afternoon_out_opens' => '17:00',
        'day_closes' => '18:00',
        'required_minutes_per_day' => 480,
        'max_minutes_per_day' => 480,
    ]))->assertCreated();

    $service = app(ScheduleService::class);

    // Past date before v2 still resolves to v1.
    $pastResolved = $service->resolveForDate('2026-05-15');
    expect($pastResolved?->id)->toBe((int) $v1Response->json('data.id'));
    expect($pastResolved?->required_minutes_per_day)->toBe(600);
    expect($pastResolved?->workingDaysList())->toBe([1, 2, 3, 4]);

    // Date on or after v2 resolves to v2.
    $futureResolved = $service->resolveForDate('2026-07-01');
    expect($futureResolved?->id)->toBe((int) $v2Response->json('data.id'));
    expect($futureResolved?->required_minutes_per_day)->toBe(480);
    expect($futureResolved?->workingDaysList())->toBe([1, 2, 3, 4, 5]);
});

it('validates chronological time windows and working days when creating a schedule', function (): void {
    $admin = User::factory()->admin()->create();
    Sanctum::actingAs($admin);

    $this->postJson('/api/v1/admin/schedules', validSchedulePayload([
        'working_days' => [],
        'morning_in_opens' => '09:00',
        'morning_in_late_after' => '08:00',
        'day_closes' => '17:00',
        'afternoon_out_opens' => '18:00',
    ]))
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['working_days']);

    $this->postJson('/api/v1/admin/schedules', validSchedulePayload([
        'morning_in_opens' => '09:00',
        'morning_in_late_after' => '08:00',
        'afternoon_out_opens' => '18:00',
        'day_closes' => '17:00',
    ]))
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['morning_in_late_after', 'day_closes']);
});

it('forbids interns and guests from accessing schedule endpoints', function (): void {
    $this->getJson('/api/v1/admin/schedules')->assertUnauthorized();

    $intern = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
    Sanctum::actingAs($intern);

    $this->getJson('/api/v1/admin/schedules')->assertForbidden();
    $this->postJson('/api/v1/admin/schedules', validSchedulePayload())->assertForbidden();
});

it('seeds an initial example compressed-week schedule idempotently', function (): void {
    User::factory()->admin()->create();

    $this->seed(ScheduleSeeder::class);
    $this->seed(ScheduleSeeder::class);

    expect(WorkSchedule::query()->count())->toBe(1);

    $schedule = WorkSchedule::query()->firstOrFail();
    expect($schedule->workingDaysList())->toBe([1, 2, 3, 4]);
    expect($schedule->required_minutes_per_day)->toBe(600);
});

it('updates the currently active schedule in place, preserves effective_from, and logs audit diffs', function (): void {
    $admin = User::factory()->admin()->create();
    Sanctum::actingAs($admin);

    $created = $this->postJson('/api/v1/admin/schedules', validSchedulePayload([
        'name' => 'Active Mon-Thu 10h',
        'effective_from' => '2026-01-01',
        'working_days' => [1, 2, 3, 4],
        'grace_minutes' => 0,
    ]))->assertCreated();

    $scheduleId = (int) $created->json('data.id');

    $updatePayload = validSchedulePayload([
        'name' => 'Active Mon-Fri 10h Updated',
        'effective_from' => '2099-01-01',
        'working_days' => [1, 2, 3, 4, 5],
        'grace_minutes' => 15,
        'reason' => 'Include Friday and add 15-minute grace period',
    ]);

    $this->patchJson("/api/v1/admin/schedules/{$scheduleId}", $updatePayload)
        ->assertOk()
        ->assertJsonPath('data.id', $scheduleId)
        ->assertJsonPath('data.name', 'Active Mon-Fri 10h Updated')
        ->assertJsonPath('data.effective_from', '2026-01-01')
        ->assertJsonPath('data.working_days', [1, 2, 3, 4, 5])
        ->assertJsonPath('data.grace_minutes', 15);

    $audit = AuditLog::query()
        ->where('action', 'schedule.updated')
        ->where('subject_id', $scheduleId)
        ->first();

    expect($audit)->not->toBeNull();
    expect($audit->user_id)->toBe($admin->id);
    expect($audit->reason)->toBe('Include Friday and add 15-minute grace period');
    expect($audit->old_values)->toBe([
        'name' => 'Active Mon-Thu 10h',
        'working_days' => [1, 2, 3, 4],
        'grace_minutes' => 0,
    ]);
    expect($audit->new_values)->toBe([
        'name' => 'Active Mon-Fri 10h Updated',
        'working_days' => [1, 2, 3, 4, 5],
        'grace_minutes' => 15,
    ]);
});

it('rejects editing historical or future non-current schedule versions', function (): void {
    $admin = User::factory()->admin()->create();
    Sanctum::actingAs($admin);

    $historical = $this->postJson('/api/v1/admin/schedules', validSchedulePayload([
        'name' => 'Historical Schedule',
        'effective_from' => '2025-01-01',
    ]))->assertCreated();

    $this->postJson('/api/v1/admin/schedules', validSchedulePayload([
        'name' => 'Current Active Schedule',
        'effective_from' => '2026-01-01',
    ]))->assertCreated();

    $future = $this->postJson('/api/v1/admin/schedules', validSchedulePayload([
        'name' => 'Future Schedule',
        'effective_from' => '2099-01-01',
    ]))->assertCreated();

    $historicalId = (int) $historical->json('data.id');
    $futureId = (int) $future->json('data.id');

    $this->patchJson("/api/v1/admin/schedules/{$historicalId}", validSchedulePayload([
        'name' => 'Attempted Historical Edit',
    ]))
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['schedule']);

    $this->patchJson("/api/v1/admin/schedules/{$futureId}", validSchedulePayload([
        'name' => 'Attempted Future Edit',
    ]))
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['schedule']);

    expect(WorkSchedule::findOrFail($historicalId)->name)->toBe('Historical Schedule');
    expect(WorkSchedule::findOrFail($futureId)->name)->toBe('Future Schedule');
    expect(AuditLog::query()->where('action', 'schedule.updated')->count())->toBe(0);
});

it('validates chronological windows and working days when updating the active schedule', function (): void {
    $admin = User::factory()->admin()->create();
    Sanctum::actingAs($admin);

    $created = $this->postJson('/api/v1/admin/schedules', validSchedulePayload([
        'effective_from' => '2026-01-01',
    ]))->assertCreated();

    $scheduleId = (int) $created->json('data.id');

    $this->patchJson("/api/v1/admin/schedules/{$scheduleId}", validSchedulePayload([
        'working_days' => [],
    ]))
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['working_days']);

    $this->patchJson("/api/v1/admin/schedules/{$scheduleId}", validSchedulePayload([
        'morning_in_opens' => '09:00',
        'morning_in_late_after' => '08:00',
        'afternoon_out_opens' => '18:00',
        'day_closes' => '17:00',
    ]))
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['morning_in_late_after', 'day_closes']);

    // Afternoon In Opens may equal lunch start (12:00) even when Normal Morning Out ends at 12:20.
    $this->patchJson("/api/v1/admin/schedules/{$scheduleId}", validSchedulePayload([
        'morning_out_opens' => '12:00',
        'morning_out_closes' => '12:20',
        'afternoon_in_opens' => '12:00',
        'afternoon_start' => '13:00',
        'afternoon_in_late_after' => '13:15',
    ]))
        ->assertOk()
        ->assertJsonPath('data.afternoon_in_opens', '12:00');

    // Afternoon In Opens before lunch start is still rejected.
    $this->patchJson("/api/v1/admin/schedules/{$scheduleId}", validSchedulePayload([
        'morning_out_opens' => '12:00',
        'morning_out_closes' => '12:20',
        'afternoon_in_opens' => '11:55',
    ]))
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['afternoon_in_opens']);
});

it('forbids interns and guests from updating schedules', function (): void {
    $admin = User::factory()->admin()->create();
    Sanctum::actingAs($admin);

    $created = $this->postJson('/api/v1/admin/schedules', validSchedulePayload([
        'effective_from' => '2026-01-01',
    ]))->assertCreated();

    $scheduleId = (int) $created->json('data.id');

    $this->app['auth']->forgetGuards();
    $this->patchJson("/api/v1/admin/schedules/{$scheduleId}", validSchedulePayload())
        ->assertUnauthorized();

    $intern = User::factory()->intern()->create(['account_status' => AccountStatus::Active]);
    Sanctum::actingAs($intern);

    $this->patchJson("/api/v1/admin/schedules/{$scheduleId}", validSchedulePayload())
        ->assertForbidden();
});
