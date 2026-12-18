<?php

declare(strict_types=1);

namespace App\Notifications;

use App\Enums\AttendanceSession;
use App\Models\InternProfile;
use Carbon\CarbonImmutable;
use Illuminate\Notifications\Notification;

class AttendanceFlaggedNotification extends Notification
{
    public function __construct(
        private readonly InternProfile $intern,
        private readonly string $internName,
        private readonly AttendanceSession $session,
        private readonly CarbonImmutable $recordedAtManila,
        private readonly string $reason,
    ) {}

    /**
     * Deliver via Laravel's database notifications table.
     *
     * @return array<int, string>
     */
    public function via(object $notifiable): array
    {
        return ['database'];
    }

    /**
     * Stable notification type key for admin review filtering.
     */
    public function databaseType(object $notifiable): string
    {
        return 'attendance_flagged';
    }

    /**
     * Build the notification payload stored in the database notifications table.
     *
     * @return array<string, mixed>
     */
    public function toArray(object $notifiable): array
    {
        return [
            'intern_profile_id' => $this->intern->id,
            'intern_name' => $this->internName,
            'intern_code' => $this->intern->intern_code,
            'work_date' => $this->recordedAtManila->toDateString(),
            'scan_type' => $this->session->value,
            'recorded_time' => $this->recordedAtManila->format('g:i A'),
            'reason' => $this->reason,
        ];
    }
}
