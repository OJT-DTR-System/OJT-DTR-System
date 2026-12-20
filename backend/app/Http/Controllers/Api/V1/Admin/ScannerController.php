<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Enums\ScanResultState;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ScanQrRequest;
use App\Http\Requests\Admin\StoreScanPhotoRequest;
use App\Http\Resources\ScanResultResource;
use App\Http\Resources\WorkScheduleResource;
use App\Models\AttendanceScan;
use App\Models\AuditLog;
use App\Models\User;
use App\Services\Attendance\ScanPhotoService;
use App\Services\Attendance\ScanService;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\RateLimiter;

class ScannerController extends Controller
{
    /**
     * Maximum repeated invalid QR scans allowed per minute per scanner client before throttling.
     */
    private const int MAX_INVALID_SCANS_PER_MINUTE = 10;

    private const int INVALID_SCAN_DECAY_SECONDS = 60;

    public function __construct(
        private readonly ScanService $scanService,
        private readonly ScanPhotoService $scanPhotoService,
    ) {}

    /**
     * Confirm the fixed scanner kiosk is always active with no expiry and return server time.
     */
    public function status(): JsonResponse
    {
        $serverNow = CarbonImmutable::now('Asia/Manila');

        return response()->json([
            'data' => [
                'active' => true,
                'expires_at' => null,
                'timezone' => 'Asia/Manila',
                'server_time' => $serverNow->toIso8601String(),
                'server_timestamp_ms' => $serverNow->getTimestampMs(),
            ],
        ]);
    }

    /**
     * Return today's active work schedule, recent QR scans, and authoritative server time in one payload.
     */
    public function bootstrap(): JsonResponse
    {
        $payload = $this->scanService->bootstrap();
        $serverNow = $payload['server_time'];

        return response()->json([
            'data' => [
                'active_schedule' => $payload['active_schedule'] !== null
                    ? new WorkScheduleResource($payload['active_schedule'])
                    : null,
                'recent_scans' => ScanResultResource::collection($payload['recent_scans']),
                'session_expires_at' => null,
                'timezone' => 'Asia/Manila',
                'server_time' => $serverNow->toIso8601String(),
                'server_timestamp_ms' => $serverNow->getTimestampMs(),
            ],
        ]);
    }

    /**
     * Process an intern QR scan at the attendance kiosk, throttling and logging repeated invalid QR scans (TC-99, TC-141).
     */
    public function scan(ScanQrRequest $request): ScanResultResource|JsonResponse
    {
        $invalidKey = 'scanner-invalid-qr:'.($request->user()?->id ?? (string) $request->ip());
        $rawToken = (string) $request->validated('token');

        if (RateLimiter::tooManyAttempts($invalidKey, self::MAX_INVALID_SCANS_PER_MINUTE)) {
            $retryAfter = max(1, RateLimiter::availableIn($invalidKey));

            // Cap rate-limit audit writes to 1 per cooldown window so spam never floods audit_logs.
            if (Cache::add("scanner-rate-limit-logged:{$invalidKey}", true, $retryAfter)) {
                $this->recordFailedScan(
                    actor: $request->user(),
                    rawToken: $rawToken,
                    action: 'scanner.rate_limited',
                    reason: 'rate_limited',
                    internCode: null,
                    internName: null,
                    ipAddress: $request->ip(),
                );
            }

            return response()->json([
                'message' => "Too many invalid QR scans. Please wait {$retryAfter} seconds before trying again.",
                'retry_after' => $retryAfter,
            ], 429, ['Retry-After' => (string) $retryAfter]);
        }

        $result = $this->scanService->process(
            token: $rawToken,
            admin: $request->user(),
        );

        // Count repeated invalid QR attempts against the invalid-scan throttle without penalizing valid scans.
        if ($result->state === ScanResultState::InvalidQr) {
            RateLimiter::hit($invalidKey, self::INVALID_SCAN_DECAY_SECONDS);
        }

        // Persist meaningful failed scan attempts in audit_logs (skip routine duplicate/completed noise).
        if (in_array($result->state, [
            ScanResultState::InvalidQr,
            ScanResultState::NotApproved,
            ScanResultState::InvalidTime,
        ], true)) {
            $this->recordFailedScan(
                actor: $request->user(),
                rawToken: $rawToken,
                action: 'scanner.failed_scan',
                reason: $result->state->value,
                internCode: $result->internCode,
                internName: $result->internName,
                ipAddress: $request->ip(),
            );
        }

        return new ScanResultResource($result);
    }

    public function recent(): AnonymousResourceCollection
    {
        return ScanResultResource::collection($this->scanService->recentToday());
    }

