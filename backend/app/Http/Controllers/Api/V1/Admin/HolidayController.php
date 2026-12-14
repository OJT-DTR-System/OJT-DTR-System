<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ConfirmHolidayCandidateRequest;
use App\Http\Requests\Admin\DeleteHolidayRequest;
use App\Http\Requests\Admin\DismissHolidayCandidateRequest;
use App\Http\Requests\Admin\ListHolidayCandidatesRequest;
use App\Http\Requests\Admin\ListHolidaysRequest;
use App\Http\Requests\Admin\StoreHolidayRequest;
use App\Http\Requests\Admin\UpdateHolidayRequest;
use App\Http\Resources\HolidayCandidateResource;
use App\Http\Resources\HolidayResource;
use App\Models\Holiday;
use App\Models\HolidayCandidate;
use App\Models\User;
use App\Services\Holiday\HolidayDetectionService;
use App\Services\Holiday\HolidayService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class HolidayController extends Controller
{
    public function __construct(
        private readonly HolidayService $holidayService,
        private readonly HolidayDetectionService $holidayDetectionService,
    ) {}

    /**
     * List confirmed holidays filtered by year, date range, or type.
     */
    public function index(ListHolidaysRequest $request): AnonymousResourceCollection
    {
        $holidays = $this->holidayService->listHolidays($request->validated());

        return HolidayResource::collection($holidays);
    }

    /**
     * Create a confirmed holiday manually.
     */
    public function store(StoreHolidayRequest $request): JsonResponse
    {
        /** @var User $admin */
        $admin = $request->user();

        $holiday = $this->holidayService->create(
            admin: $admin,
            data: $request->validated(),
            ipAddress: $request->ip(),
        );

        return (new HolidayResource($holiday))
            ->response()
            ->setStatusCode(201);
    }

    /**
     * Update an existing confirmed holiday.
     */
    public function update(UpdateHolidayRequest $request, Holiday $holiday): HolidayResource
    {
        /** @var User $admin */
        $admin = $request->user();

        $updated = $this->holidayService->update(
            holiday: $holiday,
            admin: $admin,
            data: $request->validated(),
            ipAddress: $request->ip(),
        );

        return new HolidayResource($updated);
    }

    /**
     * Remove a confirmed holiday with a required audit reason.
     */
    public function destroy(DeleteHolidayRequest $request, Holiday $holiday): JsonResponse
    {
        /** @var User $admin */
        $admin = $request->user();

        $this->holidayService->delete(
            holiday: $holiday,
            admin: $admin,
            reason: (string) $request->validated('reason'),
            ipAddress: $request->ip(),
        );

        return response()->json(['message' => 'Holiday removed.']);
    }

    /**
     * List detected holiday candidates filtered by review status and optional year.
     */
    public function candidates(ListHolidayCandidatesRequest $request): AnonymousResourceCollection
    {
        $candidates = $this->holidayService->listCandidates($request->validated());

        return HolidayCandidateResource::collection($candidates);
    }

    /**
     * Manually trigger Nager.Date holiday detection for current and next year.
     */
    public function detect(): JsonResponse
    {
        $result = $this->holidayDetectionService->detect();

        return response()->json(['data' => $result]);
    }

    /**
     * Confirm a pending holiday candidate (with optional admin edits) into a confirmed holiday.
     */
    public function confirmCandidate(
        ConfirmHolidayCandidateRequest $request,
        HolidayCandidate $candidate,
    ): JsonResponse {
        /** @var User $admin */
        $admin = $request->user();

        $holiday = $this->holidayService->confirmCandidate(
            candidate: $candidate,
            admin: $admin,
            overrides: $request->validated(),
            ipAddress: $request->ip(),
        );

        return (new HolidayResource($holiday))
            ->response()
            ->setStatusCode(201);
    }

    /**
     * Dismiss a pending holiday candidate.
     */
    public function dismissCandidate(
        DismissHolidayCandidateRequest $request,
        HolidayCandidate $candidate,
    ): HolidayCandidateResource {
        /** @var User $admin */
        $admin = $request->user();

        $dismissed = $this->holidayService->dismissCandidate(
            candidate: $candidate,
            admin: $admin,
            reason: $request->validated('reason'),
            ipAddress: $request->ip(),
        );

        return new HolidayCandidateResource($dismissed);
    }
}
