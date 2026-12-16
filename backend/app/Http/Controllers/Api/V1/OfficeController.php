<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\OfficeResource;
use App\Services\OfficeService;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class OfficeController extends Controller
{
    public function __construct(
        private readonly OfficeService $officeService,
    ) {}

    public function index(): AnonymousResourceCollection
    {
        return OfficeResource::collection($this->officeService->listActive());
    }
}
