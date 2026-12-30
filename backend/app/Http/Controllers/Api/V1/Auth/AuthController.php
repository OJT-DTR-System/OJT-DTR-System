<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\ChangePasswordRequest;
use App\Http\Requests\Auth\ForgotPasswordRequest;
use App\Http\Requests\Auth\LoginRequest;
use App\Http\Requests\Auth\RegisterRequest;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Services\Auth\AuthService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AuthController extends Controller
{
    public function __construct(private readonly AuthService $authService) {}

    public function register(RegisterRequest $request): JsonResponse
    {
        $user = $this->authService->registerIntern($request->validated());

        return response()->json([
            'message' => 'Registration submitted. Your account is pending administrator approval.',
            'user' => new UserResource($user),
        ], 201);
    }

    public function login(LoginRequest $request): JsonResponse
    {
        $result = $this->authService->login(
            email: $request->string('email')->toString(),
            password: $request->string('password')->toString(),
            ipAddress: $request->ip(),
        );

        return response()->json([
            'token' => $result['token'],
            'user' => new UserResource($result['user']),
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        $this->authService->logout($request->user());

        return response()->json([
            'message' => 'Logged out successfully.',
        ]);
    }

    public function me(Request $request): UserResource
    {
        return new UserResource($request->user()->loadMissing('internProfile.office'));
    }

    /* Notify admin of a password reset request with a uniform anti-enumeration response */
    public function forgotPassword(ForgotPasswordRequest $request): JsonResponse
    {
        $this->authService->requestPasswordReset(
            email: $request->string('email')->toString(),
            ipAddress: $request->ip(),
        );

        return response()->json([
            'message' => 'If an active intern account matches that email, the administrator has been notified. Please coordinate with the admin to receive your temporary password.',
        ]);
    }

    /* Change password (forced on first login after admin reset for interns, or anytime for admins) */
    public function changePassword(ChangePasswordRequest $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $updated = $this->authService->changePassword(
            user: $user,
            currentPassword: $request->string('current_password')->toString(),
            newPassword: $request->string('password')->toString(),
            ipAddress: $request->ip(),
        );

        return response()->json([
            'message' => 'Password updated successfully.',
            'user' => new UserResource($updated),
        ]);
    }
}
