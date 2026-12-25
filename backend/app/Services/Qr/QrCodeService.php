<?php

declare(strict_types=1);

namespace App\Services\Qr;

use App\Enums\AccountStatus;
use App\Models\InternProfile;
use App\Models\QrCode;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\NotificationService;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class QrCodeService
{
    public function __construct(
        private readonly AuditLogger $auditLogger,
        private readonly NotificationService $notificationService,
    ) {}

    /**
     * Issue a new active QR code for an approved intern profile (revoking any prior active QR).
     */
    public function generateForProfile(
        InternProfile $profile,
        User $admin,
        ?string $reason = null,
        ?string $ipAddress = null,
    ): QrCode {
        return DB::transaction(function () use ($profile, $admin, $reason, $ipAddress): QrCode {
            /** @var InternProfile $lockedProfile */
            $lockedProfile = InternProfile::query()
                ->whereKey($profile->id)
                ->lockForUpdate()
                ->firstOrFail();

            $now = CarbonImmutable::now('UTC');
            $previousActive = QrCode::query()
                ->where('intern_profile_id', $lockedProfile->id)
                ->active()
                ->get();

            // Revoke all currently active QR rows so strictly one active QR exists at a time.
            foreach ($previousActive as $oldQr) {
                $oldQr->update([
                    'revoked_at' => $now,
                    'revoked_by' => $admin->id,
                    'revoke_reason' => $reason ?? 'Replaced by new QR code',
                ]);
            }

            $qrCode = QrCode::create([
                'intern_profile_id' => $lockedProfile->id,
                'token' => $this->generateUniqueToken(),
                'issued_by' => $admin->id,
                'issued_at' => $now,
            ]);

            $isReplacement = $previousActive->isNotEmpty();

            $this->auditLogger->log(
                actor: $admin,
                action: $isReplacement ? 'qr.replaced' : 'qr.issued',
                subject: $qrCode,
                oldValues: $isReplacement
                    ? ['revoked_qr_ids' => $previousActive->pluck('id')->all()]
                    : null,
                newValues: [
                    'intern_profile_id' => $lockedProfile->id,
                    'qr_code_id' => $qrCode->id,
                    'issued_at' => $now->toIso8601String(),
                ],
                reason: $reason,
                ipAddress: $ipAddress,
            );

            return $qrCode->load(['issuer', 'revoker']);
        });
    }

    /**
     * Replace (or issue) an active QR code for an approved intern.
     *
     * @throws ValidationException
     */
    public function replace(
        User $intern,
        User $admin,
        string $reason,
        ?string $ipAddress = null,
    ): QrCode {
        $profile = $this->resolveInternProfile($intern, requireActiveAccount: true);

        $qrCode = $this->generateForProfile(
            profile: $profile,
            admin: $admin,
            reason: $reason,
            ipAddress: $ipAddress,
        );

        // Notify the intern so they know to re-download or reprint their updated ID card.
        $this->notificationService->notifyInternOfQrChange($intern, $qrCode->id, 'replaced', $reason);

        return $qrCode;
    }

    /**
     * Revoke the intern's active QR code without issuing a replacement.
     *
     * @throws ValidationException
     */
    public function revoke(
        User $intern,
        User $admin,
        string $reason,
        ?string $ipAddress = null,
    ): QrCode {
        $profile = $this->resolveInternProfile($intern, requireActiveAccount: false);

        return DB::transaction(function () use ($intern, $profile, $admin, $reason, $ipAddress): QrCode {
            InternProfile::query()
                ->whereKey($profile->id)
                ->lockForUpdate()
                ->firstOrFail();

            /** @var QrCode|null $activeQr */
            $activeQr = QrCode::query()
                ->where('intern_profile_id', $profile->id)
                ->active()
                ->latest('issued_at')
                ->first();

            if ($activeQr === null) {
                throw ValidationException::withMessages([
                    'qr' => ['This intern does not have an active QR code to revoke.'],
                ]);
            }

            $now = CarbonImmutable::now('UTC');

            $activeQr->update([
                'revoked_at' => $now,
                'revoked_by' => $admin->id,
                'revoke_reason' => $reason,
            ]);

            $this->auditLogger->log(
                actor: $admin,
                action: 'qr.revoked',
                subject: $activeQr,
                oldValues: ['revoked_at' => null],
                newValues: [
                    'intern_profile_id' => $profile->id,
                    'qr_code_id' => $activeQr->id,
                    'revoked_at' => $now->toIso8601String(),
                ],
                reason: $reason,
                ipAddress: $ipAddress,
            );

            // Notify the intern that their QR code was revoked.
            $this->notificationService->notifyInternOfQrChange($intern, $activeQr->id, 'revoked', $reason);

            return $activeQr->fresh(['issuer', 'revoker']);
        });
    }

    /**
     * Load printable ID card data for an intern (non-sensitive fields only).
     *
     * @throws ValidationException
     */
    public function getIdCard(User $intern): InternProfile
    {
        $profile = $this->resolveInternProfile($intern, requireActiveAccount: false);

        return $profile->load([
            'user:id,account_status',
            'activeQrCode.issuer:id,name',
        ]);
    }

    /**
     * Load the authenticated intern's own profile and active QR code.
     *
     * @throws ValidationException
     */
    public function getOwnQr(User $intern): InternProfile
    {
        $profile = $this->resolveInternProfile($intern, requireActiveAccount: true);

        return $profile->load([
            'user:id,account_status',
            'activeQrCode',
        ]);
    }

    /**
     * Generate a cryptographically random 64-character opaque hex token (D6).
     */
    private function generateUniqueToken(): string
    {
        do {
            $token = bin2hex(random_bytes(32));
        } while (QrCode::query()->where('token', $token)->exists());

        return $token;
    }

    /**
     * Ensure target user is an intern with a profile (and active when required).
     *
     * @throws ValidationException
     */
    private function resolveInternProfile(User $intern, bool $requireActiveAccount): InternProfile
    {
        if (! $intern->isIntern()) {
            throw ValidationException::withMessages([
                'intern' => ['The selected user is not an intern.'],
            ]);
        }

        if ($requireActiveAccount && $intern->account_status !== AccountStatus::Active) {
            throw ValidationException::withMessages([
                'intern' => ['QR codes can only be issued for approved, active interns.'],
            ]);
        }

        // Query relation explicitly when not eager-loaded so Model::preventLazyLoading never trips.
        $profile = $intern->relationLoaded('internProfile')
            ? $intern->internProfile
            : $intern->internProfile()->first();

        if ($profile === null) {
            throw ValidationException::withMessages([
                'intern' => ['Intern profile was not found.'],
            ]);
        }

        return $profile;
    }
}
