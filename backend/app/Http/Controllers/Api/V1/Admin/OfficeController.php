<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\StoreOfficeRequest;
use App\Http\Requests\Admin\UpdateOfficeRequest;
use App\Http\Resources\OfficeResource;
use App\Models\Office;
use App\Models\User;
use App\Services\OfficeService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class OfficeController extends Controller
{
    public function __construct(
        private readonly OfficeService $officeService,
    ) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $search = $request->query('search');
        $isActiveParam = $request->query('is_active');
        $isActive = null;

        if ($isActiveParam !== null && $isActiveParam !== '') {
            $isActive = filter_var($isActiveParam, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
        }

        return OfficeResource::collection(
            $this->officeService->listAll(
                search: is_string($search) ? $search : null,
                isActive: $isActive,
            ),
        );
    }

    public function store(StoreOfficeRequest $request): JsonResponse
    {
        /** @var User $admin */
        $admin = $request->user();

        $office = $this->officeService->create(
            data: $request->validated(),
            admin: $admin,
            ipAddress: $request->ip(),
        );

        return (new OfficeResource($office))
            ->response()
            ->setStatusCode(201);
    }

    public function update(UpdateOfficeRequest $request, Office $office): OfficeResource
    {
        /** @var User $admin */
        $admin = $request->user();

        $updated = $this->officeService->update(
            office: $office,
            data: $request->validated(),
            admin: $admin,
            ipAddress: $request->ip(),
        );

        return new OfficeResource($updated);
    }
}
