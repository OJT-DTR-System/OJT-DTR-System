<?php

declare(strict_types=1);

use App\Enums\AccountStatus;
use App\Enums\AttendanceArrangement;
use App\Enums\AttendanceStatus;
use App\Enums\HolidayCandidateStatus;
use App\Enums\HolidayType;
use App\Enums\OjtStatus;
use App\Enums\UserRole;
use App\Models\AttendanceDay;
use App\Models\AuditLog;
use App\Models\Holiday;
use App\Models\HolidayCandidate;
use App\Models\InternProfile;
use App\Models\User;
use App\Models\WorkSchedule;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

function createHolidayAdmin(): User
{
    return User::factory()->create([
        'role' => UserRole::Admin,
        'account_status' => AccountStatus::Active,
    ]);
}

function createHolidayIntern(int $requiredMinutes = 600): array
{
    $user = User::factory()->create([
        'role' => UserRole::Intern,
        'account_status' => AccountStatus::Active,
    ]);

    $profile = InternProfile::create([
        'user_id' => $user->id,
        'intern_code' => 'OJT-2026-'.str_pad((string) random_int(1, 9999), 4, '0', STR_PAD_LEFT),
        'first_name' => 'Juan',
        'last_name' => 'Dela Cruz',
        'school' => 'DSWD State University',
        'course' => 'BSIT',
        'required_minutes' => $requiredMinutes,
        'start_date' => '2026-12-01',
        'expected_end_date' => '2027-03-01',
        'ojt_status' => OjtStatus::Ongoing,
    ]);

    return [$user, $profile];
}

function createHolidayWorkSchedule(): WorkSchedule
{
    return WorkSchedule::create([
        'name' => 'Default Compressed Week',
        'effective_from' => '2026-01-01',
        'working_days' => '1,2,3,4',
        'morning_in_opens' => '07:00:00',
        'morning_in_late_after' => '08:00:00',
        'morning_out_opens' => '12:00:00',
        'afternoon_in_opens' => '12:30:00',
        'afternoon_in_late_after' => '13:00:00',
        'afternoon_out_opens' => '17:00:00',
        'day_closes' => '19:00:00',
        'grace_minutes' => 15,
        'required_minutes_per_day' => 600,
        'max_minutes_per_day' => 600,
        'created_by' => createHolidayAdmin()->id,
    ]);
}

it('blocks unauthenticated users and interns from holiday admin endpoints', function (): void {
    $this->getJson('/api/v1/admin/holidays')->assertUnauthorized();
    $this->postJson('/api/v1/admin/holidays/detect')->assertUnauthorized();

    [$internUser] = createHolidayIntern();
    Sanctum::actingAs($internUser);

    $this->getJson('/api/v1/admin/holidays')->assertForbidden();
    $this->postJson('/api/v1/admin/holidays', [
        'holiday_date' => '2026-12-25',
        'name' => 'Christmas Day',
        'type' => HolidayType::Regular->value,
    ])->assertForbidden();
});

