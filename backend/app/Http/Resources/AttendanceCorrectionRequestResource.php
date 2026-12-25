<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\AttendanceCorrectionRequest;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin AttendanceCorrectionRequest
 */
class AttendanceCorrectionRequestResource extends JsonResource
{
    /**
     * Transform an attendance correction request into an API response array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $workDate = $this->work_date->toDateString();
        $requestedTime = $this->requested_time !== null ? substr((string) $this->requested_time, 0, 5) : null;
        $currentTime = $this->current_recorded_time !== null ? substr((string) $this->current_recorded_time, 0, 5) : null;

        return [
            'id' => $this->id,
            'reference_number' => $this->reference_number,
            'intern_profile_id' => $this->intern_profile_id,
            'intern' => $this->whenLoaded('internProfile', function (): array {
                $intern = $this->internProfile;
                $fullName = trim(implode(' ', array_filter([$intern->first_name, $intern->last_name])));

                return [
                    'id' => $intern->id,
                    'intern_code' => $intern->intern_code,
                    'full_name' => $fullName !== '' ? $fullName : ($intern->user?->name ?? 'Unknown Intern'),
                ];
            }),
            'work_date' => $workDate,
            'scan_type' => $this->scan_type->value,
            'scan_type_label' => $this->scan_type->label(),
            'request_type' => ($this->request_type?->value) ?? 'change',
            'current_time' => $currentTime,
            'current_time_display' => $currentTime !== null
                ? CarbonImmutable::parse("{$workDate} {$currentTime}", 'Asia/Manila')->format('g:i A')
                : null,
            'requested_time' => $requestedTime,
            'requested_time_display' => $requestedTime !== null
                ? CarbonImmutable::parse("{$workDate} {$requestedTime}", 'Asia/Manila')->format('g:i A')
                : null,
            'reason' => $this->reason,
            'status' => $this->status->value,
            'status_label' => $this->status->label(),
            'admin_notes' => $this->admin_notes,
            'reviewed_by' => $this->reviewed_by,
            'reviewer' => $this->whenLoaded('reviewer', fn (): ?array => $this->reviewer !== null ? [
                'id' => $this->reviewer->id,
                'name' => $this->reviewer->name,
            ] : null),
            'reviewed_at' => $this->reviewed_at?->setTimezone('Asia/Manila')->toIso8601String(),
            'applied_attendance_day_id' => $this->applied_attendance_day_id,
            'day_summary' => $this->getAttribute('day_summary'),
            'created_at' => $this->created_at?->setTimezone('Asia/Manila')->toIso8601String(),
        ];
    }
}
