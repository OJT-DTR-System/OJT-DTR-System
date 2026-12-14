<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\HolidayCandidate;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin HolidayCandidate
 */
class HolidayCandidateResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'holiday_date' => $this->holiday_date->toDateString(),
            'name' => $this->name,
            'suggested_type' => $this->suggested_type->value,
            'suggested_type_label' => $this->suggested_type->label(),
            'source' => $this->source,
            'source_ref' => $this->source_ref,
            'detected_at' => $this->detected_at?->setTimezone('Asia/Manila')->toIso8601String(),
            'status' => $this->status->value,
            'status_label' => $this->status->label(),
            'reviewed_by' => $this->whenLoaded('reviewer', fn (): ?array => $this->reviewer !== null ? [
                'id' => $this->reviewer->id,
                'name' => $this->reviewer->name,
            ] : null),
            'reviewed_at' => $this->reviewed_at?->setTimezone('Asia/Manila')->toIso8601String(),
            'holiday_id' => $this->holiday_id,
            'holiday' => $this->whenLoaded('holiday', fn () => $this->holiday !== null ? new HolidayResource($this->holiday) : null),
        ];
    }
}
