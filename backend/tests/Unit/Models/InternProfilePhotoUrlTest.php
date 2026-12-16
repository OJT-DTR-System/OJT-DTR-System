<?php

declare(strict_types=1);

use App\Models\InternProfile;
use Illuminate\Support\Carbon;
use Tests\TestCase;

uses(TestCase::class);

it('returns null when no photo_path is set', function () {
    $profile = new InternProfile(['photo_path' => null]);
    $profile->id = 42;

    expect($profile->photoUrl())->toBeNull();
});

it('returns a stable signed URL within a 30-minute slot and rotates on the next slot', function () {
    $profile = new InternProfile(['photo_path' => 'intern-photos/sample.jpg']);
    $profile->id = 42;

    /* Two scans in the same 08:00-08:29 slot must produce the exact same signed URL */
    Carbon::setTestNow(Carbon::create(2026, 6, 1, 8, 2, 10, 'UTC'));
    $firstUrl = $profile->photoUrl();

    Carbon::setTestNow(Carbon::create(2026, 6, 1, 8, 29, 59, 'UTC'));
    $secondUrl = $profile->photoUrl();

    expect($firstUrl)->not->toBeNull()
        ->and($secondUrl)->toBe($firstUrl);

    /* Crossing into the 08:30 slot must rotate the signed URL */
    Carbon::setTestNow(Carbon::create(2026, 6, 1, 8, 30, 0, 'UTC'));
    $nextSlotUrl = $profile->photoUrl();

    expect($nextSlotUrl)->not->toBe($firstUrl);

    Carbon::setTestNow();
});
