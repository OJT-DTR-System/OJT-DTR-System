<?php

declare(strict_types=1);

use App\Services\ImageCompressionService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

uses(TestCase::class);

/* Create a temporary PNG image with alpha transparency and noisy pixels for compression tests */
function createNoisyTransparentPng(int $width, int $height): UploadedFile
{
    $tmpPath = tempnam(sys_get_temp_dir(), 'dtr-img-');
    $gd = imagecreatetruecolor($width, $height);
    imagealphablending($gd, false);
    imagesavealpha($gd, true);
    $transparent = imagecolorallocatealpha($gd, 0, 0, 0, 127);
    imagefill($gd, 0, 0, $transparent);

    // Paint varied colored blocks so PNG is large and compression savings are measurable.
    for ($y = 0; $y < $height; $y += 20) {
        for ($x = 0; $x < $width; $x += 20) {
            $color = imagecolorallocatealpha($gd, ($x * 3) % 255, ($y * 5) % 255, (($x + $y) * 7) % 255, 0);
            imagefilledrectangle($gd, $x, $y, min($width - 1, $x + 15), min($height - 1, $y + 15), $color);
        }
    }

    imagepng($gd, $tmpPath, 0);
    imagedestroy($gd);

    return new UploadedFile($tmpPath, 'large.png', 'image/png', null, true);
}

it('compresses and downscales an oversized scan photo to WebP max 640px wide', function (): void {
    Storage::fake('local');
    $service = app(ImageCompressionService::class);
    $file = createNoisyTransparentPng(1600, 1200);
    $originalSize = filesize($file->getRealPath());

    $storedPath = $service->storeScanPhoto($file, 'scan-photos/2026-12-26', 'scan-10-abc');

    expect($storedPath)->toBe('scan-photos/2026-12-26/scan-10-abc.webp');
    Storage::disk('local')->assertExists($storedPath);

    $bytes = Storage::disk('local')->get($storedPath);
    $info = getimagesizefromstring($bytes);

    expect($info)->not->toBeFalse()
        ->and($info['mime'])->toBe('image/webp')
        ->and($info[0])->toBe(640)
        ->and($info[1])->toBe(480)
        ->and(strlen($bytes))->toBeLessThan($originalSize);
});

it('does not upscale small scan photos when compressing to WebP', function (): void {
    Storage::fake('local');
    $service = app(ImageCompressionService::class);
    $file = UploadedFile::fake()->image('small.jpg', 320, 240);

    $storedPath = $service->storeScanPhoto($file, 'scan-photos/2026-12-26', 'scan-11-xyz');
    $bytes = Storage::disk('local')->get($storedPath);
    $info = getimagesizefromstring($bytes);

    expect($info)->not->toBeFalse()
        ->and($info['mime'])->toBe('image/webp')
        ->and($info[0])->toBe(320)
        ->and($info[1])->toBe(240);
});

it('compresses and downscales an oversized transparent PNG profile photo to JPEG max 800px wide', function (): void {
    Storage::fake('local');
    $service = app(ImageCompressionService::class);
    $file = createNoisyTransparentPng(1600, 1200);
    $originalSize = filesize($file->getRealPath());

    $storedPath = $service->storeProfilePhoto($file);

    expect($storedPath)->toStartWith('intern-photos/')
        ->and($storedPath)->toEndWith('.jpg');
    Storage::disk('local')->assertExists($storedPath);

    $bytes = Storage::disk('local')->get($storedPath);
    $info = getimagesizefromstring($bytes);

    expect($info)->not->toBeFalse()
        ->and($info['mime'])->toBe('image/jpeg')
        ->and($info[0])->toBe(800)
        ->and($info[1])->toBe(600)
        ->and(strlen($bytes))->toBeLessThan($originalSize);
});

it('does not upscale small profile photos when compressing to JPEG', function (): void {
    Storage::fake('local');
    $service = app(ImageCompressionService::class);
    $file = UploadedFile::fake()->image('portrait.png', 400, 400);

    $storedPath = $service->storeProfilePhoto($file);
    $bytes = Storage::disk('local')->get($storedPath);
    $info = getimagesizefromstring($bytes);

    expect($info)->not->toBeFalse()
        ->and($info['mime'])->toBe('image/jpeg')
        ->and($info[0])->toBe(400)
        ->and($info[1])->toBe(400);
});

it('throws a validation exception when given a corrupt non-image file', function (): void {
    Storage::fake('local');
    $service = app(ImageCompressionService::class);
    $corrupt = UploadedFile::fake()->createWithContent('spoofed.jpg', 'not-a-real-image-payload');

    expect(fn () => $service->storeScanPhoto($corrupt, 'scan-photos/2026-12-26', 'scan-99-bad'))
        ->toThrow(ValidationException::class);
});
