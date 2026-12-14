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
