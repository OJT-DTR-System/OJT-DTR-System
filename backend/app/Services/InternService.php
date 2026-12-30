<?php

declare(strict_types=1);

namespace App\Services;

use App\Enums\AccountStatus;
use App\Enums\AttendanceStatus;
use App\Enums\OjtStatus;
use App\Enums\UserRole;
use App\Models\AttendanceDay;
use App\Models\InternProfile;
use App\Models\Office;
use App\Models\User;
use App\Services\Hours\OjtProgressService;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Throwable;

class InternService
{
    public function __construct(
        private readonly AuditLogger $auditLogger,
        private readonly OjtProgressService $ojtProgressService,
        private readonly ImageCompressionService $imageCompressionService,
        private readonly NotificationService $notificationService,
    ) {}

    /**
     * @return LengthAwarePaginator<int, User>
     */
    public function list(
        ?string $search = null,
        ?AccountStatus $accountStatus = null,
        ?OjtStatus $ojtStatus = null,
        ?int $officeId = null,
        int $perPage = 15,
    ): LengthAwarePaginator {
        $paginator = User::query()
            ->where('role', UserRole::Intern)
            ->when(
                $accountStatus !== null,
                fn (Builder $query) => $query->where('account_status', $accountStatus),
                fn (Builder $query) => $query->whereIn('account_status', [
                    AccountStatus::Active,
                    AccountStatus::Disabled,
                ]),
            )
            ->when(
                $ojtStatus !== null,
                fn (Builder $query) => $query->whereHas(
                    'internProfile',
                    fn (Builder $profileQuery) => $profileQuery->where('ojt_status', $ojtStatus),
                ),
            )
            ->when(
                $officeId !== null,
                fn (Builder $query) => $query->whereHas(
                    'internProfile',
                    fn (Builder $profileQuery) => $profileQuery->where('office_id', $officeId),
                ),
            )
            ->when($search !== null && trim($search) !== '', function (Builder $query) use ($search): void {
                $term = '%'.trim($search).'%';

                $query->where(function (Builder $subQuery) use ($term): void {
                    $subQuery->where('name', 'like', $term)
                        ->orWhere('email', 'like', $term)
                        ->orWhereHas('internProfile', function (Builder $profileQuery) use ($term): void {
                            $profileQuery->where('intern_code', 'like', $term)
                                ->orWhere('first_name', 'like', $term)
                                ->orWhere('last_name', 'like', $term)
                                ->orWhere('school', 'like', $term)
                                ->orWhere('course', 'like', $term);
                        });
                });
            })
            ->with('internProfile.office')
            ->latest()
            ->paginate($perPage);

        $this->attachCompletedMinutes(...$paginator->items());

        return $paginator;
    }

