<?php

declare(strict_types=1);

namespace App\Services\Auth;

use App\Enums\AccountStatus;
use App\Enums\OjtStatus;
use App\Enums\UserRole;
use App\Exceptions\Auth\AccountNotApprovedException;
use App\Models\InternProfile;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\ImageCompressionService;
use App\Services\NotificationService;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\PersonalAccessToken;

class AuthService
{
    public function __construct(
        private readonly AuditLogger $auditLogger,
        private readonly NotificationService $notificationService,
        private readonly ImageCompressionService $imageCompressionService,
    ) {}

    /**
     * @param  array<string, mixed>  $data
     */
    public function registerIntern(array $data): User
    {
        $photoPath = null;
        if (isset($data['photo']) && $data['photo'] instanceof UploadedFile) {
            $photoPath = $this->imageCompressionService->storeProfilePhoto($data['photo']);
        }

        try {
            return DB::transaction(function () use ($data, $photoPath): User {
                $fullName = collect([
                    $data['first_name'],
                    $data['middle_name'] ?? null,
                    $data['last_name'],
                ])->filter()->implode(' ');

                $user = User::create([
                    'name' => $fullName,
                    'email' => $data['email'],
                    'password' => $data['password'],
                    'role' => UserRole::Intern,
                    'account_status' => AccountStatus::Pending,
                ]);

                $profile = InternProfile::create([
                    'user_id' => $user->id,
                    'last_name' => $data['last_name'],
                    'first_name' => $data['first_name'],
                    'middle_name' => $data['middle_name'] ?? null,
                    'school' => $data['school'],
                    'course' => $data['course'],
                    'office_id' => (int) $data['office_id'],
                    'contact_number' => $data['contact_number'] ?? null,
                    'photo_path' => $photoPath,
                    'required_minutes' => (int) $data['required_hours'] * 60,
                    'start_date' => $data['start_date'],
                    'expected_end_date' => $data['expected_end_date'] ?? null,
                    'ojt_status' => OjtStatus::Ongoing,
                ]);

                $profile->load('office');

                $intern = $user->setRelation('internProfile', $profile);

                // Notify active admin account(s) of the newly submitted registration.
                $this->notificationService->notifyAdminsOfRegistration($intern);

                return $intern;
            });
        } catch (\Throwable $e) {
            if ($photoPath !== null) {
                Storage::disk('local')->delete($photoPath);
            }

            throw $e;
        }
    }

    /**
     * @return array{user: User, token: string}
     *
     * @throws AccountNotApprovedException
     * @throws ValidationException
     */
    public function login(string $email, string $password, ?string $ipAddress = null): array
    {
        $user = User::where('email', $email)->first();

        if (! $user || ! Hash::check($password, $user->password)) {
            // Audit failed login attempts targeting admin accounts for security visibility.
            if ($user?->isAdmin()) {
                $this->auditLogger->log(
                    actor: null,
                    action: 'auth.admin_login_failed',
                    subject: $user,
                    reason: 'Invalid credentials',
                    ipAddress: $ipAddress,
                );
            }

            throw ValidationException::withMessages([
                'email' => ['The provided credentials are incorrect.'],
            ]);
        }

        if (! $user->isActive()) {
            throw new AccountNotApprovedException($user->account_status);
        }

        $abilities = $user->isAdmin() ? ['session:web', 'admin:full'] : ['session:web'];
        $token = $user->createToken('web', $abilities)->plainTextToken;

        if ($user->isAdmin()) {
            $this->auditLogger->log(
                actor: $user,
                action: 'auth.admin_login_succeeded',
                subject: $user,
                ipAddress: $ipAddress,
            );
        }

        return [
            'user' => $user->loadMissing('internProfile.office'),
            'token' => $token,
        ];
    }

    public function logout(User $user): void
    {
        $user->currentAccessToken()?->delete();
    }

    /**
     * Notify active admins if the submitted email belongs to an active intern (anti-enumeration safe).
     */
    public function requestPasswordReset(string $email, ?string $ipAddress = null): void
    {
        $normalizedEmail = Str::lower(trim($email));

        $intern = User::query()
            ->whereRaw('LOWER(email) = ?', [$normalizedEmail])
            ->where('role', UserRole::Intern)
            ->where('account_status', AccountStatus::Active)
            ->with('internProfile.office')
            ->first();

        if (! $intern) {
            return;
        }

        $this->notificationService->notifyAdminsOfPasswordResetRequest($intern);

        $this->auditLogger->log(
            actor: null,
            action: 'auth.password_reset_requested',
            subject: $intern,
            ipAddress: $ipAddress,
        );
    }

    /**
     * Update a user's password: allowed for admins anytime, and for interns strictly when forced after an admin reset.
     *
     * @throws AuthorizationException
     * @throws ValidationException
     */
    public function changePassword(
        User $user,
        string $currentPassword,
        string $newPassword,
        ?string $ipAddress = null,
    ): User {
        if ($user->isIntern() && ! $user->mustChangePassword()) {
            throw new AuthorizationException('Password changes for interns must be initiated by an administrator.');
        }

        if (! Hash::check($currentPassword, $user->password)) {
            throw ValidationException::withMessages([
                'current_password' => ['The current password is incorrect.'],
            ]);
        }

        return DB::transaction(function () use ($user, $newPassword, $ipAddress): User {
            $wasForced = $user->mustChangePassword();

            $user->update([
                'password' => $newPassword,
                'must_change_password' => false,
            ]);

            // Revoke any other active sessions while keeping the current session alive.
            $currentToken = $user->currentAccessToken();
            if ($currentToken instanceof PersonalAccessToken) {
                $user->tokens()->whereKeyNot($currentToken->id)->delete();
            }

            $this->auditLogger->log(
                actor: $user,
                action: 'auth.password_changed',
                subject: $user,
                oldValues: ['must_change_password' => $wasForced],
                newValues: ['must_change_password' => false],
                ipAddress: $ipAddress,
            );

            return $user->fresh('internProfile.office');
        });
    }
}
