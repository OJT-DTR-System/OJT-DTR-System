<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\AdminDashboardRequest;
use App\Http\Resources\AdminDashboardResource;
use App\Services\Dashboard\AdminDashboardService;

class DashboardController extends Controller
{
    public function __construct(
        private readonly AdminDashboardService $dashboardService,
    ) {}

    /**
     * Return the administrator dashboard summary, attendance overview, calendar, and activity feeds.
     */
    public function show(AdminDashboardRequest $request): AdminDashboardResource
    {
        $month = $request->validated('month');

        return new AdminDashboardResource(
            $this->dashboardService->getDashboard(is_string($month) ? $month : null),
        );
    }
}
