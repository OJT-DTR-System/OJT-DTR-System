<?php

declare(strict_types=1);

namespace App\Notifications;

use Illuminate\Notifications\Notification;

class SystemNotification extends Notification
{
    /**
     * @param  array<string, mixed>  $payload
     */
    public function __construct(
        private readonly string $notificationType,
        private readonly array $payload,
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
     * Stable notification type key stored in the notifications table.
     */
    public function databaseType(object $notifiable): string
    {
        return $this->notificationType;
    }

    /**
     * Build the notification payload stored in the database notifications table.
     *
     * @return array<string, mixed>
     */
    public function toArray(object $notifiable): array
    {
        return $this->payload;
    }
}
