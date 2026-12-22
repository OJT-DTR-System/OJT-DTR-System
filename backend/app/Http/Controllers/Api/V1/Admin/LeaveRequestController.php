<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ReviewLeaveRequestRequest;
use App\Http\Resources\LeaveRequestResource;
use App\Models\LeaveRequest;
use App\Models\User;
use App\Services\Attendance\LeaveRequestService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class LeaveRequestController extends Controller
{
    public function __construct(
        private readonly LeaveRequestService $leaveRequestService,
    ) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $requests = $this->leaveRequestService->listForAdmin($request->only(['status', 'intern_id', 'per_page']));

        return LeaveRequestResource::collection($requests);
    }

    public function approve(ReviewLeaveRequestRequest $request, LeaveRequest $leaveRequest): LeaveRequestResource
    {
        /** @var User $admin */
        $admin = $request->user();

        $updated = $this->leaveRequestService->approve(
            leaveRequest: $leaveRequest,
            admin: $admin,
            reviewNotes: $request->validated('review_notes'),
            ipAddress: $request->ip(),
        );

        return new LeaveRequestResource($updated);
    }

    public function reject(ReviewLeaveRequestRequest $request, LeaveRequest $leaveRequest): LeaveRequestResource
    {
        /** @var User $admin */
        $admin = $request->user();

        $updated = $this->leaveRequestService->reject(
            leaveRequest: $leaveRequest,
            admin: $admin,
            reviewNotes: $request->validated('review_notes'),
            ipAddress: $request->ip(),
        );

        return new LeaveRequestResource($updated);
    }

    public function document(LeaveRequest $leaveRequest): BinaryFileResponse|JsonResponse
    {
        $path = $this->leaveRequestService->getDocumentPath($leaveRequest);

        if ($path === null) {
            return response()->json(['message' => 'Supporting document not found.'], 404);
        }

        return response()->file($path);
    }
}