it('allows admin to add, edit, and remove holidays with audit logs and required delete reason', function (): void {
    $admin = createHolidayAdmin();
    Sanctum::actingAs($admin);

    // Create holiday with default flags inferred from Regular type.
    $createResponse = $this->postJson('/api/v1/admin/holidays', [
        'holiday_date' => '2026-12-25',
        'name' => 'Christmas Day',
        'type' => HolidayType::Regular->value,
        'notes' => 'National regular holiday',
    ]);

    $createResponse->assertCreated()
        ->assertJsonPath('data.holiday_date', '2026-12-25')
        ->assertJsonPath('data.name', 'Christmas Day')
        ->assertJsonPath('data.type', 'regular')
        ->assertJsonPath('data.attendance_required', false)
        ->assertJsonPath('data.counts_toward_hours', false);

    $holidayId = (int) $createResponse->json('data.id');

    expect(AuditLog::query()->where('action', 'holiday.created')->where('subject_id', $holidayId)->exists())->toBeTrue();

    // Edit holiday to special_working with custom flags and reason.
    $updateResponse = $this->patchJson("/api/v1/admin/holidays/{$holidayId}", [
        'holiday_date' => '2026-12-25',
        'name' => 'Christmas Day (Adjusted)',
        'type' => HolidayType::SpecialWorking->value,
        'attendance_required' => true,
        'counts_toward_hours' => true,
        'notes' => 'Updated proclamation',
        'reason' => 'Proclamation revised by office',
    ]);

    $updateResponse->assertOk()
        ->assertJsonPath('data.name', 'Christmas Day (Adjusted)')
        ->assertJsonPath('data.type', 'special_working')
        ->assertJsonPath('data.attendance_required', true)
        ->assertJsonPath('data.counts_toward_hours', true);

    $updateAudit = AuditLog::query()->where('action', 'holiday.updated')->where('subject_id', $holidayId)->first();
    expect($updateAudit)->not->toBeNull()
        ->and($updateAudit->old_values['name'])->toBe('Christmas Day')
        ->and($updateAudit->new_values['name'])->toBe('Christmas Day (Adjusted)')
        ->and($updateAudit->reason)->toBe('Proclamation revised by office');

    // Delete without reason is rejected.
    $this->deleteJson("/api/v1/admin/holidays/{$holidayId}", [])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['reason']);

    // Delete with valid reason removes the holiday and writes an audit log.
    $this->deleteJson("/api/v1/admin/holidays/{$holidayId}", [
        'reason' => 'Duplicate entry removed after review',
    ])->assertOk();

    expect(Holiday::query()->find($holidayId))->toBeNull();

    $deleteAudit = AuditLog::query()->where('action', 'holiday.deleted')->where('subject_id', $holidayId)->first();
    expect($deleteAudit)->not->toBeNull()
        ->and($deleteAudit->old_values['name'])->toBe('Christmas Day (Adjusted)')
        ->and($deleteAudit->new_values)->toBeNull()
        ->and($deleteAudit->reason)->toBe('Duplicate entry removed after review');
});

it('detects PH holidays from Nager.Date, skips duplicates, and handles offline failures gracefully', function (): void {
    $admin = createHolidayAdmin();
    Sanctum::actingAs($admin);

    $currentYear = CarbonImmutable::now('Asia/Manila')->year;
    $nextYear = $currentYear + 1;

    // Pre-seed one confirmed holiday so detection skips it.
    Holiday::create([
        'holiday_date' => "{$currentYear}-01-01",
        'name' => "New Year's Day",
        'type' => HolidayType::Regular,
        'attendance_required' => false,
        'counts_toward_hours' => false,
        'created_by' => $admin->id,
    ]);

    Http::fake([
        "https://date.nager.at/api/v3/PublicHolidays/{$currentYear}/PH" => Http::response([
            ['date' => "{$currentYear}-01-01", 'name' => "New Year's Day", 'localName' => "New Year's Day"],
            ['date' => "{$currentYear}-06-12", 'name' => 'Independence Day', 'localName' => 'Araw ng Kalayaan'],
            ['date' => "{$currentYear}-08-21", 'name' => 'Ninoy Aquino Special Day', 'localName' => 'Ninoy Aquino Day'],
        ], 200),
        "https://date.nager.at/api/v3/PublicHolidays/{$nextYear}/PH" => Http::response([
            ['date' => "{$nextYear}-01-01", 'name' => "New Year's Day", 'localName' => "New Year's Day"],
        ], 200),
    ]);

    $firstRun = $this->postJson('/api/v1/admin/holidays/detect');
    $firstRun->assertOk()
        ->assertJsonPath('data.status', 'ok')
        ->assertJsonPath('data.fetched', 4)
        ->assertJsonPath('data.auto_confirmed', 2)
        ->assertJsonPath('data.inserted', 1)
        ->assertJsonPath('data.skipped', 1);

    // Independence Day (currentYear) and New Year's Day (nextYear) are auto-confirmed statutory regular holidays;
    // Ninoy Aquino Special Day stays pending for admin confirmation.
    expect(Holiday::query()->count())->toBe(3)
        ->and(HolidayCandidate::query()->count())->toBe(1);

    $specialCandidate = HolidayCandidate::query()->where('name', 'Ninoy Aquino Special Day')->first();
    expect($specialCandidate?->suggested_type)->toBe(HolidayType::SpecialNonWorking);

    // Running detection again skips all already-stored candidates and confirmed holidays.
    $secondRun = $this->postJson('/api/v1/admin/holidays/detect');
    $secondRun->assertOk()
        ->assertJsonPath('data.auto_confirmed', 0)
        ->assertJsonPath('data.inserted', 0)
        ->assertJsonPath('data.skipped', 4);
});

