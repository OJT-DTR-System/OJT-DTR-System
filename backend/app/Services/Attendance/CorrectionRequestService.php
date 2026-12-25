<?php

declare(strict_types=1);

namespace App\Services\Attendance;

use App\Enums\AttendanceSession;
use App\Enums\CorrectionRequestStatus;
use App\Enums\CorrectionRequestType;
use App\Models\AttendanceCorrectionRequest;
use App\Models\AttendanceDay;
use App\Models\Holiday;
use App\Models\InternProfile;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\NotificationService;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class CorrectionRequestService
{
    public function __construct(
        private readonly AdminAttendanceService $adminAttendanceService,
        private readonly AuditLogger $auditLogger,
        private readonly NotificationService $notificationService,
    ) {}

    /**
     * List correction requests belonging strictly to the authenticated intern.
     *
     * @return LengthAwarePaginator<int, AttendanceCorrectionRequest>
     */
    public function listForIntern(User $user, int $perPage = 15): LengthAwarePaginator
    {
        $intern = $user->internProfile()->firstOrFail();
        $clampedPerPage = max(1, min($perPage, 100));

        return AttendanceCorrectionRequest::query()
            ->where('intern_profile_id', $intern->id)
            ->with('reviewer:id,name')
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate($clampedPerPage);
    }

    /**
     * Submit a new pending attendance correction request for the authenticated intern.
     *
     * @param  array<string, mixed>  $data
     */
    public function submit(User $user, array $data): AttendanceCorrectionRequest
    {
        $workDate = (string) $data['work_date'];
        $scanType = AttendanceSession::from((string) $data['scan_type']);
        $explicitType = isset($data['request_type'])
            ? CorrectionRequestType::from((string) $data['request_type'])
            : null;
        $reason = trim((string) $data['reason']);

        return DB::transaction(function () use ($user, $workDate, $scanType, $explicitType, $data, $reason): AttendanceCorrectionRequest {
            // Lock intern profile to serialize duplicate pending request submissions.
            $intern = InternProfile::query()
                ->where('user_id', $user->id)
                ->lockForUpdate()
                ->firstOrFail();

            $duplicatePending = AttendanceCorrectionRequest::query()
                ->where('intern_profile_id', $intern->id)
                ->whereDate('work_date', $workDate)
                ->where('scan_type', $scanType)
                ->where('status', CorrectionRequestStatus::Pending)
                ->exists();

            if ($duplicatePending) {
                throw ValidationException::withMessages([
                    'scan_type' => ['You already have a pending correction request for this date and session.'],
                ]);
            }

            // Snapshot any existing effective scan for Before -> After display and Void validation.
            $day = AttendanceDay::query()
                ->with(['scans' => fn ($query) => $query->orderBy('id')])
                ->where('intern_profile_id', $intern->id)
                ->whereDate('work_date', $workDate)
                ->first();

            $effectiveScans = $day !== null ? $day->effectiveScans() : [];
            $existingScan = $effectiveScans[$scanType->value] ?? null;

            $requestType = $explicitType ?? ($existingScan !== null ? CorrectionRequestType::Change : CorrectionRequestType::Add);

            if ($requestType === CorrectionRequestType::Void && $existingScan === null) {
                throw ValidationException::withMessages([
                    'request_type' => ['No recorded scan exists for this date and session to remove.'],
                ]);
            }

            // Block adding a new scan on a confirmed non-working holiday unless correcting an existing scan.
            $nonWorkingHoliday = Holiday::query()
                ->whereDate('holiday_date', $workDate)
                ->where('is_active', true)
                ->where('attendance_required', false)
                ->first();

            if ($nonWorkingHoliday !== null && $existingScan === null && $requestType !== CorrectionRequestType::Void) {
                throw ValidationException::withMessages([
                    'work_date' => ["Cannot request attendance on a non-working holiday ({$nonWorkingHoliday->name})."],
                ]);
            }

            $currentRecordedTime = $existingScan !== null
                ? CarbonImmutable::instance($existingScan->recorded_at)->setTimezone('Asia/Manila')->format('H:i:s')
                : null;

            $requestedTime = $requestType === CorrectionRequestType::Void
                ? null
                : "{$data['requested_time']}:00";

            // Validate chronological order against other existing effective scans on the same date.
            if ($requestType !== CorrectionRequestType::Void && $requestedTime !== null) {
                $sessionOrder = [
                    AttendanceSession::MorningIn,
                    AttendanceSession::MorningOut,
                    AttendanceSession::AfternoonIn,
                    AttendanceSession::AfternoonOut,
                ];
                $targetIndex = array_search($scanType, $sessionOrder, true);

                foreach ($sessionOrder as $index => $otherSession) {
                    if ($index === $targetIndex) {
                        continue;
                    }

                    $otherScan = $effectiveScans[$otherSession->value] ?? null;
                    if ($otherScan === null) {
                        continue;
                    }

                    $otherManila = CarbonImmutable::instance($otherScan->recorded_at)->setTimezone('Asia/Manila');
                    $otherTime = $otherManila->format('H:i:s');
                    $otherDisplay = $otherManila->format('g:i A');

                    if ($index < $targetIndex && $requestedTime <= $otherTime) {
                        throw ValidationException::withMessages([
                            'requested_time' => ["Requested time must be after {$otherSession->label()} ({$otherDisplay})."],
                        ]);
                    }

                    if ($index > $targetIndex && $requestedTime >= $otherTime) {
                        throw ValidationException::withMessages([
                            'requested_time' => ["Requested time must be before {$otherSession->label()} ({$otherDisplay})."],
                        ]);
                    }
                }
            }

            $request = AttendanceCorrectionRequest::create([
                'intern_profile_id' => $intern->id,
                'work_date' => $workDate,
                'scan_type' => $scanType,
                'request_type' => $requestType,
                'current_recorded_time' => $currentRecordedTime,
                'requested_time' => $requestedTime,
                'reason' => $reason,
                'status' => CorrectionRequestStatus::Pending,
            ]);

            $year = CarbonImmutable::now('Asia/Manila')->format('Y');
            $request->update([
                'reference_number' => sprintf('CR-%s-%04d', $year, $request->id),
            ]);

            // Notify active admins of the newly submitted correction request.
            $this->notificationService->notifyAdminsOfCorrectionRequest($request, $intern, $user->name);

            return $request->load('reviewer:id,name');
        });
    }

    /**
     * Allow an intern to cancel their own pending correction request before admin review.
     */
    public function cancel(AttendanceCorrectionRequest $correctionRequest, User $user): void
    {
        DB::transaction(function () use ($correctionRequest, $user): void {
            $intern = $user->internProfile()->firstOrFail();

            $locked = AttendanceCorrectionRequest::query()
                ->whereKey($correctionRequest->id)
                ->lockForUpdate()
                ->firstOrFail();

            if ($locked->intern_profile_id !== $intern->id) {
                abort(403, 'You can only cancel your own correction requests.');
            }

            if ($locked->status !== CorrectionRequestStatus::Pending) {
                throw ValidationException::withMessages([
                    'status' => ['Only pending correction requests can be cancelled.'],
                ]);
            }

            $oldStatus = $locked->status->value;
            $locked->update([
                'status' => CorrectionRequestStatus::Cancelled,
            ]);

            $this->auditLogger->log(
                actor: $user,
                action: 'attendance.correction_request_cancelled',
                subject: $locked,
                oldValues: ['status' => $oldStatus],
                newValues: [
                    'status' => CorrectionRequestStatus::Cancelled->value,
                    'reference_number' => $locked->reference_number,
                ],
                reason: 'Intern cancelled pending correction request before admin review.',
            );
        });
    }

    /**
     * Count pending correction requests for the admin tab badge.
     */
    public function pendingCount(): int
    {
        return AttendanceCorrectionRequest::query()
            ->where('status', CorrectionRequestStatus::Pending)
            ->count();
    }

    /**
     * List correction requests for admin review with optional status and search filters.
     *
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, AttendanceCorrectionRequest>
     */
    public function listForAdmin(array $filters): LengthAwarePaginator
    {
        $query = AttendanceCorrectionRequest::query()
            ->with([
                'internProfile.user',
                'reviewer:id,name',
            ]);

        if (! empty($filters['status'])) {
            $status = CorrectionRequestStatus::tryFrom((string) $filters['status']);
            if ($status !== null) {
                $query->where('status', $status);
            }
        }

        // Case-insensitive search across reference number, intern code, and name (TC-188).
        if (! empty($filters['search'])) {
            $term = mb_strtolower(trim((string) $filters['search']));
            $like = "%{$term}%";

            $query->where(function (Builder $searchQuery) use ($like): void {
                $searchQuery->whereRaw('LOWER(reference_number) LIKE ?', [$like])
                    ->orWhereHas('internProfile', function (Builder $internQuery) use ($like): void {
                        $internQuery->whereRaw('LOWER(intern_code) LIKE ?', [$like])
                            ->orWhereRaw('LOWER(first_name) LIKE ?', [$like])
                            ->orWhereRaw('LOWER(last_name) LIKE ?', [$like])
                            ->orWhereHas('user', fn (Builder $userQuery) => $userQuery->whereRaw('LOWER(name) LIKE ?', [$like]));
                    });
            });
        }

        $perPage = isset($filters['per_page']) ? max(1, min((int) $filters['per_page'], 100)) : 15;

        $paginator = $query
            ->orderByRaw("CASE WHEN status = 'pending' THEN 0 ELSE 1 END")
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate($perPage);

        // Batch-load matching AttendanceDay records for this page to hydrate inline 4-slot day summaries without N+1.
        $items = $paginator->getCollection();
        if ($items->isNotEmpty()) {
            $internIds = $items->pluck('intern_profile_id')->unique()->values()->all();
            $workDates = $items->map(fn (AttendanceCorrectionRequest $item): string => $item->work_date->toDateString())
                ->unique()
                ->values()
                ->all();

            $daysByKey = AttendanceDay::query()
                ->with(['scans' => fn ($scanQuery) => $scanQuery->orderBy('id')])
                ->whereIn('intern_profile_id', $internIds)
                ->where(function (Builder $dateQuery) use ($workDates): void {
                    foreach ($workDates as $workDate) {
                        $dateQuery->orWhereDate('work_date', $workDate);
                    }
                })
                ->get()
                ->keyBy(fn (AttendanceDay $day): string => "{$day->intern_profile_id}|{$day->work_date->toDateString()}");

            foreach ($items as $item) {
                $key = "{$item->intern_profile_id}|{$item->work_date->toDateString()}";
                /** @var AttendanceDay|null $matchedDay */
                $matchedDay = $daysByKey->get($key);
                $effectiveScans = $matchedDay !== null ? $matchedDay->effectiveScans() : [];

                $summary = [];
                foreach (AttendanceSession::cases() as $session) {
                    $scan = $effectiveScans[$session->value] ?? null;
                    $summary[$session->value] = $scan !== null
                        ? CarbonImmutable::instance($scan->recorded_at)->setTimezone('Asia/Manila')->format('g:i A')
                        : null;
                }

                $item->setAttribute('day_summary', $summary);
            }
        }

        return $paginator;
    }

    /**
     * Approve a pending correction request, applying an audited manual or correction scan.
     *
     * @param  array<string, mixed>  $data
     */
    public function approve(
        AttendanceCorrectionRequest $correctionRequest,
        User $admin,
        array $data,
        ?string $ipAddress = null,
    ): AttendanceCorrectionRequest {
        return DB::transaction(function () use ($correctionRequest, $admin, $data, $ipAddress): AttendanceCorrectionRequest {
            $locked = AttendanceCorrectionRequest::query()
                ->whereKey($correctionRequest->id)
                ->lockForUpdate()
                ->firstOrFail();

            if ($locked->status !== CorrectionRequestStatus::Pending) {
                throw ValidationException::withMessages([
                    'status' => ['This correction request has already been reviewed.'],
                ]);
            }

            $workDate = $locked->work_date->toDateString();
            $isVoidRequest = $locked->request_type === CorrectionRequestType::Void;
            $effectiveTime = ! $isVoidRequest
                ? (! empty($data['recorded_time'])
                    ? (string) $data['recorded_time']
                    : substr((string) $locked->requested_time, 0, 5))
                : null;
            $adminNotes = trim((string) ($data['admin_notes'] ?? ''));
            $auditReason = $adminNotes !== ''
                ? $adminNotes
                : "Approved intern correction request: {$locked->reason}";

            // Reuse existing immutable correction or manual entry flows depending on request type and active scan.
            $day = AttendanceDay::query()
                ->with(['scans' => fn ($query) => $query->orderBy('id')])
                ->where('intern_profile_id', $locked->intern_profile_id)
                ->whereDate('work_date', $workDate)
                ->first();

            $effectiveScans = $day !== null ? $day->effectiveScans() : [];
            $existingScan = $effectiveScans[$locked->scan_type->value] ?? null;

            if ($isVoidRequest) {
                if ($existingScan === null) {
                    throw ValidationException::withMessages([
                        'scan_type' => ['No active scan exists to void for this date and session.'],
                    ]);
                }

                $appliedDay = $this->adminAttendanceService->correct(
                    scan: $existingScan,
                    admin: $admin,
                    data: [
                        'is_voided' => true,
                        'reason' => $auditReason,
                    ],
                    ipAddress: $ipAddress,
                    notifyIntern: false,
                );
            } elseif ($existingScan !== null) {
                $appliedDay = $this->adminAttendanceService->correct(
                    scan: $existingScan,
                    admin: $admin,
                    data: [
                        'recorded_time' => $effectiveTime,
                        'is_voided' => false,
                        'reason' => $auditReason,
                    ],
                    ipAddress: $ipAddress,
                    notifyIntern: false,
                );
            } else {
                $appliedDay = $this->adminAttendanceService->recordManual(
                    admin: $admin,
                    data: [
                        'intern_profile_id' => $locked->intern_profile_id,
                        'work_date' => $workDate,
                        'scan_type' => $locked->scan_type->value,
                        'recorded_time' => $effectiveTime,
                        'reason' => $auditReason,
                    ],
                    ipAddress: $ipAddress,
                    notifyIntern: false,
                );
            }

            $oldValues = [
                'status' => $locked->status->value,
                'reviewed_by' => $locked->reviewed_by,
                'admin_notes' => $locked->admin_notes,
            ];

            $locked->update([
                'status' => CorrectionRequestStatus::Approved,
                'reviewed_by' => $admin->id,
                'reviewed_at' => CarbonImmutable::now('UTC'),
                'admin_notes' => $adminNotes !== '' ? $adminNotes : null,
                'applied_attendance_day_id' => $appliedDay->id,
            ]);

            $this->auditLogger->log(
                actor: $admin,
                action: 'attendance.correction_request_approved',
                subject: $locked,
                oldValues: $oldValues,
                newValues: [
                    'status' => CorrectionRequestStatus::Approved->value,
                    'intern_profile_id' => $locked->intern_profile_id,
                    'work_date' => $workDate,
                    'scan_type' => $locked->scan_type->value,
                    'request_type' => $locked->request_type->value,
                    'applied_time' => $isVoidRequest ? 'void' : $effectiveTime,
                    'applied_attendance_day_id' => $appliedDay->id,
                    'admin_notes' => $locked->admin_notes,
                ],
                reason: $auditReason,
                ipAddress: $ipAddress,
            );

            // Auto-mark admin's request notification read and notify the intern of approval.
            $this->notificationService->markCorrectionRequestReviewed($admin, $locked->id);
            $locked->loadMissing('internProfile.user');
            if ($locked->internProfile?->user !== null) {
                $this->notificationService->notifyInternOfCorrectionReview($locked->internProfile->user, $locked);
            }

            return $locked->fresh(['internProfile.user', 'reviewer:id,name']);
        });
    }

    /**
     * Bulk-approve multiple pending correction requests in a single transaction.
     *
     * @param  list<int>  $ids
     * @return array{approved: list<AttendanceCorrectionRequest>, approved_count: int, skipped_ids: list<int>}
     */
    public function bulkApprove(array $ids, User $admin, ?string $ipAddress = null): array
    {
        return DB::transaction(function () use ($ids, $admin, $ipAddress): array {
            $requests = AttendanceCorrectionRequest::query()
                ->whereIn('id', $ids)
                ->orderBy('id')
                ->lockForUpdate()
                ->get();

            $approved = [];
            $skippedIds = [];

            foreach ($requests as $item) {
                if ($item->status !== CorrectionRequestStatus::Pending) {
                    $skippedIds[] = $item->id;

                    continue;
                }

                $approved[] = $this->approve($item, $admin, [], $ipAddress);
            }

            return [
                'approved' => $approved,
                'approved_count' => count($approved),
                'skipped_ids' => $skippedIds,
            ];
        });
    }

    /**
     * Reject a pending correction request with an audited reason without altering attendance.
     *
     * @param  array<string, mixed>  $data
     */
    public function reject(
        AttendanceCorrectionRequest $correctionRequest,
        User $admin,
        array $data,
        ?string $ipAddress = null,
    ): AttendanceCorrectionRequest {
        return DB::transaction(function () use ($correctionRequest, $admin, $data, $ipAddress): AttendanceCorrectionRequest {
            $locked = AttendanceCorrectionRequest::query()
                ->whereKey($correctionRequest->id)
                ->lockForUpdate()
                ->firstOrFail();

            if ($locked->status !== CorrectionRequestStatus::Pending) {
                throw ValidationException::withMessages([
                    'status' => ['This correction request has already been reviewed.'],
                ]);
            }

            $adminNotes = trim((string) $data['admin_notes']);

            $oldValues = [
                'status' => $locked->status->value,
                'reviewed_by' => $locked->reviewed_by,
                'admin_notes' => $locked->admin_notes,
            ];

            $locked->update([
                'status' => CorrectionRequestStatus::Rejected,
                'reviewed_by' => $admin->id,
                'reviewed_at' => CarbonImmutable::now('UTC'),
                'admin_notes' => $adminNotes,
            ]);

            $this->auditLogger->log(
                actor: $admin,
                action: 'attendance.correction_request_rejected',
                subject: $locked,
                oldValues: $oldValues,
                newValues: [
                    'status' => CorrectionRequestStatus::Rejected->value,
                    'intern_profile_id' => $locked->intern_profile_id,
                    'work_date' => $locked->work_date->toDateString(),
                    'scan_type' => $locked->scan_type->value,
                    'admin_notes' => $adminNotes,
                ],
                reason: $adminNotes,
                ipAddress: $ipAddress,
            );

            // Auto-mark admin's request notification read and notify the intern of rejection.
            $this->notificationService->markCorrectionRequestReviewed($admin, $locked->id);
            $locked->loadMissing('internProfile.user');
            if ($locked->internProfile?->user !== null) {
                $this->notificationService->notifyInternOfCorrectionReview($locked->internProfile->user, $locked);
            }

            return $locked->fresh(['internProfile.user', 'reviewer:id,name']);
        });
    }
}
