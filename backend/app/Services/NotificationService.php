<?php

declare(strict_types=1);

namespace App\Services;

use App\Enums\AccountStatus;
use App\Enums\AttendanceSession;
use App\Enums\UserRole;
use App\Models\InternProfile;
use App\Models\User;
use App\Notifications\AttendanceFlaggedNotification;
use App\Notifications\NewInternRegistrationNotification;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Notifications\DatabaseNotification;
use Illuminate\Support\Facades\Notification;

class NotificationService
{
    /**
     * Send a database notification to all active admin accounts when a new intern registers.
     */
    public function notifyAdminsOfRegistration(User $intern): void
    {
        $admins = User::query()
            ->where('role', UserRole::Admin)
            ->where('account_status', AccountStatus::Active)
            ->get();

        if ($admins->isEmpty()) {
            return;
        }

        Notification::send($admins, new NewInternRegistrationNotification($intern));
    }

    /**
     * Notify active admins when a QR scan is flagged for review (e.g., early lunch-out or late/missing morning scan).
     */
    public function notifyAdminsOfFlaggedScan(
        InternProfile $intern,
        string $internName,
        AttendanceSession $session,
        CarbonImmutable $recordedAtManila,
        string $reason,
    ): void {
        $admins = User::query()
            ->where('role', UserRole::Admin)
            ->where('account_status', AccountStatus::Active)
            ->get();

        if ($admins->isEmpty()) {
            return;
        }

        Notification::send(
            $admins,
            new AttendanceFlaggedNotification($intern, $internName, $session, $recordedAtManila, $reason),
        );
    }

    /**
     * Fetch the admin's unread badge count alongside the latest notifications.
     *
     * @return array{unread_count: int, items: Collection<int, DatabaseNotification>}
     */
    public function listForAdmin(User $admin, int $limit = 10): array
    {
        $clampedLimit = max(1, min($limit, 50));

        return [
            'unread_count' => $admin->unreadNotifications()->count(),
            'items' => $admin->notifications()
                ->latest()
                ->limit($clampedLimit)
                ->get(),
        ];
    }

    /**
     * Mark a single notification owned by the admin as read.
     */
    public function markAsRead(User $admin, string $notificationId): DatabaseNotification
    {
        /** @var DatabaseNotification $notification */
        $notification = $admin->notifications()->findOrFail($notificationId);

        if ($notification->read_at === null) {
            $notification->markAsRead();
        }

        return $notification->fresh() ?? $notification;
    }

    /**
     * Mark all unread notifications for the admin as read.
     */
    public function markAllAsRead(User $admin): int
    {
        return $admin->unreadNotifications()->update([
            'read_at' => CarbonImmutable::now('UTC'),
        ]);
    }

    /**
     * Auto-mark unread new-registration notifications for a reviewed intern as read.
     */
    public function markRegistrationReviewed(User $admin, int $internUserId): void
    {
        $admin->unreadNotifications()
            ->where('type', 'new_registration')
            ->where('data->user_id', $internUserId)
            ->update([
                'read_at' => CarbonImmutable::now('UTC'),
            ]);
    }
}
