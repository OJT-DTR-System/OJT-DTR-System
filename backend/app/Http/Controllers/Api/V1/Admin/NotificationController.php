<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Resources\NotificationResource;
use App\Models\User;
use App\Services\NotificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class NotificationController extends Controller
{
    public function __construct(
        private readonly NotificationService $notificationService,
    ) {}

    /**
     * Return the admin's unread count and latest notifications.
     */
    public function index(Request $request): JsonResponse
    {
        /** @var User $admin */
        $admin = $request->user();
        $limit = $request->integer('limit', 10);

        $result = $this->notificationService->listForAdmin($admin, $limit);

        return response()->json([
            'unread_count' => $result['unread_count'],
            'data' => NotificationResource::collection($result['items']),
        ]);
    }

    /**
     * Mark a single notification as read.
     */
    public function markAsRead(Request $request, string $notification): JsonResponse
    {
        /** @var User $admin */
        $admin = $request->user();

        $updated = $this->notificationService->markAsRead($admin, $notification);

        return response()->json([
            'data' => new NotificationResource($updated),
        ]);
    }

    /**
     * Mark all unread notifications for the authenticated admin as read.
     */
    public function markAllAsRead(Request $request): JsonResponse
    {
        /** @var User $admin */
        $admin = $request->user();

        $markedCount = $this->notificationService->markAllAsRead($admin);

        return response()->json([
            'marked_count' => $markedCount,
            'unread_count' => 0,
        ]);
    }
}
