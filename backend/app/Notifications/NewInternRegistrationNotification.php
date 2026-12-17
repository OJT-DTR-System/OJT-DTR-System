<?php

declare(strict_types=1);

namespace App\Notifications;

use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Notifications\Notification;

class NewInternRegistrationNotification extends Notification
{
    public function __construct(
        private readonly User $intern,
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
     * Use a stable notification type key for API consumers and filtering.
     */
    public function databaseType(object $notifiable): string
    {
        return 'new_registration';
    }

    /**
     * Build the notification payload stored in the database notifications table.
     *
     * @return array<string, mixed>
     */
    public function toArray(object $notifiable): array
    {
        $submittedAt = $this->intern->created_at
            ? CarbonImmutable::instance($this->intern->created_at)
            : CarbonImmutable::now('UTC');

        return [
            'user_id' => $this->intern->id,
            'intern_name' => $this->intern->name,
            'email' => $this->intern->email,
            'school' => $this->intern->internProfile?->school,
            'office_name' => $this->intern->internProfile?->office?->name,
            'submitted_at' => $submittedAt->setTimezone('Asia/Manila')->toIso8601String(),
        ];
    }
}
