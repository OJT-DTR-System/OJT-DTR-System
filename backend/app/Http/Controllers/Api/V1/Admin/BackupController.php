<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Enums\BackupTrigger;
use App\Http\Controllers\Controller;
use App\Http\Resources\BackupResource;
use App\Models\User;
use App\Services\Backup\BackupService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class BackupController extends Controller
{
    public function __construct(
        private readonly BackupService $backupService,
    ) {}

    /**
     * List all stored local database backup archives along with schedule and retention metadata.
     */
    public function index(): AnonymousResourceCollection
    {
        $result = $this->backupService->listBackups();

        return BackupResource::collection($result['backups'])
            ->additional(['meta' => $result['meta']]);
    }

    /**
     * Trigger an immediate manual database backup and enforce the max-5 retention cap.
     */
    public function store(Request $request): JsonResponse
    {
        /** @var User $admin */
        $admin = $request->user();

        $backup = $this->backupService->createBackup(
            trigger: BackupTrigger::Manual,
            admin: $admin,
            ipAddress: $request->ip(),
        );

        return (new BackupResource($backup))
            ->response()
            ->setStatusCode(201);
    }

    /**
     * Stream a stored backup ZIP archive to an authenticated admin.
     */
    public function download(Request $request, string $filename): BinaryFileResponse
    {
        /** @var User $admin */
        $admin = $request->user();

        return $this->backupService->resolveDownload(
            filename: $filename,
            admin: $admin,
            ipAddress: $request->ip(),
        );
    }
}
