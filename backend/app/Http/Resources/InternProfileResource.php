<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\InternProfile;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin InternProfile
 */
class InternProfileResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $hasProgress = array_key_exists('completed_minutes', $this->resource->getAttributes());
        $completedMinutes = $hasProgress ? max(0, (int) $this->resource->getAttribute('completed_minutes')) : 0;
        $requiredMinutes = max(0, (int) $this->required_minutes);
        $remainingMinutes = max(0, $requiredMinutes - $completedMinutes);
        $progressPercent = $requiredMinutes > 0
            ? min(100.0, round(($completedMinutes / $requiredMinutes) * 100, 2))
            : 0.0;

        return [
            'id' => $this->id,
            'intern_code' => $this->intern_code,
            'last_name' => $this->last_name,
            'first_name' => $this->first_name,
            'middle_name' => $this->middle_name,
            'school' => $this->school,
            'course' => $this->course,
            'office_id' => $this->office_id,
            'office' => $this->whenLoaded('office', fn (): ?array => $this->office ? [
                'id' => $this->office->id,
                'name' => $this->office->name,
                'is_active' => $this->office->is_active,
            ] : null),
            'section_unit' => $this->section_unit,
            'contact_number' => $this->contact_number,
            'photo_url' => $this->photoUrl(),
            'required_minutes' => $this->required_minutes,
            'required_hours' => round($this->required_minutes / 60, 2),
            'completed_minutes' => $this->when($hasProgress, $completedMinutes),
            'completed_hours' => $this->when($hasProgress, round($completedMinutes / 60, 2)),
            'remaining_minutes' => $this->when($hasProgress, $remainingMinutes),
            'remaining_hours' => $this->when($hasProgress, round($remainingMinutes / 60, 2)),
            'progress_percent' => $this->when($hasProgress, $progressPercent),
            'start_date' => $this->start_date?->toDateString(),
            'expected_end_date' => $this->expected_end_date?->toDateString(),
            'ojt_status' => $this->ojt_status->value,
            'completed_at' => $this->completed_at?->timezone('Asia/Manila')->toIso8601String(),
            'approved_at' => $this->approved_at?->timezone('Asia/Manila')->toIso8601String(),
            'rejection_reason' => $this->rejection_reason,
        ];
    }
}
