<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpFoundation\Response;

class EnsureTokenAbility
{
    /**
     * Enforce Sanctum PersonalAccessToken ability boundaries while preserving TransientToken test helpers.
     *
     * @param  Closure(Request): Response  $next
     */
    public function handle(Request $request, Closure $next, string ...$abilities): Response
    {
        $user = $request->user();

        if (! $user) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        $accessToken = $user->currentAccessToken();

        // Claim and kiosk endpoints strictly require their dedicated persisted token (never a wildcard web login token).
        if ($abilities === ['scanner:claim'] || $abilities === ['scanner:kiosk']) {
            $requiredAbility = $abilities[0];
            $isDedicatedScannerToken = $accessToken instanceof PersonalAccessToken
                && $accessToken->exists
                && in_array($requiredAbility, $accessToken->abilities ?? [], true)
                && ! in_array('*', $accessToken->abilities ?? [], true);

            if (! $isDedicatedScannerToken) {
                return response()->json([
                    'message' => 'Forbidden. An active scanner kiosk session token is required.',
                ], 403);
            }

            return $next($request);
        }

        // Non-persisted test/session tokens (e.g. Sanctum::actingAs mock without DB row) pass standard routes.
        if (! ($accessToken instanceof PersonalAccessToken) || ! $accessToken->exists) {
            return $next($request);
        }

        foreach ($abilities as $ability) {
            if ($user->tokenCan($ability)) {
                return $next($request);
            }
        }

        return response()->json([
            'message' => 'Forbidden. This token does not have permission to access this resource.',
        ], 403);
    }
}
