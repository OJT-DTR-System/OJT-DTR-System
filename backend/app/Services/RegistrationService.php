<?php

declare(strict_types=1);

namespace App\Services;

use App\Enums\AccountStatus;
use App\Enums\UserRole;
use App\Models\InternProfile;
use App\Models\User;
use App\Services\Qr\QrCodeService;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class RegistrationService
{
    public function __construct(
        private readonly AuditLogger $auditLogger,
        private readonly QrCodeService $qrCodeService,
        private readonly NotificationService $notificationService,
    ) {}

    /**
     * @return LengthAwarePaginator<int, User>
     */
    public function list(?AccountStatus $status = null, int $perPage = 15): LengthAwarePaginator
    {
        return User::query()
            ->where('role', UserRole::Intern)
            ->when($status !== null, fn ($query) => $query->where('account_status', $status))
            ->with('internProfile')
            ->latest()
            ->paginate($perPage);
    }

    /**
     * @throws ValidationException
     */
    public function approve(User $user, User $admin, ?string $ipAddress = null): User
    {
        $this->ensurePendingIntern($user);

        return DB::transaction(function () use ($user, $admin, $ipAddress): User {
            /** @var InternProfile $profile */
            $profile = $user->internProfile()->lockForUpdate()->firstOrFail();

            $internCode = $profile->intern_code ?? sprintf(
                'OJT-%s-%04d',
                CarbonImmutable::now('Asia/Manila')->year,
                $profile->id,
            );

            $user->update([
                'account_status' => AccountStatus::Active,
            ]);

            $profile->update([
                'intern_code' => $internCode,
                'approved_by' => $admin->id,
                'approved_at' => CarbonImmutable::now('UTC'),
                'rejection_reason' => null,
            ]);

            $this->auditLogger->log(
                actor: $admin,
                action: 'registration.approved',
                subject: $user,
                oldValues: ['account_status' => AccountStatus::Pending->value],
                newValues: [
                    'account_status' => AccountStatus::Active->value,
                    'intern_code' => $internCode,
                ],
                ipAddress: $ipAddress,
            );

            // Auto-issue the intern's initial active QR identifier upon approval.
            $this->qrCodeService->generateForProfile(
                profile: $profile,
                admin: $admin,
                reason: 'Initial QR generated on approval',
                ipAddress: $ipAddress,
            );

            // Auto-mark matching unread registration notification as read.
            $this->notificationService->markRegistrationReviewed($admin, $user->id);

            return $user->fresh('internProfile');
        });
    }

    /**
     * @throws ValidationException
     */
    public function reject(User $user, User $admin, string $reason, ?string $ipAddress = null): User
    {
        $this->ensurePendingIntern($user);

        return DB::transaction(function () use ($user, $admin, $reason, $ipAddress): User {
            /** @var InternProfile $profile */
            $profile = $user->internProfile()->lockForUpdate()->firstOrFail();

            $user->update([
                'account_status' => AccountStatus::Rejected,
            ]);

            $profile->update([
                'rejection_reason' => $reason,
            ]);

            $this->auditLogger->log(
                actor: $admin,
                action: 'registration.rejected',
                subject: $user,
                oldValues: ['account_status' => AccountStatus::Pending->value],
                newValues: ['account_status' => AccountStatus::Rejected->value],
                reason: $reason,
                ipAddress: $ipAddress,
            );

            // Auto-mark matching unread registration notification as read.
            $this->notificationService->markRegistrationReviewed($admin, $user->id);

            return $user->fresh('internProfile');
        });
    }

    /**
     * @throws ValidationException
     */
    private function ensurePendingIntern(User $user): void
    {
        if (! $user->isIntern() || $user->account_status !== AccountStatus::Pending) {
            throw ValidationException::withMessages([
                'user' => ['Only pending intern registrations can be reviewed.'],
            ]);
        }
    }
}
