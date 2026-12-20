<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Enums\ScanPhotoStatus;
use App\Models\AttendanceScan;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin AttendanceScan
 */
class ScanPhotoResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $manilaRecorded = CarbonImmutable::instance($this->recorded_at)->setTimezone('Asia/Manila');
        $day = $this->relationLoaded('attendanceDay') ? $this->attendanceDay : null;
        $intern = ($day !== null && $day->relationLoaded('internProfile')) ? $day->internProfile : null;
        $photo = $this->relationLoaded('photo') ? $this->photo : null;

        $fullName = '';
        if ($intern !== null) {
            $fullName = trim(implode(' ', array_filter([
                $intern->first_name,
                $intern->middle_name,
                $intern->last_name,
            ])));
            if ($fullName === '' && $intern->relationLoaded('user')) {
                $fullName = $intern->user?->name ?? '';
            }
        }

        $isCaptured = $photo !== null
            && $photo->status === ScanPhotoStatus::Captured
            && $photo->photo_path !== null;

        $capturedManila = $photo?->captured_at !== null
            ? CarbonImmutable::instance($photo->captured_at)->setTimezone('Asia/Manila')
            : null;
        $verifiedManila = $photo?->verified_at !== null
            ? CarbonImmutable::instance($photo->verified_at)->setTimezone('Asia/Manila')
            : null;

        return [
            'scan_id' => $this->id,
            'work_date' => $day?->work_date->toDateString() ?? $manilaRecorded->toDateString(),
            'scan_type' => $this->scan_type->value,
            'scan_type_label' => $this->scan_type->label(),
            'recorded_at' => $manilaRecorded->toIso8601String(),
            'recorded_time' => $manilaRecorded->format('g:i A'),
            'attendance_status' => $day?->status->value,
            'intern' => $intern !== null ? [
                'id' => $intern->id,
                'intern_code' => $intern->intern_code,
                'full_name' => $fullName,
                'school' => $intern->school,
                'course' => $intern->course,
            ] : null,
            'photo_status' => $isCaptured ? ScanPhotoStatus::Captured->value : ScanPhotoStatus::Missing->value,
            'has_photo' => $isCaptured,
            'captured_at' => $capturedManila?->toIso8601String(),
            'captured_time' => $capturedManila?->format('g:i A'),
            'verified_at' => $verifiedManila?->toIso8601String(),
            'verified_by_name' => ($photo !== null && $photo->relationLoaded('verifier')) ? $photo->verifier?->name : null,
            'flagged_for_review' => (bool) ($photo?->flagged_for_review ?? false),
            'review_note' => $photo?->review_note,
        ];
    }
}
