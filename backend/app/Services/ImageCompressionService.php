<?php

declare(strict_types=1);

namespace App\Services;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Intervention\Image\Exceptions\ImageException;
use Intervention\Image\Format;
use Intervention\Image\Laravel\Facades\Image;
use Symfony\Component\HttpKernel\Exception\HttpException;

class ImageCompressionService
{
    private const int SCAN_MAX_WIDTH = 640;

    private const int SCAN_WEBP_QUALITY = 75;

    private const int PROFILE_MAX_WIDTH = 800;

    private const int PROFILE_JPEG_QUALITY = 80;

    /**
     * Compress a kiosk attendance capture to WebP (max 640px wide, q75) on private local storage.
     */
    public function storeScanPhoto(UploadedFile $photo, string $directory, string $filenameWithoutExt): string
    {
        $encoded = $this->encodeImage(
            photo: $photo,
            maxWidth: self::SCAN_MAX_WIDTH,
            format: Format::WEBP,
            quality: self::SCAN_WEBP_QUALITY,
            flattenTransparency: false,
        );

        $storedPath = trim($directory, '/')."/{$filenameWithoutExt}.webp";

        if (! Storage::disk('local')->put($storedPath, (string) $encoded)) {
            throw new HttpException(500, 'Unable to store scan photo on private storage.');
        }

        return $storedPath;
    }

    /**
     * Compress an intern profile/ID photo to JPEG (max 800px wide, q80) on private local storage.
     */
    public function storeProfilePhoto(UploadedFile $photo, string $directory = 'intern-photos'): string
    {
        $encoded = $this->encodeImage(
            photo: $photo,
            maxWidth: self::PROFILE_MAX_WIDTH,
            format: Format::JPEG,
            quality: self::PROFILE_JPEG_QUALITY,
            flattenTransparency: true,
        );

        $filename = Str::random(40).'.jpg';
        $storedPath = trim($directory, '/')."/{$filename}";

        if (! Storage::disk('local')->put($storedPath, (string) $encoded)) {
            throw ValidationException::withMessages([
                'photo' => ['Unable to store profile photo. Please try again.'],
            ]);
        }

        return $storedPath;
    }

    /**
     * Decode, auto-orient, downscale, and re-encode an uploaded image while stripping metadata.
     */
    private function encodeImage(
        UploadedFile $photo,
        int $maxWidth,
        Format $format,
        int $quality,
        bool $flattenTransparency,
    ): string {
        $realPath = $photo->getRealPath();

        if (! is_string($realPath) || $realPath === '') {
            throw ValidationException::withMessages([
                'photo' => ['The uploaded photo could not be processed as a valid image.'],
            ]);
        }

        try {
            $image = Image::decodePath($realPath)->orient();

            // Flatten PNG/WebP transparency onto white before JPEG encoding so alpha pixels do not turn black.
            if ($flattenTransparency) {
                $image->fillTransparentAreas('ffffff');
            }

            $image->scaleDown(width: $maxWidth);

            return (string) $image->encodeUsingFormat($format, quality: $quality);
        } catch (ImageException) {
            throw ValidationException::withMessages([
                'photo' => ['The uploaded photo could not be processed as a valid image.'],
            ]);
        }
    }
}
