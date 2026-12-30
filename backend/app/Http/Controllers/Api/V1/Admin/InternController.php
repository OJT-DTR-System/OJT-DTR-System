<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Enums\AccountStatus;
use App\Enums\OjtStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ListInternsRequest;
use App\Http\Requests\Admin\ResetInternPasswordRequest;
use App\Http\Requests\Admin\UpdateInternOfficeRequest;
use App\Http\Requests\Admin\UpdateInternRequest;
use App\Http\Requests\Admin\UpdateInternStatusRequest;
use App\Http\Requests\UploadInternPhotoRequest;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Services\InternService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\UploadedFile;

class InternController extends Controller
{
    public function __construct(
        private readonly InternService $internService,
    ) {}

    public function index(ListInternsRequest $request): AnonymousResourceCollection
    {
        $accountStatus = $request->validated('account_status');
        $ojtStatus = $request->validated('ojt_status');
        $officeId = $request->validated('office_id');
        $perPage = (int) ($request->validated('per_page') ?? 15);

        $interns = $this->internService->list(
            search: $request->validated('search'),
            accountStatus: $accountStatus !== null ? AccountStatus::from($accountStatus) : null,
            ojtStatus: $ojtStatus !== null ? OjtStatus::from($ojtStatus) : null,
            officeId: $officeId !== null ? (int) $officeId : null,
            perPage: $perPage,
        );

        return UserResource::collection($interns)->additional([
            'summary' => $this->internService->getProgressSummary(),
        ]);
    }

    public function show(User $intern): UserResource
    {
        return new UserResource($this->internService->find($intern));
    }

    public function update(UpdateInternRequest $request, User $intern): UserResource
    {
        /** @var User $admin */
        $admin = $request->user();

        $updated = $this->internService->update(
            intern: $intern,
            data: $request->validated(),
            admin: $admin,
            ipAddress: $request->ip(),
        );

        return new UserResource($updated);
    }

    public function updateStatus(UpdateInternStatusRequest $request, User $intern): UserResource
    {
        /** @var User $admin */
        $admin = $request->user();

        $updated = $this->internService->updateStatus(
            intern: $intern,
            status: AccountStatus::from((string) $request->validated('account_status')),
            admin: $admin,
            reason: $request->validated('reason'),
            ipAddress: $request->ip(),
        );

        return new UserResource($updated);
    }

    public function updateOffice(UpdateInternOfficeRequest $request, User $intern): UserResource
    {
        /** @var User $admin */
        $admin = $request->user();

        $updated = $this->internService->updateOffice(
            intern: $intern,
            officeId: (int) $request->validated('office_id'),
            sectionUnit: $request->validated('section_unit'),
            admin: $admin,
            reason: (string) $request->validated('reason'),
            ipAddress: $request->ip(),
        );

        return new UserResource($updated);
    }

    /* Upload or replace an intern's profile photo as an admin */
    public function updatePhoto(UploadInternPhotoRequest $request, User $intern): UserResource
    {
        /** @var User $admin */
        $admin = $request->user();

        /** @var UploadedFile $photo */
        $photo = $request->file('photo');

        $updated = $this->internService->updatePhoto(
            intern: $intern,
            photo: $photo,
            admin: $admin,
            reason: $request->validated('reason'),
            ipAddress: $request->ip(),
        );

        return new UserResource($updated);
    }

    /* Reset a managed intern's password and return the one-time temporary password */
    public function resetPassword(ResetInternPasswordRequest $request, User $intern): JsonResponse
    {
        /** @var User $admin */
        $admin = $request->user();

        $result = $this->internService->resetPassword(
            intern: $intern,
            admin: $admin,
            reason: $request->string('reason')->toString(),
            customPassword: $request->validated('password'),
            ipAddress: $request->ip(),
        );

        return response()->json([
            'message' => 'Intern password has been reset. Share the temporary password securely with the intern.',
            'temporary_password' => $result['temporary_password'],
            'user' => new UserResource($result['user']),
        ]);
    }
}