    /**
     * Compute aggregate intern OJT and today's DTR completion counts for the Admin Interns page (TC-145).
     *
     * @return array{
     *     total_interns: int,
     *     active_interns: int,
     *     completed_ojt: int,
     *     today_date: string,
     *     today_completed_dtr: int,
     *     today_incomplete_dtr: int,
     * }
     */
    public function getProgressSummary(): array
    {
        $approvedStatuses = [AccountStatus::Active, AccountStatus::Disabled];
        $todayDate = CarbonImmutable::now('Asia/Manila')->toDateString();
        $nextDate = CarbonImmutable::now('Asia/Manila')->addDay()->toDateString();

        $totalInterns = User::query()
            ->where('role', UserRole::Intern)
            ->whereIn('account_status', $approvedStatuses)
            ->count();

        $activeInterns = User::query()
            ->where('role', UserRole::Intern)
            ->where('account_status', AccountStatus::Active)
            ->count();

        $completedOjt = InternProfile::query()
            ->where('ojt_status', OjtStatus::Completed)
            ->whereHas('user', fn (Builder $query) => $query->whereIn('account_status', $approvedStatuses))
            ->count();

        $completedDayStatuses = [
            AttendanceStatus::Present->value,
            AttendanceStatus::Late->value,
            AttendanceStatus::Undertime->value,
            AttendanceStatus::HalfDay->value,
        ];

        $todayStatusCounts = AttendanceDay::query()
            ->where('work_date', '>=', $todayDate)
            ->where('work_date', '<', $nextDate)
            ->whereHas('internProfile.user', fn (Builder $query) => $query->where('account_status', AccountStatus::Active))
            ->selectRaw('status, COUNT(DISTINCT intern_profile_id) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        $todayCompletedDtr = 0;
        foreach ($completedDayStatuses as $statusValue) {
            $todayCompletedDtr += (int) ($todayStatusCounts[$statusValue] ?? 0);
        }

        $todayIncompleteDtr = (int) ($todayStatusCounts[AttendanceStatus::Incomplete->value] ?? 0);

        return [
            'total_interns' => $totalInterns,
            'active_interns' => $activeInterns,
            'completed_ojt' => $completedOjt,
            'today_date' => $todayDate,
            'today_completed_dtr' => $todayCompletedDtr,
            'today_incomplete_dtr' => $todayIncompleteDtr,
        ];
    }

    /**
     * @throws ValidationException
     */
    public function find(User $intern): User
    {
        $this->ensureManagedIntern($intern);

        $intern->loadMissing('internProfile.office');
        $this->attachCompletedMinutes($intern);

        return $intern;
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ValidationException
     */
    public function update(User $intern, array $data, User $admin, ?string $ipAddress = null): User
    {
        $this->ensureManagedIntern($intern);

        return DB::transaction(function () use ($intern, $data, $admin, $ipAddress): User {
            /** @var InternProfile $profile */
            $profile = $intern->internProfile()->lockForUpdate()->firstOrFail();

            $reason = isset($data['reason']) ? (string) $data['reason'] : null;
            unset($data['reason']);

            $updates = [];
            $oldValues = [];
            $newValues = [];

            $directFields = [
                'last_name',
                'first_name',
                'middle_name',
                'school',
                'course',
                'contact_number',
                'start_date',
                'expected_end_date',
            ];

            foreach ($directFields as $field) {
                if (! array_key_exists($field, $data)) {
                    continue;
                }

                $current = in_array($field, ['start_date', 'expected_end_date'], true)
                    ? $profile->{$field}?->toDateString()
                    : $profile->{$field};

                $incoming = $data[$field];

                if ($current !== $incoming) {
                    $updates[$field] = $incoming;
                    $oldValues[$field] = $current;
                    $newValues[$field] = $incoming;
                }
            }

            if (array_key_exists('required_hours', $data)) {
                $newMinutes = (int) $data['required_hours'] * 60;

                if ($profile->required_minutes !== $newMinutes) {
                    $updates['required_minutes'] = $newMinutes;
                    $oldValues['required_minutes'] = $profile->required_minutes;
                    $oldValues['required_hours'] = round($profile->required_minutes / 60, 2);
                    $newValues['required_minutes'] = $newMinutes;
                    $newValues['required_hours'] = (int) $data['required_hours'];
                }
            }

            if ($updates !== []) {
                $profile->update($updates);

                if (array_key_exists('required_minutes', $updates)) {
                    $this->ojtProgressService->recalculate($profile);
                }

                $fullName = collect([
                    $profile->first_name,
                    $profile->middle_name,
                    $profile->last_name,
                ])->filter()->implode(' ');

                if ($intern->name !== $fullName) {
                    $intern->update(['name' => $fullName]);
                }

                $this->auditLogger->log(
                    actor: $admin,
                    action: 'intern.updated',
                    subject: $intern,
                    oldValues: $oldValues,
                    newValues: $newValues,
                    reason: $reason,
                    ipAddress: $ipAddress,
                );
            }

            $fresh = $intern->fresh('internProfile.office');
            $this->attachCompletedMinutes($fresh);

            return $fresh;
        });
    }

    /**
     * Reassign an intern's office and/or section/unit with a required reason and audit log.
     *
     * @throws ValidationException
     */
    public function updateOffice(
        User $intern,
        int $officeId,
        ?string $sectionUnit,
        User $admin,
        string $reason,
        ?string $ipAddress = null,
    ): User {
        $this->ensureManagedIntern($intern);

        return DB::transaction(function () use ($intern, $officeId, $sectionUnit, $admin, $reason, $ipAddress): User {
            /** @var InternProfile $profile */
            $profile = $intern->internProfile()->with('office')->lockForUpdate()->firstOrFail();

            $newOffice = Office::findOrFail($officeId);
            $normalizedSection = $sectionUnit !== null && trim($sectionUnit) !== ''
                ? trim($sectionUnit)
                : null;

            $oldValues = [];
            $newValues = [];
            $updates = [];

            if ($profile->office_id !== $newOffice->id) {
                $updates['office_id'] = $newOffice->id;
                $oldValues['office_id'] = $profile->office_id;
                $oldValues['office_name'] = $profile->office?->name;
                $newValues['office_id'] = $newOffice->id;
                $newValues['office_name'] = $newOffice->name;
            }

            if ($profile->section_unit !== $normalizedSection) {
                $updates['section_unit'] = $normalizedSection;
                $oldValues['section_unit'] = $profile->section_unit;
                $newValues['section_unit'] = $normalizedSection;
            }

            if ($updates !== []) {
                $profile->update($updates);

                $this->auditLogger->log(
                    actor: $admin,
                    action: 'intern.office_updated',
                    subject: $intern,
                    oldValues: $oldValues,
                    newValues: $newValues,
                    reason: trim($reason),
                    ipAddress: $ipAddress,
                );
            }

            $fresh = $intern->fresh('internProfile.office');
            $this->attachCompletedMinutes($fresh);

            return $fresh;
        });
    }

    /**
     * @throws ValidationException
     */
    public function updateStatus(
        User $intern,
        AccountStatus $status,
        User $admin,
        ?string $reason = null,
        ?string $ipAddress = null,
    ): User {
        $this->ensureManagedIntern($intern);

        if (! in_array($status, [AccountStatus::Active, AccountStatus::Disabled], true)) {
            throw ValidationException::withMessages([
                'account_status' => ['Intern account status can only be set to active or disabled.'],
            ]);
        }

        if ($intern->account_status === $status) {
            $intern->loadMissing('internProfile.office');
            $this->attachCompletedMinutes($intern);

            return $intern;
        }

        return DB::transaction(function () use ($intern, $status, $admin, $reason, $ipAddress): User {
            $oldStatus = $intern->account_status;

            $intern->update([
                'account_status' => $status,
            ]);

            if ($status === AccountStatus::Disabled) {
                $intern->tokens()->delete();
            }

            $this->auditLogger->log(
                actor: $admin,
                action: $status === AccountStatus::Disabled ? 'intern.deactivated' : 'intern.activated',
                subject: $intern,
                oldValues: ['account_status' => $oldStatus->value],
                newValues: ['account_status' => $status->value],
                reason: $reason,
                ipAddress: $ipAddress,
            );

            $fresh = $intern->fresh('internProfile.office');
            $this->attachCompletedMinutes($fresh);

            return $fresh;
        });
    }

    /**
     * Allow an approved intern to upload their own photo once when none exists yet.
     *
     * @throws ValidationException
     */
    public function uploadOwnPhoto(User $intern, UploadedFile $photo, ?string $ipAddress = null): User
    {
        $photoPath = $this->imageCompressionService->storeProfilePhoto($photo);

        try {
            return DB::transaction(function () use ($intern, $photoPath, $ipAddress): User {
                /** @var InternProfile $profile */
                $profile = $intern->internProfile()->lockForUpdate()->firstOrFail();

                if ($profile->photo_path !== null && $profile->photo_path !== '') {
                    throw ValidationException::withMessages([
                        'photo' => ['A profile photo is already uploaded. Please ask an administrator to replace it.'],
                    ]);
                }

                $profile->update([
                    'photo_path' => $photoPath,
                ]);

                $this->auditLogger->log(
                    actor: $intern,
                    action: 'intern.photo_uploaded',
                    subject: $intern,
                    oldValues: ['photo_path' => null],
                    newValues: ['photo_path' => $photoPath],
                    ipAddress: $ipAddress,
                );

                return $intern->fresh('internProfile.office');
            });
        } catch (Throwable $exception) {
            Storage::disk('local')->delete($photoPath);
            throw $exception;
        }
    }

    /**
     * Allow an admin to upload or replace any managed intern's profile photo.
     *
     * @throws ValidationException
     */
    public function updatePhoto(
        User $intern,
        UploadedFile $photo,
        User $admin,
        ?string $reason = null,
        ?string $ipAddress = null,
    ): User {
        $this->ensureManagedIntern($intern);

        $photoPath = $this->imageCompressionService->storeProfilePhoto($photo);

        $oldPhotoPath = null;

        try {
            $updated = DB::transaction(function () use ($intern, $photoPath, $admin, $reason, $ipAddress, &$oldPhotoPath): User {
                /** @var InternProfile $profile */
                $profile = $intern->internProfile()->lockForUpdate()->firstOrFail();
                $oldPhotoPath = $profile->photo_path;

                $profile->update([
                    'photo_path' => $photoPath,
                ]);

                $this->auditLogger->log(
                    actor: $admin,
                    action: 'intern.photo_updated',
                    subject: $intern,
                    oldValues: ['photo_path' => $oldPhotoPath],
                    newValues: ['photo_path' => $photoPath],
                    reason: $reason,
                    ipAddress: $ipAddress,
                );

                return $intern->fresh('internProfile.office');
            });
        } catch (Throwable $exception) {
            Storage::disk('local')->delete($photoPath);
            throw $exception;
        }

        if ($oldPhotoPath !== null && $oldPhotoPath !== '' && $oldPhotoPath !== $photoPath) {
            Storage::disk('local')->delete($oldPhotoPath);
        }

        $this->attachCompletedMinutes($updated);

        return $updated;
    }

    /**
     * Reset a managed intern's password to a temporary password, revoke all active tokens, and enforce change on login.
     *
     * @return array{user: User, temporary_password: string}
     *
     * @throws ValidationException
     */
    public function resetPassword(
        User $intern,
        User $admin,
        string $reason,
        ?string $customPassword = null,
        ?string $ipAddress = null,
    ): array {
        $this->ensureManagedIntern($intern);

        $wasGenerated = $customPassword === null || $customPassword === '';
        $temporaryPassword = $wasGenerated ? $this->generateTemporaryPassword() : $customPassword;

        $updated = DB::transaction(function () use ($intern, $admin, $reason, $temporaryPassword, $wasGenerated, $ipAddress): User {
            $intern->update([
                'password' => $temporaryPassword,
                'must_change_password' => true,
            ]);

            // Revoke all existing sessions so the intern must re-authenticate with the temporary password.
            $intern->tokens()->delete();

            // Audit the reset without ever storing the temporary password or its hash.
            $this->auditLogger->log(
                actor: $admin,
                action: 'intern.password_reset',
                subject: $intern,
                oldValues: null,
                newValues: [
                    'must_change_password' => true,
                    'mode' => $wasGenerated ? 'generated' : 'custom',
                ],
                reason: trim($reason),
                ipAddress: $ipAddress,
            );

            $this->notificationService->markPasswordResetHandled($intern->id);

            $fresh = $intern->fresh('internProfile.office');
            $this->attachCompletedMinutes($fresh);

            return $fresh;
        });

        return [
            'user' => $updated,
            'temporary_password' => $temporaryPassword,
        ];
    }

    /**
     * Generate a cryptographically random 12-character temporary password free of lookalike characters.
     */
    private function generateTemporaryPassword(int $length = 12): string
    {
        $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
        $maxIndex = strlen($alphabet) - 1;
        $password = '';

        for ($i = 0; $i < $length; $i++) {
            $password .= $alphabet[random_int(0, $maxIndex)];
        }

        return $password;
    }

    /**
     * Batch-attach credited completed_minutes to one or more loaded intern users without N+1 queries.
     */
    private function attachCompletedMinutes(User ...$users): void
    {
        $profileIds = collect($users)
            ->map(static fn (User $user): ?int => $user->internProfile?->id)
            ->filter()
            ->values()
            ->all();

        $minutesByProfile = $this->ojtProgressService->completedMinutesByProfileIds($profileIds);

        foreach ($users as $user) {
            if ($user->internProfile !== null) {
                $user->internProfile->setAttribute(
                    'completed_minutes',
                    $minutesByProfile[$user->internProfile->id] ?? 0,
                );
            }
        }
    }

    /**
     * @throws ValidationException
     */
    private function ensureManagedIntern(User $user): void
    {
        if (
            ! $user->isIntern()
            || ! in_array($user->account_status, [AccountStatus::Active, AccountStatus::Disabled], true)
        ) {
            throw ValidationException::withMessages([
                'intern' => ['Only approved or disabled intern accounts can be managed here.'],
            ]);
        }
    }
}
