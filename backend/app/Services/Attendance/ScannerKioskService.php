<?php

declare(strict_types=1);

namespace App\Services\Attendance;

use App\Models\User;
use App\Services\AuditLogger;
use Carbon\CarbonImmutable;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\PersonalAccessToken;

class ScannerKioskService
{
    public const CLAIM_TOKEN_NAME = 'scanner-kiosk-claim';

    public const DEVICE_TOKEN_NAME = 'scanner-kiosk';

    public const ABILITY_CLAIM = 'scanner:claim';

    public const ABILITY_KIOSK = 'scanner:kiosk';

    private const MANILA_TZ = 'Asia/Manila';

    public function __construct(
        private readonly AuditLogger $auditLogger,
    ) {}

    /**
     * Return the current pending or claimed kiosk session status for the admin panel.
     *
     * @return array{
     *     status: 'inactive'|'pending'|'active',
     *     created_at: ?CarbonImmutable,
     *     expires_at: ?CarbonImmutable,
     *     last_used_at: ?CarbonImmutable,
     *     created_by_name: ?string,
     *     claim_token?: string
     * }
     */
    public function getSessionStatus(): array
    {
        $nowUtc = CarbonImmutable::now('UTC');

        // Clean up stale kiosk tokens whose explicit expiration timestamp has already passed.
        PersonalAccessToken::query()
            ->whereIn('name', [self::CLAIM_TOKEN_NAME, self::DEVICE_TOKEN_NAME])
            ->whereNotNull('expires_at')
            ->where('expires_at', '<=', $nowUtc)
            ->delete();

        // Eager-load issuing administrator with narrow columns to avoid N+1 lazy loading.
        $token = PersonalAccessToken::query()
            ->with('tokenable:id,name')
            ->whereIn('name', [self::CLAIM_TOKEN_NAME, self::DEVICE_TOKEN_NAME])
            ->where(static function ($query) use ($nowUtc): void {
                $query->whereNull('expires_at')
                    ->orWhere('expires_at', '>', $nowUtc);
            })
            ->latest('id')
            ->first();

        if (! $token) {
            return $this->inactivePayload();
        }

        $createdBy = $token->tokenable instanceof User ? $token->tokenable->name : null;

        return [
            'status' => $token->name === self::DEVICE_TOKEN_NAME ? 'active' : 'pending',
            'created_at' => $token->created_at ? CarbonImmutable::instance($token->created_at) : null,
            'expires_at' => $token->expires_at ? CarbonImmutable::instance($token->expires_at) : null,
            'last_used_at' => $token->last_used_at ? CarbonImmutable::instance($token->last_used_at) : null,
            'created_by_name' => $createdBy,
        ];
    }

    /**
     * Mint a single-use claim token expiring at 11:59:59 PM Asia/Manila on the Nth day (or no expiry when null), replacing any prior kiosk link.
     *
     * @return array{
     *     status: 'pending',
     *     created_at: CarbonImmutable,
     *     expires_at: ?CarbonImmutable,
     *     last_used_at: null,
     *     created_by_name: string,
     *     claim_token: string
     * }
     */
    public function generateLink(User $admin, ?int $durationDays, ?string $ipAddress = null): array
    {
        $days = $durationDays !== null ? max(1, $durationDays) : null;
        $nowManila = CarbonImmutable::now(self::MANILA_TZ);
        $expiresAtManila = $days !== null ? $nowManila->addDays($days - 1)->endOfDay() : null;
        $expiresAtUtc = $expiresAtManila?->utc();

        return DB::transaction(function () use ($admin, $days, $expiresAtManila, $expiresAtUtc, $ipAddress): array {
            $replacedCount = PersonalAccessToken::query()
                ->whereIn('name', [self::CLAIM_TOKEN_NAME, self::DEVICE_TOKEN_NAME])
                ->delete();

            $newToken = $admin->createToken(
                self::CLAIM_TOKEN_NAME,
                [self::ABILITY_CLAIM],
                $expiresAtUtc,
            );

            $this->auditLogger->log(
                actor: $admin,
                action: 'scanner.kiosk_link_generated',
                subject: $admin,
                oldValues: $replacedCount > 0 ? ['replaced_tokens' => $replacedCount] : null,
                newValues: [
                    'duration_days' => $days,
                    'expires_at' => $expiresAtManila?->toIso8601String(),
                ],
                ipAddress: $ipAddress,
            );

            $createdAt = $newToken->accessToken->created_at
                ? CarbonImmutable::instance($newToken->accessToken->created_at)
                : CarbonImmutable::now('UTC');

            return [
                'status' => 'pending',
                'created_at' => $createdAt,
                'expires_at' => $expiresAtUtc,
                'last_used_at' => null,
                'created_by_name' => $admin->name,
                'claim_token' => $newToken->plainTextToken,
            ];
        });
    }

