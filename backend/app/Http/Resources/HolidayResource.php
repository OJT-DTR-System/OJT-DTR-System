<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\Holiday;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin Holiday
 */
class HolidayResource extends JsonResource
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
            'type' => $this->type->value,
            'type_label' => $this->type->label(),
            'coverage' => $this->coverage ?? 'Nationwide',
            'proclamation_reference' => $this->proclamation_reference,
            'attendance_required' => $this->attendance_required,
            'counts_toward_hours' => $this->counts_toward_hours,
            'is_active' => $this->is_active ?? true,
            'notes' => $this->notes,
            'created_by' => $this->whenLoaded('creator', fn (): ?array => $this->creator !== null ? [
                'id' => $this->creator->id,
                'name' => $this->creator->name,
            ] : null),
            'created_at' => $this->created_at?->setTimezone('Asia/Manila')->toIso8601String(),
            'updated_at' => $this->updated_at?->setTimezone('Asia/Manila')->toIso8601String(),
        ];
    }
}
