<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Enums\AccountStatus;
use App\Enums\UserRole;
use App\Models\User;
use App\Services\Attendance\ScannerKioskService;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpFoundation\Response;

/**
 * Authorize kiosk scanner endpoints via either a valid X-Scanner-Code (for
 * login-free kiosk browsers) or an authenticated active Admin Sanctum token.
 */
class EnsureScannerAccess
{
    public function __construct(
        private readonly ScannerKioskService $kioskService,
    ) {}

    public function handle(Request $request, Closure $next): Response
    {
        // When a kiosk code is provided in the URL/header, validate it strictly (never bypass a tampered code via admin session).
        $providedCode = $request->header('X-Scanner-Code') ?? $request->query('code');
        if (is_string($providedCode) && trim($providedCode) !== '') {
            if ($this->kioskService->isValidKioskCode($providedCode)) {
                return $next($request);
            }

            return response()->json([
                'message' => 'Invalid or modified scanner access code.',
            ], 403);
        }

        // Fall back to authenticated active admin with full admin token ability.
        $user = Auth::guard('sanctum')->user();
        if (
            $user instanceof User
            && $user->account_status === AccountStatus::Active
            && $user->role === UserRole::Admin
            && ! $user->mustChangePassword()
        ) {
            $accessToken = $user->currentAccessToken();
            $hasAdminAbility = ! ($accessToken instanceof PersonalAccessToken)
                || ! $accessToken->exists
                || $user->tokenCan('admin:full');

            if ($hasAdminAbility) {
                $request->setUserResolver(static fn (): User => $user);

                return $next($request);
            }
        }

        return response()->json([
            'message' => 'Invalid or missing scanner access code.',
        ], 403);
    }
}
