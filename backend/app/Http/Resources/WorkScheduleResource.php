<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\WorkSchedule;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin WorkSchedule
 */
class WorkScheduleResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'effective_from' => $this->effective_from->toDateString(),
            'working_days' => $this->workingDaysList(),
            'morning_in_opens' => substr($this->morning_in_opens, 0, 5),
            'morning_in_late_after' => substr($this->morning_in_late_after, 0, 5),
            'morning_out_opens' => substr($this->morning_out_opens, 0, 5),
            'morning_out_closes' => substr($this->morning_out_closes, 0, 5),
            'afternoon_in_opens' => substr($this->afternoon_in_opens, 0, 5),
            'afternoon_start' => substr($this->afternoon_start ?? '13:00:00', 0, 5),
            'afternoon_in_late_after' => substr($this->afternoon_in_late_after, 0, 5),
            'afternoon_out_opens' => substr($this->afternoon_out_opens, 0, 5),
            'day_closes' => substr($this->day_closes, 0, 5),
            'grace_minutes' => $this->grace_minutes,
            'min_scan_gap_minutes' => $this->min_scan_gap_minutes ?? 10,
            'required_minutes_per_day' => $this->required_minutes_per_day,
            'max_minutes_per_day' => $this->max_minutes_per_day,
            'created_by' => $this->created_by,
            'creator' => $this->whenLoaded('creator', fn (): array => [
                'id' => $this->creator->id,
                'name' => $this->creator->name,
            ]),
            'created_at' => $this->created_at?->timezone('Asia/Manila')->toIso8601String(),
        ];
    }
}