    /**
     * Atomically exchange a one-time claim token for a device-bound scanner:kiosk token.
     *
     * @return array{token: string, expires_at: string}
     *
     * @throws AuthenticationException
     */
    public function claimLink(User $admin, ?PersonalAccessToken $claimToken, ?string $ipAddress = null): array
    {
        if (! $claimToken) {
            throw new AuthenticationException('Scanner activation link is invalid or already claimed.');
        }

        return DB::transaction(function () use ($admin, $claimToken, $ipAddress): array {
            $locked = PersonalAccessToken::query()
                ->whereKey($claimToken->getKey())
                ->lockForUpdate()
                ->first();

            if (
                ! $locked
                || $locked->name !== self::CLAIM_TOKEN_NAME
                || ($locked->expires_at !== null && $locked->expires_at->isPast())
            ) {
                throw new AuthenticationException('Scanner activation link is invalid or already claimed.');
            }

            $expiresAtUtc = $locked->expires_at
                ? CarbonImmutable::instance($locked->expires_at)->utc()
                : null;

            PersonalAccessToken::query()
                ->whereIn('name', [self::CLAIM_TOKEN_NAME, self::DEVICE_TOKEN_NAME])
                ->delete();

            $deviceToken = $admin->createToken(
                self::DEVICE_TOKEN_NAME,
                [self::ABILITY_KIOSK],
                $expiresAtUtc,
            );

            $expiresAtManilaIso = $expiresAtUtc?->setTimezone(self::MANILA_TZ)->toIso8601String();

            $this->auditLogger->log(
                actor: $admin,
                action: 'scanner.kiosk_claimed',
                subject: $admin,
                newValues: [
                    'expires_at' => $expiresAtManilaIso,
                ],
                ipAddress: $ipAddress,
            );

            return [
                'token' => $deviceToken->plainTextToken,
                'expires_at' => $expiresAtManilaIso,
            ];
        });
    }

    /**
     * Immediately revoke any pending or active scanner kiosk tokens.
     *
     * @return array{
     *     status: 'inactive',
     *     created_at: null,
     *     expires_at: null,
     *     last_used_at: null,
     *     created_by_name: null
     * }
     */
    public function revokeSession(User $admin, ?string $reason = null, ?string $ipAddress = null): array
    {
        return DB::transaction(function () use ($admin, $reason, $ipAddress): array {
            $existingTokens = PersonalAccessToken::query()
                ->whereIn('name', [self::CLAIM_TOKEN_NAME, self::DEVICE_TOKEN_NAME])
                ->lockForUpdate()
                ->get(['id', 'name', 'expires_at']);

            $revokedCount = $existingTokens->count();

            if ($revokedCount > 0) {
                PersonalAccessToken::query()
                    ->whereIn('id', $existingTokens->pluck('id'))
                    ->delete();

                $this->auditLogger->log(
                    actor: $admin,
                    action: 'scanner.kiosk_revoked',
                    subject: $admin,
                    oldValues: [
                        'revoked_tokens' => $revokedCount,
                        'previous_states' => $existingTokens->pluck('name')->values()->all(),
                    ],
                    reason: $reason ?: 'Scanner session ended by administrator',
                    ipAddress: $ipAddress,
                );
            }

            return $this->inactivePayload();
        });
    }

    /**
     * Return active status and Manila expiry timestamp for the currently authenticated kiosk token.
     *
     * @return array{active: true, expires_at: ?string}
     */
    public function getActiveTokenStatus(User $user): array
    {
        $token = $user->currentAccessToken();
        $expiresAt = $token instanceof PersonalAccessToken
            && $token->exists
            && $token->expires_at instanceof \DateTimeInterface
            ? CarbonImmutable::instance($token->expires_at)->setTimezone(self::MANILA_TZ)->toIso8601String()
            : null;

        return [
            'active' => true,
            'expires_at' => $expiresAt,
        ];
    }

    /**
     * @return array{
     *     status: 'inactive',
     *     created_at: null,
     *     expires_at: null,
     *     last_used_at: null,
     *     created_by_name: null
     * }
     */
    private function inactivePayload(): array
    {
        return [
            'status' => 'inactive',
            'created_at' => null,
            'expires_at' => null,
            'last_used_at' => null,
            'created_by_name' => null,
        ];
    }
}
