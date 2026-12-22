<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\LeaveRequest;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin LeaveRequest */
class LeaveRequestResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'intern_profile_id' => $this->intern_profile_id,
            'leave_date' => $this->leave_date?->toDateString(),
            'leave_type' => $this->leave_type?->value,
            'leave_type_label' => $this->leave_type?->label(),
            'reason' => $this->reason,
            'has_document' => $this->document_path !== null,
            'status' => $this->status?->value,
            'status_label' => $this->status?->label(),
            'review_notes' => $this->review_notes,
            'reviewed_at' => $this->reviewed_at
                ? CarbonImmutable::instance($this->reviewed_at)->setTimezone('Asia/Manila')->toIso8601String()
                : null,
            'created_at' => $this->created_at
                ? CarbonImmutable::instance($this->created_at)->setTimezone('Asia/Manila')->toIso8601String()
                : null,
            'intern' => $this->whenLoaded('internProfile', fn () => [
                'id' => $this->internProfile->id,
                'intern_code' => $this->internProfile->intern_code,
                'full_name' => $this->internProfile->user?->name ?? "{$this->internProfile->first_name} {$this->internProfile->last_name}",
            ]),
            'reviewer' => $this->whenLoaded('reviewer', fn () => $this->reviewer ? [
                'id' => $this->reviewer->id,
                'name' => $this->reviewer->name,
            ] : null),
        ];
    }
}
