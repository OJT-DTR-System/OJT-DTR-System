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
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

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

        $token = $user->createToken('web')->plainTextToken;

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
}
