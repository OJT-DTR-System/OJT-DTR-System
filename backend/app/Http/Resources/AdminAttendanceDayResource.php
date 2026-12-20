<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Enums\AttendanceSession;
use App\Enums\ScanMethod;
use App\Enums\ScanPhotoStatus;
use App\Models\AttendanceDay;
use App\Models\AttendanceScan;
use App\Models\WorkSchedule;
use App\Services\Attendance\CreditedTimeResolver;
use App\Services\Attendance\InternDtrService;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin AttendanceDay
 */
class AdminAttendanceDayResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $effectiveScans = $this->relationLoaded('scans')
            ? $this->effectiveScans()
            : [];
        $schedule = $this->relationLoaded('workSchedule') ? $this->workSchedule : null;
        $creditedTimeResolver = new CreditedTimeResolver;
        $undertimeMinutes = $this->undertime_minutes ?? 0;
        $remarks = InternDtrService::resolveRemarks(
            status: $this->status->value,
            arrangement: $this->arrangement,
            effectiveScans: $effectiveScans,
            undertimeMinutes: $undertimeMinutes,
        );

        return [
            'id' => $this->id,
            'work_date' => $this->work_date->toDateString(),
            'arrangement' => $this->arrangement->value,
            'status' => $this->status->value,
            'remarks' => $remarks,
            'remarks_text' => $remarks !== [] ? implode(', ', $remarks) : '—',
            'rendered_minutes' => $this->rendered_minutes,
            'rendered_hours' => round($this->rendered_minutes / 60, 2),
            'undertime_minutes' => $undertimeMinutes,
            'intern' => $this->whenLoaded('internProfile', function (): array {
                $fullName = trim(implode(' ', array_filter([
                    $this->internProfile->first_name,
                    $this->internProfile->middle_name,
                    $this->internProfile->last_name,
                ])));

                return [
                    'id' => $this->internProfile->id,
                    'intern_code' => $this->internProfile->intern_code,
                    'full_name' => $fullName !== ''
                        ? $fullName
                        : ($this->internProfile->relationLoaded('user') ? ($this->internProfile->user?->name ?? '') : ''),
                    'school' => $this->internProfile->school,
                    'course' => $this->internProfile->course,
                ];
            }),
            'morning_in' => $this->whenLoaded('scans', fn (): ?array => $this->formatSlot($effectiveScans[AttendanceSession::MorningIn->value] ?? null, $schedule, $creditedTimeResolver)),
            'morning_out' => $this->whenLoaded('scans', fn (): ?array => $this->formatSlot($effectiveScans[AttendanceSession::MorningOut->value] ?? null, $schedule, $creditedTimeResolver)),
            'afternoon_in' => $this->whenLoaded('scans', fn (): ?array => $this->formatSlot($effectiveScans[AttendanceSession::AfternoonIn->value] ?? null, $schedule, $creditedTimeResolver)),
            'afternoon_out' => $this->whenLoaded('scans', fn (): ?array => $this->formatSlot($effectiveScans[AttendanceSession::AfternoonOut->value] ?? null, $schedule, $creditedTimeResolver)),
            'scans' => $this->whenLoaded('scans', function (): array {
                return $this->scans
                    ->sortBy('id')
                    ->values()
                    ->map(fn (AttendanceScan $scan): array => $this->formatScanHistoryItem($scan))
                    ->all();
            }),
        ];
    }

    /**
     * Format an effective scan slot in Asia/Manila for table display and quick correction.
     *
     * @return array<string, mixed>|null
     */
    private function formatSlot(
        ?AttendanceScan $scan,
        ?WorkSchedule $schedule,
        CreditedTimeResolver $creditedTimeResolver,
    ): ?array {
        if ($scan === null) {
            return null;
        }

        $manila = CarbonImmutable::instance($scan->recorded_at)->setTimezone('Asia/Manila');
        $credited = $schedule !== null ? $creditedTimeResolver->credit($scan, $schedule) : $manila;
        $isFlaggedEarlyOut = $scan->scan_type === AttendanceSession::MorningOut
            && $scan->method === ScanMethod::Qr
            && $schedule !== null
            && $manila->lessThan(
                CarbonImmutable::parse("{$manila->toDateString()} {$schedule->morning_out_opens}", 'Asia/Manila')->subMinutes(30),
            );

        $photoSummary = null;
        if ($scan->method === ScanMethod::Qr && $scan->relationLoaded('photo')) {
            $photo = $scan->photo;
            $isCaptured = $photo !== null
                && $photo->status === ScanPhotoStatus::Captured
                && $photo->photo_path !== null;
            $verifiedManila = $photo?->verified_at !== null
                ? CarbonImmutable::instance($photo->verified_at)->setTimezone('Asia/Manila')
                : null;

            $photoSummary = [
                'status' => $isCaptured ? ScanPhotoStatus::Captured->value : ScanPhotoStatus::Missing->value,
                'has_photo' => $isCaptured,
                'verified_at' => $verifiedManila?->toIso8601String(),
                'verified_by_name' => ($photo !== null && $photo->relationLoaded('verifier')) ? $photo->verifier?->name : null,
                'flagged_for_review' => (bool) ($photo?->flagged_for_review ?? false),
                'review_note' => $photo?->review_note,
            ];
        }

        return [
            'id' => $scan->id,
            'recorded_at' => $manila->toIso8601String(),
            'recorded_time' => $manila->format('g:i A'),
            'recorded_time_24' => $manila->format('H:i'),
            'credited_at' => $credited->toIso8601String(),
            'credited_time' => $credited->format('g:i A'),
            'is_late_out_scan' => false,
            'is_flagged_early_out' => $isFlaggedEarlyOut,
            'is_late' => $scan->is_late,
            'method' => $scan->method->value,
            'reason' => $scan->reason,
            'photo' => $photoSummary,
        ];
    }

    /**
     * Format an append-only scan history item with recorder metadata in Asia/Manila.
     *
     * @return array<string, mixed>
     */
    private function formatScanHistoryItem(AttendanceScan $scan): array
    {
        $manila = CarbonImmutable::instance($scan->recorded_at)->setTimezone('Asia/Manila');

        return [
            'id' => $scan->id,
            'scan_type' => $scan->scan_type->value,
            'recorded_at' => $manila->toIso8601String(),
            'recorded_time' => $manila->format('g:i A'),
            'recorded_time_24' => $manila->format('H:i'),
            'method' => $scan->method->value,
            'is_late' => $scan->is_late,
            'is_voided' => $scan->is_voided,
            'corrects_scan_id' => $scan->corrects_scan_id,
            'reason' => $scan->reason,
            'recorded_by_name' => $scan->relationLoaded('recorder') ? $scan->recorder?->name : null,
            'created_at' => $scan->created_at?->timezone('Asia/Manila')->toIso8601String(),
        ];
    }
}
