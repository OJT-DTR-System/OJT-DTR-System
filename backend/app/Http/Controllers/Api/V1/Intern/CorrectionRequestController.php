<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Intern;

use App\Http\Controllers\Controller;
use App\Http\Requests\Intern\StoreCorrectionRequestRequest;
use App\Http\Resources\AttendanceCorrectionRequestResource;
use App\Models\AttendanceCorrectionRequest;
use App\Services\Attendance\CorrectionRequestService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class CorrectionRequestController extends Controller
{
    public function __construct(
        private readonly CorrectionRequestService $correctionRequestService,
    ) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $requests = $this->correctionRequestService->listForIntern(
            user: $request->user(),
            perPage: (int) $request->query('per_page', 15),
        );

        return AttendanceCorrectionRequestResource::collection($requests);
    }

    public function store(StoreCorrectionRequestRequest $request): JsonResponse
    {
        $created = $this->correctionRequestService->submit(
            user: $request->user(),
            data: $request->validated(),
        );

        return (new AttendanceCorrectionRequestResource($created))
            ->response()
            ->setStatusCode(201);
    }

    public function destroy(
        Request $request,
        AttendanceCorrectionRequest $correctionRequest,
    ): Response {
        $this->correctionRequestService->cancel(
            correctionRequest: $correctionRequest,
            user: $request->user(),
        );

        return response()->noContent();
    }
}
