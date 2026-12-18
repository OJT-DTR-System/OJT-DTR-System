<?php

declare(strict_types=1);

namespace App\Providers;

use App\Models\User;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;
use Laravel\Sanctum\PersonalAccessToken;
use Laravel\Sanctum\Sanctum;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // Fail loudly on accidental N+1 lazy loading in local/testing environments.
        Model::preventLazyLoading(! $this->app->isProduction());

        // Tokens with an explicit per-token expires_at (e.g. multi-day scanner kiosk links) honor
        // that timestamp directly instead of the 480-minute global web session timeout.
        Sanctum::authenticateAccessTokensUsing(
            static function (PersonalAccessToken $accessToken, bool $isValid): bool {
                if ($accessToken->expires_at !== null) {
                    return $accessToken->tokenable instanceof User
                        && ! $accessToken->expires_at->isPast();
                }

                return $isValid;
            },
        );

        // Rate limit login per email+IP (brute-force protection) and per IP (credential-stuffing protection).
        RateLimiter::for('auth-login', function (Request $request): array {
            $email = Str::lower(trim((string) $request->input('email', '')));
            $ip = (string) $request->ip();

            $tooManyResponse = static fn (Request $req, array $headers) => response()->json([
                'message' => 'Too many login attempts. Please try again in '.($headers['Retry-After'] ?? 60).' seconds.',
                'retry_after' => (int) ($headers['Retry-After'] ?? 60),
            ], 429, $headers);

            return [
                Limit::perMinute(5)->by($email.'|'.$ip)->response($tooManyResponse),
                Limit::perMinute(20)->by('login-ip:'.$ip)->response($tooManyResponse),
            ];
        });

        // Rate limit registration per email+IP and per IP to prevent automated spam signups.
        RateLimiter::for('auth-register', function (Request $request): array {
            $email = Str::lower(trim((string) $request->input('email', '')));
            $ip = (string) $request->ip();

            $tooManyResponse = static fn (Request $req, array $headers) => response()->json([
                'message' => 'Too many registration attempts. Please try again in '.($headers['Retry-After'] ?? 60).' seconds.',
                'retry_after' => (int) ($headers['Retry-After'] ?? 60),
            ], 429, $headers);

            return [
                Limit::perMinutes(15, 5)->by($email.'|'.$ip)->response($tooManyResponse),
                Limit::perHour(10)->by('register-ip:'.$ip)->response($tooManyResponse),
            ];
        });

        // Rate limit scanner kiosk link claiming per IP to prevent token guessing.
        RateLimiter::for('scanner-claim', static function (Request $request): Limit {
            return Limit::perMinute(10)->by('scanner-claim:'.(string) $request->ip());
        });

        // Rate limit QR scan submissions per authenticated user/IP to prevent automated flood requests.
        RateLimiter::for('scanner-scan', static function (Request $request): Limit {
            $key = 'scanner-scan:'.($request->user()?->id ?? (string) $request->ip());

            return Limit::perMinute(60)->by($key)->response(
                static fn (Request $req, array $headers) => response()->json([
                    'message' => 'Too many scan requests. Please wait '.($headers['Retry-After'] ?? 60).' seconds.',
                    'retry_after' => (int) ($headers['Retry-After'] ?? 60),
                ], 429, $headers)
            );
        });
    }
}
