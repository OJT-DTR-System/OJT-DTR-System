<?php

declare(strict_types=1);

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class AdminDashboardResource extends JsonResource
{
    /**
     * Format the admin dashboard payload using existing domain API resources.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        /** @var array<string, mixed> $payload */
        $payload = is_array($this->resource) ? $this->resource : [];

        return [
            'summary' => $payload['summary'] ?? [],
            'today' => $payload['today'] ?? [],
            'hours' => $payload['hours'] ?? [],
            'calendar' => [
                'month' => $payload['calendar']['month'] ?? null,
                'days' => $payload['calendar']['days'] ?? [],
                'holidays' => HolidayResource::collection($payload['calendar']['holidays'] ?? []),
            ],
            'upcoming_holidays' => HolidayResource::collection($payload['upcoming_holidays'] ?? []),
            'recent_activity' => AuditLogResource::collection($payload['recent_activity'] ?? []),
            'recent_records' => AdminAttendanceDayResource::collection($payload['recent_records'] ?? []),
            'pending_registrations' => UserResource::collection($payload['pending_registrations'] ?? []),
            'scanner_status' => new ScannerSessionResource($payload['scanner_status'] ?? []),
        ];
    }
}