    /**
     * Attach a compressed webcam photo or missing-photo fallback to a recent QR scan.
     */
    public function uploadPhoto(StoreScanPhotoRequest $request, AttendanceScan $scan): JsonResponse
    {
        $photo = $this->scanPhotoService->storeFromKiosk(
            scan: $scan,
            photo: $request->file('photo'),
            missing: $request->boolean('missing'),
            missingReason: $request->validated('missing_reason'),
        );

        return response()->json([
            'data' => [
                'scan_id' => $scan->id,
                'photo_status' => $photo->status->value,
                'has_photo' => $photo->photo_path !== null,
                'captured_at' => $photo->captured_at?->setTimezone('Asia/Manila')->toIso8601String(),
            ],
        ], 201);
    }

    /**
     * List persisted failed/invalid/rate-limited QR scan attempts from audit_logs for admin review (TC-141).
     */
    public function failedScans(Request $request): JsonResponse
    {
        $perPage = max(1, min((int) $request->query('per_page', '15'), 100));
        $date = $request->query('date');
        $reason = $request->query('reason');

        $query = AuditLog::query()
            ->with('user:id,name')
            ->whereIn('action', ['scanner.failed_scan', 'scanner.rate_limited'])
            ->orderByDesc('created_at')
            ->orderByDesc('id');

        if (is_string($date) && preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $date, $matches) === 1 && checkdate((int) $matches[2], (int) $matches[3], (int) $matches[1])) {
            $startUtc = CarbonImmutable::parse("{$date} 00:00:00", 'Asia/Manila')->utc();
            $endUtc = CarbonImmutable::parse("{$date} 00:00:00", 'Asia/Manila')->addDay()->utc();
            $query->where('created_at', '>=', $startUtc)->where('created_at', '<', $endUtc);
        }

        if (is_string($reason) && trim($reason) !== '') {
            $query->where('reason', trim($reason));
        }

        $paginator = $query->paginate($perPage);

        $items = $paginator->getCollection()->map(static function (AuditLog $log): array {
            $payload = is_array($log->new_values) ? $log->new_values : [];
            $recordedAtRaw = isset($payload['recorded_at']) && is_string($payload['recorded_at'])
                ? CarbonImmutable::parse($payload['recorded_at'])
                : ($log->created_at ? CarbonImmutable::instance($log->created_at) : CarbonImmutable::now('UTC'));
            $manila = $recordedAtRaw->setTimezone('Asia/Manila');

            return [
                'id' => $log->id,
                'recorded_at' => $manila->toIso8601String(),
                'recorded_time' => $manila->format('g:i A'),
                'work_date' => $manila->toDateString(),
                'reason' => (string) ($log->reason ?? $payload['reason'] ?? 'invalid_qr'),
                'token_preview' => isset($payload['token_preview']) ? (string) $payload['token_preview'] : null,
                'intern_code' => isset($payload['intern_code']) ? (string) $payload['intern_code'] : null,
                'intern_name' => isset($payload['intern_name']) ? (string) $payload['intern_name'] : null,
                'ip_address' => $log->ip_address,
                'recorded_by_name' => $log->user?->name,
            ];
        })->all();

        return response()->json([
            'data' => $items,
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
                'from' => $paginator->firstItem(),
                'to' => $paginator->lastItem(),
            ],
        ]);
    }

    /**
     * Persist a failed, rejected, or rate-limited scan attempt directly in audit_logs.
     */
    private function recordFailedScan(
        ?User $actor,
        ?string $rawToken,
        string $action,
        string $reason,
        ?string $internCode,
        ?string $internName,
        ?string $ipAddress,
    ): void {
        $trimmed = trim((string) $rawToken);
        // Never store live token prefixes for matched interns; only keep a short preview for unrecognized/rate-limited tokens.
        $preview = ($internCode === null && $trimmed !== '') ? mb_substr($trimmed, 0, 12) : null;
        $nowUtc = CarbonImmutable::now('UTC');

        AuditLog::create([
            'user_id' => $actor?->id,
            'action' => $action,
            'subject_type' => $actor !== null ? $actor->getMorphClass() : 'scanner',
            'subject_id' => $actor?->getKey() ?? 0,
            'old_values' => null,
            'new_values' => [
                'reason' => $reason,
                'token_preview' => $preview,
                'intern_code' => $internCode,
                'intern_name' => $internName,
                'recorded_at' => $nowUtc->toIso8601String(),
            ],
            'reason' => $reason,
            'ip_address' => $ipAddress,
            'created_at' => $nowUtc,
        ]);
    }
}