it('handles offline or failing Nager.Date responses gracefully without throwing', function (): void {
    $admin = createHolidayAdmin();
    Sanctum::actingAs($admin);

    Http::fake([
        'https://date.nager.at/api/v3/PublicHolidays/*/PH' => Http::response('Service unavailable', 503),
    ]);

    $failedRun = $this->postJson('/api/v1/admin/holidays/detect');
    $failedRun->assertOk()
        ->assertJsonPath('data.status', 'failed')
        ->assertJsonPath('data.inserted', 0);

    expect($failedRun->json('data.errors'))->toHaveCount(2);
});

it('runs the holidays:detect artisan command cleanly', function (): void {
    Http::fake([
        'https://date.nager.at/api/v3/PublicHolidays/2026/PH' => Http::response([
            ['date' => '2026-11-30', 'name' => 'Bonifacio Day', 'localName' => 'Araw ni Bonifacio'],
            ['date' => '2026-12-08', 'name' => 'Feast of the Immaculate Conception', 'localName' => 'Immaculate Conception'],
        ], 200),
    ]);

    $this->artisan('holidays:detect', ['--year' => [2026]])
        ->expectsOutputToContain('auto-confirmed 1')
        ->expectsOutputToContain('inserted 1')
        ->assertSuccessful();

    expect(Holiday::query()->where('name', 'Bonifacio Day')->exists())->toBeTrue()
        ->and(HolidayCandidate::query()->where('name', 'Feast of the Immaculate Conception')->exists())->toBeTrue();
});

it('allows admin to disable an auto-confirmed holiday so it is ignored by attendance rules and not re-enabled on sync', function (): void {
    $admin = createHolidayAdmin();
    Sanctum::actingAs($admin);
    [$internUser, $profile] = createHolidayIntern(480);
    $schedule = createHolidayWorkSchedule();

    $holiday = Holiday::create([
        'holiday_date' => '2026-12-25',
        'name' => 'Christmas Day',
        'type' => HolidayType::Regular,
        'attendance_required' => false,
        'counts_toward_hours' => false,
        'is_active' => true,
        'created_by' => null,
    ]);

    AttendanceDay::create([
        'intern_profile_id' => $profile->id,
        'work_date' => '2026-12-25',
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangement::FullDay,
        'rendered_minutes' => 480,
        'status' => AttendanceStatus::Present,
    ]);

    // Disable holiday -> now counts as a normal working day, so rendered minutes are credited and OJT completes.
    $this->patchJson("/api/v1/admin/holidays/{$holiday->id}", [
        'holiday_date' => '2026-12-25',
        'name' => 'Christmas Day',
        'type' => HolidayType::Regular->value,
        'attendance_required' => false,
        'counts_toward_hours' => false,
        'is_active' => false,
        'reason' => 'Office open for special DSWD relief operations',
    ])->assertOk()
        ->assertJsonPath('data.is_active', false);

    $profile->refresh();
    expect($profile->ojt_status)->toBe(OjtStatus::Completed)
        ->and($profile->completed_at)->not->toBeNull();

    // Re-running detection must skip the disabled holiday instead of re-enabling or duplicating it.
    Http::fake([
        'https://date.nager.at/api/v3/PublicHolidays/2026/PH' => Http::response([
            ['date' => '2026-12-25', 'name' => 'Christmas Day', 'localName' => 'Araw ng Pasko'],
        ], 200),
    ]);

    $this->artisan('holidays:detect', ['--year' => [2026]])
        ->expectsOutputToContain('auto-confirmed 0')
        ->expectsOutputToContain('skipped 1')
        ->assertSuccessful();

    expect($holiday->fresh()->is_active)->toBeFalse();
});

