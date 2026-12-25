<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\StoreScheduleRequest;
use App\Http\Requests\Admin\UpdateScheduleRequest;
use App\Http\Resources\WorkScheduleResource;
use App\Models\User;
use App\Models\WorkSchedule;
use App\Services\Schedule\ScheduleService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class ScheduleController extends Controller
{
    public function __construct(
        private readonly ScheduleService $scheduleService,
    ) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $perPage = min(max((int) $request->query('per_page', '15'), 1), 100);
        $schedules = $this->scheduleService->list($perPage);
        $current = $this->scheduleService->resolveCurrent();

        return WorkScheduleResource::collection($schedules)->additional([
            'current_schedule_id' => $current?->id,
        ]);
    }

    public function store(StoreScheduleRequest $request): JsonResponse
    {
        /** @var User $admin */
        $admin = $request->user();

        $schedule = $this->scheduleService->createVersion(
            data: $request->validated(),
            admin: $admin,
            ipAddress: $request->ip(),
        );

        return (new WorkScheduleResource($schedule))
            ->response()
            ->setStatusCode(201);
    }

    public function update(UpdateScheduleRequest $request, WorkSchedule $schedule): WorkScheduleResource
    {
        /** @var User $admin */
        $admin = $request->user();

        $updated = $this->scheduleService->updateCurrent(
            schedule: $schedule,
            data: $request->validated(),
            admin: $admin,
            ipAddress: $request->ip(),
        );

        return new WorkScheduleResource($updated);
    }
}
