<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Services\Attendance\ScanResult;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin ScanResult
 */
class ScanResultResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        /** @var ScanResult $result */
        $result = $this->resource;

        return [
            'state' => $result->state->value,
            'message' => $result->state->message(),
            'intern_name' => $result->internName,
            'intern_email' => $result->internEmail,
            'intern_code' => $result->internCode,
            'photo_url' => $result->photoUrl,
            'session' => $result->session?->value,
            'session_label' => $result->session?->label(),
            'action' => $result->session?->actionLabel(),
            'is_late' => $result->isLate,
            'recorded_at' => $result->recordedAt?->setTimezone('Asia/Manila')->toIso8601String(),
            'recorded_time' => $result->recordedAt?->setTimezone('Asia/Manila')->format('g:i A'),
            'credited_at' => $result->creditedAt?->setTimezone('Asia/Manila')->toIso8601String(),
            'credited_time' => $result->creditedAt?->setTimezone('Asia/Manila')->format('g:i A'),
            'is_late_out_scan' => $result->isLateOutScan,
            'work_date' => $result->workDate,
            'scan_id' => $result->scanId,
            'retry_after_seconds' => $result->retryAfterSeconds,
            'warning' => $result->warning,
            'flagged_for_review' => $result->flaggedForReview,
        ];
    }
}
