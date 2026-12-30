<?php

declare(strict_types=1);

namespace App\Services;

use App\Enums\AccountStatus;
use App\Enums\AttendanceSession;
use App\Enums\UserRole;
use App\Models\AttendanceCorrectionRequest;
use App\Models\InternProfile;
use App\Models\LeaveRequest;
use App\Models\User;
use App\Notifications\AttendanceFlaggedNotification;
use App\Notifications\NewInternRegistrationNotification;
use App\Notifications\SystemNotification;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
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
        $admins = $this->activeAdmins();

        if ($admins->isEmpty()) {
            return;
        }

        Notification::send($admins, new NewInternRegistrationNotification($intern));
    }

    /**
     * Notify active admins when an intern submits a forgot-password request (deduplicated within 15 minutes).
     */
    public function notifyAdminsOfPasswordResetRequest(User $intern): void
    {
        $admins = $this->activeAdmins();

        if ($admins->isEmpty()) {
            return;
        }

        $intern->loadMissing('internProfile.office');
        $cutoff = CarbonImmutable::now('UTC')->subMinutes(15);

        $recipients = $admins->filter(function (User $admin) use ($intern, $cutoff): bool {
            return ! $admin->unreadNotifications()
                ->where('type', 'password_reset_requested')
                ->where('data->user_id', $intern->id)
                ->where('created_at', '>=', $cutoff)
                ->exists();
        });

        if ($recipients->isEmpty()) {
            return;
        }

        Notification::send($recipients, new SystemNotification('password_reset_requested', [
            'user_id' => $intern->id,
            'intern_profile_id' => $intern->internProfile?->id,
            'intern_name' => $intern->name,
            'intern_code' => $intern->internProfile?->intern_code,
            'email' => $intern->email,
            'school' => $intern->internProfile?->school,
            'office_name' => $intern->internProfile?->office?->name,
            'requested_at' => CarbonImmutable::now('Asia/Manila')->toIso8601String(),
        ]));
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
        $admins = $this->activeAdmins();

        if ($admins->isEmpty()) {
            return;
        }

        Notification::send(
            $admins,
            new AttendanceFlaggedNotification($intern, $internName, $session, $recordedAtManila, $reason),
        );
    }

    /**
     * Notify active admins when an intern submits an attendance correction request.
     */
    public function notifyAdminsOfCorrectionRequest(
        AttendanceCorrectionRequest $request,
        InternProfile $intern,
        string $internName,
    ): void {
        $admins = $this->activeAdmins();

        if ($admins->isEmpty()) {
            return;
        }

        Notification::send($admins, new SystemNotification('correction_request_submitted', [
            'request_id' => $request->id,
            'reference_number' => $request->reference_number,
            'intern_profile_id' => $intern->id,
            'intern_name' => $internName,
            'intern_code' => $intern->intern_code,
            'work_date' => $request->work_date->toDateString(),
            'scan_type' => $request->scan_type->value,
            'request_type' => $request->request_type->value,
            'reason' => $request->reason,
        ]));
    }

    /**
     * Notify active admins when an intern submits a leave / excused absence request.
     */
    public function notifyAdminsOfLeaveRequest(
        LeaveRequest $request,
        InternProfile $intern,
        string $internName,
    ): void {
        $admins = $this->activeAdmins();

        if ($admins->isEmpty()) {
            return;
        }

        Notification::send($admins, new SystemNotification('leave_request_submitted', [
            'request_id' => $request->id,
            'intern_profile_id' => $intern->id,
            'intern_name' => $internName,
            'intern_code' => $intern->intern_code,
            'leave_date' => $request->leave_date->toDateString(),
            'leave_type' => $request->leave_type->value,
            'reason' => $request->reason,
        ]));
    }

    /**
     * Notify an intern when their attendance correction request is approved or rejected.
     */
    public function notifyInternOfCorrectionReview(User $internUser, AttendanceCorrectionRequest $request): void
    {
        $internUser->notify(new SystemNotification('correction_request_reviewed', [
            'request_id' => $request->id,
            'reference_number' => $request->reference_number,
            'decision' => $request->status->value,
            'work_date' => $request->work_date->toDateString(),
            'scan_type' => $request->scan_type->value,
            'admin_notes' => $request->admin_notes,
        ]));
    }

    /**
     * Notify an intern when their leave request is approved or rejected.
     */
    public function notifyInternOfLeaveReview(User $internUser, LeaveRequest $request): void
    {
        $internUser->notify(new SystemNotification('leave_request_reviewed', [
            'request_id' => $request->id,
            'decision' => $request->status->value,
            'leave_date' => $request->leave_date->toDateString(),
            'leave_type' => $request->leave_type->value,
            'review_notes' => $request->review_notes,
        ]));
    }

    /**
     * Notify an intern when an admin directly adds, corrects, or voids an attendance scan.
     */
    public function notifyInternOfAttendanceUpdate(
        User $internUser,
        int $attendanceDayId,
        string $workDate,
        AttendanceSession $session,
        string $action,
        ?string $recordedTime,
        string $reason,
    ): void {
        $internUser->notify(new SystemNotification('attendance_updated_by_admin', [
            'attendance_day_id' => $attendanceDayId,
            'work_date' => $workDate,
            'scan_type' => $session->value,
            'action' => $action,
            'recorded_time' => $recordedTime,
            'reason' => $reason,
        ]));
    }

    /**
     * Notify an intern when their QR code is replaced or revoked so they know to update their ID card.
     */
    public function notifyInternOfQrChange(
        User $internUser,
        int $qrCodeId,
        string $action,
        string $reason,
    ): void {
        $internUser->notify(new SystemNotification('qr_status_changed', [
            'qr_code_id' => $qrCodeId,
            'action' => $action,
            'reason' => $reason,
        ]));
    }

    /**
     * Fetch a user's unread badge count alongside their latest notifications.
     *
     * @return array{unread_count: int, items: Collection<int, DatabaseNotification>}
     */
    public function listForUser(User $user, int $limit = 10): array
    {
        $clampedLimit = max(1, min($limit, 50));

        return [
            'unread_count' => $user->unreadNotifications()->count(),
            'items' => $user->notifications()
                ->latest()
                ->limit($clampedLimit)
                ->get(),
        ];
    }

    /**
     * Fetch a user's unread badge count alongside a paginated list of notifications (with optional unread filter).
     *
     * @return array{unread_count: int, paginator: LengthAwarePaginator<int, DatabaseNotification>}
     */
    public function paginateForUser(User $user, int $perPage = 15, ?string $filter = null): array
    {
        $clampedPerPage = max(1, min($perPage, 50));

        $query = $user->notifications()->latest();

        if ($filter === 'unread') {
            $query->whereNull('read_at');
        }

        return [
            'unread_count' => $user->unreadNotifications()->count(),
            'paginator' => $query->paginate($clampedPerPage),
        ];
    }

    /**
     * Backwards-compatible alias for fetching admin notifications.
     *
     * @return array{unread_count: int, items: Collection<int, DatabaseNotification>}
     */
    public function listForAdmin(User $admin, int $limit = 10): array
    {
        return $this->listForUser($admin, $limit);
    }

    /**
     * Mark a single notification owned by the user as read.
     */
    public function markAsRead(User $user, string $notificationId): DatabaseNotification
    {
        /** @var DatabaseNotification $notification */
        $notification = $user->notifications()->findOrFail($notificationId);

        if ($notification->read_at === null) {
            $notification->markAsRead();
        }

        return $notification->fresh() ?? $notification;
    }

    /**
     * Mark all unread notifications for the user as read.
     */
    public function markAllAsRead(User $user): int
    {
        return $user->unreadNotifications()->update([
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

    /**
     * Auto-mark unread correction-request notifications for a reviewed request as read.
     */
    public function markCorrectionRequestReviewed(User $admin, int $requestId): void
    {
        $admin->unreadNotifications()
            ->where('type', 'correction_request_submitted')
            ->where('data->request_id', $requestId)
            ->update([
                'read_at' => CarbonImmutable::now('UTC'),
            ]);
    }

    /**
     * Auto-mark unread leave-request notifications for a reviewed request as read.
     */
    public function markLeaveRequestReviewed(User $admin, int $requestId): void
    {
        $admin->unreadNotifications()
            ->where('type', 'leave_request_submitted')
            ->where('data->request_id', $requestId)
            ->update([
                'read_at' => CarbonImmutable::now('UTC'),
            ]);
    }

    /**
     * Auto-mark unread password-reset request notifications for an intern as read across all active admins.
     */
    public function markPasswordResetHandled(int $internUserId): void
    {
        $admins = $this->activeAdmins();

        if ($admins->isEmpty()) {
            return;
        }

        $now = CarbonImmutable::now('UTC');

        foreach ($admins as $admin) {
            $admin->unreadNotifications()
                ->where('type', 'password_reset_requested')
                ->where('data->user_id', $internUserId)
                ->update([
                    'read_at' => $now,
                ]);
        }
    }

    /**
     * Query all active admin accounts eligible to receive admin notifications.
     *
     * @return Collection<int, User>
     */
    private function activeAdmins(): Collection
    {
        return User::query()
            ->where('role', UserRole::Admin)
            ->where('account_status', AccountStatus::Active)
            ->get();
    }
}
