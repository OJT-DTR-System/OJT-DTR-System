<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Intern;

use App\Http\Controllers\Controller;
use App\Http\Requests\Intern\StoreLeaveRequestRequest;
use App\Http\Resources\LeaveRequestResource;
use App\Models\User;
use App\Services\Attendance\LeaveRequestService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class LeaveRequestController extends Controller
{
    public function __construct(
        private readonly LeaveRequestService $leaveRequestService,
    ) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        /** @var User $user */
        $user = $request->user();
        $intern = $user->internProfile;

        $requests = $this->leaveRequestService->listForIntern(
            $intern,
            (int) $request->integer('per_page', 15),
        );

        return LeaveRequestResource::collection($requests);
    }

    public function store(StoreLeaveRequestRequest $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $intern = $user->internProfile;

        $leaveRequest = $this->leaveRequestService->submit(
            intern: $intern,
            data: $request->validated(),
            document: $request->file('document'),
            ipAddress: $request->ip(),
        );

        return (new LeaveRequestResource($leaveRequest))
            ->response()
            ->setStatusCode(201);
    }
}
