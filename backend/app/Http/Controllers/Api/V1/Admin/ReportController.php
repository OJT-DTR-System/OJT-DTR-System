<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ExportDtrReportRequest;
use App\Models\User;
use App\Services\Reports\DtrReportService;
use Symfony\Component\HttpFoundation\Response;

class ReportController extends Controller
{
    public function __construct(
        private readonly DtrReportService $dtrReportService,
    ) {}

    public function dtr(ExportDtrReportRequest $request): Response
    {
        /** @var User $admin */
        $admin = $request->user();
        $validated = $request->validated();

        return $this->dtrReportService->export(
            admin: $admin,
            internIds: array_map('intval', $validated['intern_ids']),
            from: (string) $validated['from'],
            to: (string) $validated['to'],
            format: (string) $validated['format'],
            ipAddress: $request->ip(),
        );
    }
}
