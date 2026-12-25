<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Intern;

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
     * Return the authenticated intern's unread count and latest notifications.
     */
    public function index(Request $request): JsonResponse
    {
        /** @var User $intern */
        $intern = $request->user();
        $limit = $request->integer('limit', 10);

        $result = $this->notificationService->listForUser($intern, $limit);

        return response()->json([
            'unread_count' => $result['unread_count'],
            'data' => NotificationResource::collection($result['items']),
        ]);
    }

    /**
     * Mark a single notification owned by the authenticated intern as read.
     */
    public function markAsRead(Request $request, string $notification): JsonResponse
    {
        /** @var User $intern */
        $intern = $request->user();

        $updated = $this->notificationService->markAsRead($intern, $notification);

        return response()->json([
            'data' => new NotificationResource($updated),
        ]);
    }

    /**
     * Mark all unread notifications for the authenticated intern as read.
     */
    public function markAllAsRead(Request $request): JsonResponse
    {
        /** @var User $intern */
        $intern = $request->user();

        $markedCount = $this->notificationService->markAllAsRead($intern);

        return response()->json([
            'marked_count' => $markedCount,
            'unread_count' => 0,
        ]);
    }
}