it('confirms a candidate with optional edits and dismisses another candidate with audit logs', function (): void {
    $admin = createHolidayAdmin();
    Sanctum::actingAs($admin);

    $toConfirm = HolidayCandidate::create([
        'holiday_date' => '2026-12-30',
        'name' => 'Rizal Day',
        'suggested_type' => HolidayType::Regular,
        'source' => 'nager_date',
        'detected_at' => CarbonImmutable::now('Asia/Manila')->utc(),
        'status' => HolidayCandidateStatus::Pending,
    ]);

    $toDismiss = HolidayCandidate::create([
        'holiday_date' => '2026-12-31',
        'name' => 'New Year Eve',
        'suggested_type' => HolidayType::SpecialNonWorking,
        'source' => 'nager_date',
        'detected_at' => CarbonImmutable::now('Asia/Manila')->utc(),
        'status' => HolidayCandidateStatus::Pending,
    ]);

    $confirmResponse = $this->postJson("/api/v1/admin/holidays/candidates/{$toConfirm->id}/confirm", [
        'name' => 'Jose Rizal Day',
        'type' => HolidayType::Regular->value,
        'notes' => 'Confirmed from Nager.Date',
    ]);

    $confirmResponse->assertCreated()
        ->assertJsonPath('data.name', 'Jose Rizal Day')
        ->assertJsonPath('data.holiday_date', '2026-12-30');

    $toConfirm->refresh();
    expect($toConfirm->status)->toBe(HolidayCandidateStatus::Confirmed)
        ->and($toConfirm->holiday_id)->toBe((int) $confirmResponse->json('data.id'))
        ->and(AuditLog::query()->where('action', 'holiday_candidate.confirmed')->where('subject_id', $toConfirm->id)->exists())->toBeTrue();

    $dismissResponse = $this->postJson("/api/v1/admin/holidays/candidates/{$toDismiss->id}/dismiss", [
        'reason' => 'Not observed locally',
    ]);

    $dismissResponse->assertOk()
        ->assertJsonPath('data.status', 'dismissed');

    expect(AuditLog::query()->where('action', 'holiday_candidate.dismissed')->where('subject_id', $toDismiss->id)->exists())->toBeTrue();
});

it('prevents absences on non-working holidays, allows absences on special working holidays, and recalculates OJT progress', function (): void {
    $admin = createHolidayAdmin();
    $schedule = createHolidayWorkSchedule();
    [, $intern] = createHolidayIntern(requiredMinutes: 600);

    Sanctum::actingAs($admin);

    // 2026-12-07 is a Monday (working day in Mon-Thu schedule).
    // Create a confirmed non-working holiday on 2026-12-07.
    $this->postJson('/api/v1/admin/holidays', [
        'holiday_date' => '2026-12-07',
        'name' => 'Local Non-Working Day',
        'type' => HolidayType::Local->value,
        'attendance_required' => false,
        'counts_toward_hours' => false,
    ])->assertCreated();

    $missingNonWorking = $this->getJson('/api/v1/admin/attendance/missing?date=2026-12-07');
    $missingNonWorking->assertOk()
        ->assertJsonPath('data.is_holiday', true)
        ->assertJsonPath('data.records', []);

    // 2026-12-08 is a Tuesday (working day). Special working holiday still flags absent interns.
    $this->postJson('/api/v1/admin/holidays', [
        'holiday_date' => '2026-12-08',
        'name' => 'Special Working Day',
        'type' => HolidayType::SpecialWorking->value,
        'attendance_required' => true,
        'counts_toward_hours' => true,
    ])->assertCreated();

    $missingWorking = $this->getJson('/api/v1/admin/attendance/missing?date=2026-12-08');
    $missingWorking->assertOk()
        ->assertJsonPath('data.is_holiday', false);
    expect($missingWorking->json('data.records'))->toHaveCount(1)
        ->and($missingWorking->json('data.records.0.type'))->toBe('absent');

    // Give the intern 600 rendered minutes on 2026-12-09 (meets required_minutes = 600 -> Completed).
    AttendanceDay::create([
        'intern_profile_id' => $intern->id,
        'work_date' => '2026-12-09',
        'work_schedule_id' => $schedule->id,
        'arrangement' => AttendanceArrangement::FullDay,
        'status' => AttendanceStatus::Present,
        'rendered_minutes' => 600,
    ]);
    $intern->update(['ojt_status' => OjtStatus::Completed, 'completed_at' => CarbonImmutable::now('Asia/Manila')->utc()]);

    // Adding a non-crediting holiday on 2026-12-09 excludes those hours and moves intern back to Ongoing.
    $holidayResponse = $this->postJson('/api/v1/admin/holidays', [
        'holiday_date' => '2026-12-09',
        'name' => 'Retroactive Office Suspension',
        'type' => HolidayType::OfficeSuspension->value,
        'attendance_required' => false,
        'counts_toward_hours' => false,
    ])->assertCreated();

    $intern->refresh();
    expect($intern->ojt_status)->toBe(OjtStatus::Ongoing)
        ->and($intern->completed_at)->toBeNull();

    // Removing that holiday restores the intern to Completed.
    $holidayId = (int) $holidayResponse->json('data.id');
    $this->deleteJson("/api/v1/admin/holidays/{$holidayId}", [
        'reason' => 'Suspension lifted retroactively',
    ])->assertOk();

    $intern->refresh();
    expect($intern->ojt_status)->toBe(OjtStatus::Completed)
        ->and($intern->completed_at)->not->toBeNull();
});

