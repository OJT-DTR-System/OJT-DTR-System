<?php

declare(strict_types=1);

namespace App\Services\Attendance;

use App\Enums\AttendanceArrangement as AttendanceArrangementEnum;
use App\Enums\AttendanceStatus;
use App\Enums\LeaveRequestStatus;
use App\Enums\LeaveType;
use App\Models\AttendanceArrangement;
use App\Models\AttendanceDay;
use App\Models\InternProfile;
use App\Models\LeaveRequest;
use App\Models\User;
use App\Models\WorkSchedule;
use App\Services\AuditLogger;
use App\Services\Hours\OjtProgressService;
use App\Services\NotificationService;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

class LeaveRequestService
{
    public function __construct(
        private readonly OjtProgressService $ojtProgressService,
        private readonly AuditLogger $auditLogger,
        private readonly NotificationService $notificationService,
    ) {}

    /**
     * List leave requests for a single intern.
     *
     * @return LengthAwarePaginator<int, LeaveRequest>
     */
    public function listForIntern(InternProfile $intern, int $perPage = 15): LengthAwarePaginator
    {
        return LeaveRequest::query()
            ->where('intern_profile_id', $intern->id)
            ->with(['reviewer'])
            ->orderByDesc('leave_date')
            ->orderByDesc('id')
            ->paginate($perPage);
    }

    /**
     * List leave requests for admin/supervisor review with optional status or intern filters.
     *
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, LeaveRequest>
     */
    public function listForAdmin(array $filters): LengthAwarePaginator
    {
        $query = LeaveRequest::query()
            ->with(['internProfile.user', 'reviewer']);

        if (! empty($filters['status'])) {
            $query->where('status', (string) $filters['status']);
        }

        if (! empty($filters['intern_id'])) {
            $query->where('intern_profile_id', (int) $filters['intern_id']);
        }

        $perPage = isset($filters['per_page']) ? (int) $filters['per_page'] : 15;

        return $query
            ->orderByRaw("CASE WHEN status = 'pending' THEN 0 ELSE 1 END")
            ->orderByDesc('leave_date')
            ->orderByDesc('id')
            ->paginate($perPage);
    }

    /**
     * Submit a new leave request (sick leave or school activity) with an optional supporting document.
     *
     * @param  array<string, mixed>  $data
     */
    public function submit(
        InternProfile $intern,
        array $data,
        ?UploadedFile $document = null,
        ?string $ipAddress = null,
    ): LeaveRequest {
        $leaveDate = CarbonImmutable::parse((string) $data['leave_date'], 'Asia/Manila')->toDateString();

        $duplicate = LeaveRequest::query()
            ->where('intern_profile_id', $intern->id)
            ->whereDate('leave_date', $leaveDate)
            ->whereIn('status', [LeaveRequestStatus::Pending->value, LeaveRequestStatus::Approved->value])
            ->exists();

        if ($duplicate) {
            throw ValidationException::withMessages([
                'leave_date' => ['You already have a pending or approved leave request for this date.'],
            ]);
        }

        $documentPath = null;
        if ($document !== null) {
            $documentPath = $document->store('leave-documents', 'local');
        }

        $leaveRequest = LeaveRequest::create([
            'intern_profile_id' => $intern->id,
            'leave_date' => $leaveDate,
            'leave_type' => LeaveType::from((string) $data['leave_type']),
            'reason' => trim((string) $data['reason']),
            'document_path' => $documentPath,
            'status' => LeaveRequestStatus::Pending,
        ]);

        $intern->loadMissing('user');

        $this->auditLogger->log(
            actor: $intern->user,
            action: 'leave_request.submitted',
            subject: $leaveRequest,
            oldValues: null,
            newValues: [
                'leave_date' => $leaveDate,
                'leave_type' => $leaveRequest->leave_type->value,
                'has_document' => $documentPath !== null,
            ],
            reason: $leaveRequest->reason,
            ipAddress: $ipAddress,
        );

        // Notify active admins of the newly submitted leave request.
        $internName = $intern->user?->name ?? trim("{$intern->first_name} {$intern->last_name}");
        $this->notificationService->notifyAdminsOfLeaveRequest($leaveRequest, $intern, $internName);

        return $leaveRequest->load(['internProfile.user', 'reviewer']);
    }

