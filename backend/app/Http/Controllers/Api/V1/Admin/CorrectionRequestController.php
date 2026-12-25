<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ApproveCorrectionRequestRequest;
use App\Http\Requests\Admin\BulkApproveCorrectionRequestsRequest;
use App\Http\Requests\Admin\RejectCorrectionRequestRequest;
use App\Http\Resources\AttendanceCorrectionRequestResource;
use App\Models\AttendanceCorrectionRequest;
use App\Services\Attendance\CorrectionRequestService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class CorrectionRequestController extends Controller
{
    public function __construct(
        private readonly CorrectionRequestService $correctionRequestService,
    ) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $requests = $this->correctionRequestService->listForAdmin([
            'status' => $request->query('status'),
            'search' => $request->query('search'),
            'per_page' => $request->query('per_page', 15),
        ]);

        return AttendanceCorrectionRequestResource::collection($requests)
            ->additional([
                'pending_count' => $this->correctionRequestService->pendingCount(),
            ]);
    }

    public function approve(
        ApproveCorrectionRequestRequest $request,
        AttendanceCorrectionRequest $correctionRequest,
    ): AttendanceCorrectionRequestResource {
        $updated = $this->correctionRequestService->approve(
            correctionRequest: $correctionRequest,
            admin: $request->user(),
            data: $request->validated(),
            ipAddress: $request->ip(),
        );

        return new AttendanceCorrectionRequestResource($updated);
    }

    public function reject(
        RejectCorrectionRequestRequest $request,
        AttendanceCorrectionRequest $correctionRequest,
    ): AttendanceCorrectionRequestResource {
        $updated = $this->correctionRequestService->reject(
            correctionRequest: $correctionRequest,
            admin: $request->user(),
            data: $request->validated(),
            ipAddress: $request->ip(),
        );

        return new AttendanceCorrectionRequestResource($updated);
    }

    public function bulkApprove(BulkApproveCorrectionRequestsRequest $request): JsonResponse
    {
        $result = $this->correctionRequestService->bulkApprove(
            ids: $request->validated('ids'),
            admin: $request->user(),
            ipAddress: $request->ip(),
        );

        return response()->json([
            'data' => [
                'approved_count' => $result['approved_count'],
                'skipped_ids' => $result['skipped_ids'],
                'items' => AttendanceCorrectionRequestResource::collection($result['approved'])->resolve($request),
            ],
        ]);
    }
}