it('accurately classifies detected Philippine holidays and refreshes stale pending candidate types', function (): void {
    $admin = createHolidayAdmin();
    Sanctum::actingAs($admin);

    $currentYear = CarbonImmutable::now('Asia/Manila')->year;
    $nextYear = $currentYear + 1;

    // Seed a previously misclassified pending candidate to verify re-detect updates its suggested_type.
    $staleCandidate = HolidayCandidate::create([
        'holiday_date' => "{$nextYear}-02-06",
        'name' => 'Chinese New Year',
        'suggested_type' => HolidayType::Regular,
        'source' => 'nager_date',
        'detected_at' => CarbonImmutable::now('Asia/Manila')->utc(),
        'status' => HolidayCandidateStatus::Pending,
    ]);

    Http::fake([
        "https://date.nager.at/api/v3/PublicHolidays/{$currentYear}/PH" => Http::response([
            ['date' => "{$currentYear}-02-25", 'name' => 'EDSA People Power Revolution Anniversary'],
            ['date' => "{$currentYear}-11-01", 'name' => "All Saints' Day"],
            ['date' => "{$currentYear}-12-25", 'name' => 'Christmas Day'],
        ], 200),
        "https://date.nager.at/api/v3/PublicHolidays/{$nextYear}/PH" => Http::response([
            ['date' => "{$nextYear}-02-06", 'name' => 'Chinese New Year'],
            ['date' => "{$nextYear}-03-27", 'name' => 'Holy Saturday'],
            ['date' => "{$nextYear}-08-21", 'name' => 'Ninoy Aquino Day'],
            ['date' => "{$nextYear}-12-24", 'name' => 'Christmas Eve'],
            ['date' => "{$nextYear}-12-31", 'name' => 'Last Day of The Year'],
        ], 200),
    ]);

    $this->postJson('/api/v1/admin/holidays/detect')
        ->assertOk()
        ->assertJsonPath('data.auto_confirmed', 1)
        ->assertJsonPath('data.inserted', 6)
        ->assertJsonPath('data.skipped', 1);

    $staleCandidate->refresh();
    expect($staleCandidate->suggested_type)->toBe(HolidayType::SpecialNonWorking);

    $christmas = Holiday::query()->where('name', 'Christmas Day')->first();
    expect($christmas)->not->toBeNull()
        ->and($christmas?->type)->toBe(HolidayType::Regular)
        ->and($christmas?->is_active)->toBeTrue();

    $byName = HolidayCandidate::query()->get()->keyBy('name');
    expect($byName['EDSA People Power Revolution Anniversary']->suggested_type)->toBe(HolidayType::SpecialWorking)
        ->and($byName["All Saints' Day"]->suggested_type)->toBe(HolidayType::SpecialNonWorking)
        ->and($byName['Holy Saturday']->suggested_type)->toBe(HolidayType::SpecialNonWorking)
        ->and($byName['Ninoy Aquino Day']->suggested_type)->toBe(HolidayType::SpecialNonWorking)
        ->and($byName['Christmas Eve']->suggested_type)->toBe(HolidayType::SpecialNonWorking)
        ->and($byName['Last Day of The Year']->suggested_type)->toBe(HolidayType::SpecialNonWorking);
});