    /**
     * Approve a pending leave request, mark the AttendanceDay as Excused (0 credited hours), and audit.
     */
    public function approve(
        LeaveRequest $leaveRequest,
        User $admin,
        ?string $reviewNotes = null,
        ?string $ipAddress = null,
    ): LeaveRequest {
        if ($leaveRequest->status !== LeaveRequestStatus::Pending) {
            throw ValidationException::withMessages([
                'status' => ['Only pending leave requests can be approved.'],
            ]);
        }

        return DB::transaction(function () use ($leaveRequest, $admin, $reviewNotes, $ipAddress): LeaveRequest {
            $leaveRequest->load('internProfile');
            $lockedIntern = InternProfile::query()->whereKey($leaveRequest->intern_profile_id)->lockForUpdate()->firstOrFail();

            $leaveDateStr = $leaveRequest->leave_date->toDateString();

            // Resolve active arrangement and effective schedule for the leave date so AttendanceDay is well-formed.
            $arrangement = AttendanceArrangement::query()
                ->where('intern_profile_id', $lockedIntern->id)
                ->whereDate('work_date', $leaveDateStr)
                ->first()?->arrangement ?? AttendanceArrangementEnum::FullDay;

            $scheduleId = WorkSchedule::query()
                ->effectiveOn($leaveDateStr)
                ->value('id')
                ?? WorkSchedule::query()->orderByDesc('effective_from')->value('id');

            $day = AttendanceDay::query()->firstOrNew([
                'intern_profile_id' => $lockedIntern->id,
                'work_date' => $leaveDateStr,
            ]);

            if (! $day->exists) {
                $day->work_schedule_id = $scheduleId;
                $day->arrangement = $arrangement;
            }

            // Excused leave never credits unworked hours toward completed OJT hours.
            $day->status = AttendanceStatus::Excused;
            $day->rendered_minutes = 0;
            $day->undertime_minutes = 0;
            $day->save();

            $leaveRequest->update([
                'status' => LeaveRequestStatus::Approved,
                'reviewed_by' => $admin->id,
                'reviewed_at' => CarbonImmutable::now('UTC'),
                'review_notes' => $reviewNotes !== null && trim($reviewNotes) !== '' ? trim($reviewNotes) : null,
            ]);

            $this->ojtProgressService->recalculate($lockedIntern);

            $this->auditLogger->log(
                actor: $admin,
                action: 'leave_request.approved',
                subject: $leaveRequest,
                oldValues: ['status' => LeaveRequestStatus::Pending->value],
                newValues: [
                    'status' => LeaveRequestStatus::Approved->value,
                    'leave_date' => $leaveDateStr,
                    'attendance_status' => AttendanceStatus::Excused->value,
                    'rendered_minutes' => 0,
                ],
                reason: $reviewNotes ?? $leaveRequest->reason,
                ipAddress: $ipAddress,
            );

            // Auto-mark admin's request notification read and notify the intern of approval.
            $this->notificationService->markLeaveRequestReviewed($admin, $leaveRequest->id);
            $leaveRequest->loadMissing('internProfile.user');
            if ($leaveRequest->internProfile?->user !== null) {
                $this->notificationService->notifyInternOfLeaveReview($leaveRequest->internProfile->user, $leaveRequest);
            }

            return $leaveRequest->load(['internProfile.user', 'reviewer']);
        });
    }

    /**
     * Reject a pending leave request with optional review notes and audit.
     */
    public function reject(
        LeaveRequest $leaveRequest,
        User $admin,
        ?string $reviewNotes = null,
        ?string $ipAddress = null,
    ): LeaveRequest {
        if ($leaveRequest->status !== LeaveRequestStatus::Pending) {
            throw ValidationException::withMessages([
                'status' => ['Only pending leave requests can be rejected.'],
            ]);
        }

        $leaveRequest->update([
            'status' => LeaveRequestStatus::Rejected,
            'reviewed_by' => $admin->id,
            'reviewed_at' => CarbonImmutable::now('UTC'),
            'review_notes' => $reviewNotes !== null && trim($reviewNotes) !== '' ? trim($reviewNotes) : null,
        ]);

        $this->auditLogger->log(
            actor: $admin,
            action: 'leave_request.rejected',
            subject: $leaveRequest,
            oldValues: ['status' => LeaveRequestStatus::Pending->value],
            newValues: ['status' => LeaveRequestStatus::Rejected->value],
            reason: $reviewNotes ?? 'Leave request rejected',
            ipAddress: $ipAddress,
        );

        // Auto-mark admin's request notification read and notify the intern of rejection.
        $this->notificationService->markLeaveRequestReviewed($admin, $leaveRequest->id);
        $leaveRequest->loadMissing('internProfile.user');
        if ($leaveRequest->internProfile?->user !== null) {
            $this->notificationService->notifyInternOfLeaveReview($leaveRequest->internProfile->user, $leaveRequest);
        }

        return $leaveRequest->load(['internProfile.user', 'reviewer']);
    }

    /**
     * Resolve the local storage path for an optional supporting document.
     */
    public function getDocumentPath(LeaveRequest $leaveRequest): ?string
    {
        if (! $leaveRequest->document_path || ! Storage::disk('local')->exists($leaveRequest->document_path)) {
            return null;
        }

        return Storage::disk('local')->path($leaveRequest->document_path);
    }
}
