<?php

declare(strict_types=1);

namespace App\Services\Holiday;

use App\Enums\HolidayCandidateStatus;
use App\Enums\HolidayType;
use App\Models\AttendanceDay;
use App\Models\Holiday;
use App\Models\HolidayCandidate;
use App\Models\InternProfile;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\Hours\OjtProgressService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class HolidayService
{
    public function __construct(
        private readonly AuditLogger $auditLogger,
        private readonly OjtProgressService $ojtProgressService,
    ) {}

    /**
     * List confirmed holidays filtered by date range or year and optional type.
     *
     * @param  array<string, mixed>  $filters
     * @return Collection<int, Holiday>
     */
    public function listHolidays(array $filters = []): Collection
    {
        $query = Holiday::query()
            ->with('creator:id,name');

        if (! empty($filters['from']) || ! empty($filters['to'])) {
            if (! empty($filters['from'])) {
                $query->whereDate('holiday_date', '>=', (string) $filters['from']);
            }
            if (! empty($filters['to'])) {
                $query->whereDate('holiday_date', '<=', (string) $filters['to']);
            }
        } elseif (! empty($filters['year'])) {
            $query->whereYear('holiday_date', (int) $filters['year']);
        }

        if (! empty($filters['type'])) {
            $query->where('type', (string) $filters['type']);
        }

        return $query
            ->orderBy('holiday_date')
            ->orderBy('id')
            ->get();
    }

    /**
     * List detected holiday candidates filtered by review status and optional year.
     *
     * @param  array<string, mixed>  $filters
     * @return Collection<int, HolidayCandidate>
     */
    public function listCandidates(array $filters = []): Collection
    {
        $query = HolidayCandidate::query()
            ->with(['reviewer:id,name', 'holiday']);

        $status = (string) ($filters['status'] ?? HolidayCandidateStatus::Pending->value);

        if ($status !== 'all') {
            $query->where('status', $status);
        }

        if (! empty($filters['year'])) {
            $query->whereYear('holiday_date', (int) $filters['year']);
        }

        return $query
            ->orderBy('holiday_date')
            ->orderBy('id')
            ->get();
    }

    /**
     * Create a confirmed holiday, recalculate affected interns' OJT progress, and write an audit log.
     *
     * @param  array<string, mixed>  $data
     */
    public function create(User $admin, array $data, ?string $ipAddress = null): Holiday
    {
        $holidayDate = (string) $data['holiday_date'];
        $name = trim((string) $data['name']);
        $type = HolidayType::from((string) $data['type']);
        $attendanceRequired = array_key_exists('attendance_required', $data)
            ? (bool) $data['attendance_required']
            : $type->defaultAttendanceRequired();
        $countsTowardHours = array_key_exists('counts_toward_hours', $data)
            ? (bool) $data['counts_toward_hours']
            : $type->defaultCountsTowardHours();
        $notes = isset($data['notes']) && trim((string) $data['notes']) !== ''
            ? trim((string) $data['notes'])
            : null;

        $this->ensureUniqueHoliday($holidayDate, $name);

        return DB::transaction(function () use (
            $admin,
            $holidayDate,
            $name,
            $type,
            $attendanceRequired,
            $countsTowardHours,
            $notes,
            $ipAddress,
        ): Holiday {
            $holiday = Holiday::create([
                'holiday_date' => $holidayDate,
                'name' => $name,
                'type' => $type,
                'attendance_required' => $attendanceRequired,
                'counts_toward_hours' => $countsTowardHours,
                'is_active' => true,
                'notes' => $notes,
                'created_by' => $admin->id,
            ]);

            $this->recalculateAffectedInterns([$holidayDate]);

            $this->auditLogger->log(
                actor: $admin,
                action: 'holiday.created',
                subject: $holiday,
                oldValues: null,
                newValues: $this->snapshotHoliday($holiday),
                reason: $notes,
                ipAddress: $ipAddress,
            );

            return $holiday->load('creator:id,name');
        });
    }

    /**
     * Update a confirmed holiday, recalculate affected interns on old/new dates, and write an audit log.
     *
     * @param  array<string, mixed>  $data
     */
    public function update(Holiday $holiday, User $admin, array $data, ?string $ipAddress = null): Holiday
    {
        $newDate = (string) $data['holiday_date'];
        $name = trim((string) $data['name']);
        $type = HolidayType::from((string) $data['type']);
        $attendanceRequired = array_key_exists('attendance_required', $data)
            ? (bool) $data['attendance_required']
            : $holiday->attendance_required;
        $countsTowardHours = array_key_exists('counts_toward_hours', $data)
            ? (bool) $data['counts_toward_hours']
            : $holiday->counts_toward_hours;
        $isActive = array_key_exists('is_active', $data)
            ? (bool) $data['is_active']
            : ($holiday->is_active ?? true);
        $notes = array_key_exists('notes', $data)
            ? (trim((string) $data['notes']) !== '' ? trim((string) $data['notes']) : null)
            : $holiday->notes;
        $reason = isset($data['reason']) && trim((string) $data['reason']) !== ''
            ? trim((string) $data['reason'])
            : null;

        $this->ensureUniqueHoliday($newDate, $name, $holiday->id);

        return DB::transaction(function () use (
            $holiday,
            $admin,
            $newDate,
            $name,
            $type,
            $attendanceRequired,
            $countsTowardHours,
            $isActive,
            $notes,
            $reason,
            $ipAddress,
        ): Holiday {
            $oldValues = $this->snapshotHoliday($holiday);
            $oldDate = $holiday->holiday_date->toDateString();

            $holiday->update([
                'holiday_date' => $newDate,
                'name' => $name,
                'type' => $type,
                'attendance_required' => $attendanceRequired,
                'counts_toward_hours' => $countsTowardHours,
                'is_active' => $isActive,
                'notes' => $notes,
            ]);

            $this->recalculateAffectedInterns(array_values(array_unique([$oldDate, $newDate])));

            $this->auditLogger->log(
                actor: $admin,
                action: 'holiday.updated',
                subject: $holiday,
                oldValues: $oldValues,
                newValues: $this->snapshotHoliday($holiday),
                reason: $reason,
                ipAddress: $ipAddress,
            );

            return $holiday->load('creator:id,name');
        });
    }

    /**
     * Remove a confirmed holiday with a required reason, audit-log it, and recalculate affected interns.
     */
    public function delete(Holiday $holiday, User $admin, string $reason, ?string $ipAddress = null): void
    {
        $trimmedReason = trim($reason);

        DB::transaction(function () use ($holiday, $admin, $trimmedReason, $ipAddress): void {
            $oldValues = $this->snapshotHoliday($holiday);
            $affectedDate = $holiday->holiday_date->toDateString();

            $this->auditLogger->log(
                actor: $admin,
                action: 'holiday.deleted',
                subject: $holiday,
                oldValues: $oldValues,
                newValues: null,
                reason: $trimmedReason,
                ipAddress: $ipAddress,
            );

            $holiday->delete();

            $this->recalculateAffectedInterns([$affectedDate]);
        });
    }

    /**
     * Confirm a pending holiday candidate (with optional field overrides), create the Holiday, and audit-log.
     *
     * @param  array<string, mixed>  $overrides
     */
    public function confirmCandidate(
        HolidayCandidate $candidate,
        User $admin,
        array $overrides = [],
        ?string $ipAddress = null,
    ): Holiday {
        if ($candidate->status !== HolidayCandidateStatus::Pending) {
            throw ValidationException::withMessages([
                'candidate' => ['Only pending holiday candidates can be confirmed.'],
            ]);
        }

        $holidayDate = isset($overrides['holiday_date'])
            ? (string) $overrides['holiday_date']
            : $candidate->holiday_date->toDateString();
        $name = isset($overrides['name'])
            ? trim((string) $overrides['name'])
            : $candidate->name;
        $type = isset($overrides['type'])
            ? HolidayType::from((string) $overrides['type'])
            : $candidate->suggested_type;
        $attendanceRequired = array_key_exists('attendance_required', $overrides)
            ? (bool) $overrides['attendance_required']
            : $type->defaultAttendanceRequired();
        $countsTowardHours = array_key_exists('counts_toward_hours', $overrides)
            ? (bool) $overrides['counts_toward_hours']
            : $type->defaultCountsTowardHours();
        $notes = isset($overrides['notes']) && trim((string) $overrides['notes']) !== ''
            ? trim((string) $overrides['notes'])
            : null;

        $this->ensureUniqueHoliday($holidayDate, $name);

        return DB::transaction(function () use (
            $candidate,
            $admin,
            $holidayDate,
            $name,
            $type,
            $attendanceRequired,
            $countsTowardHours,
            $notes,
            $ipAddress,
        ): Holiday {
            $oldCandidateValues = $this->snapshotCandidate($candidate);

            $holiday = Holiday::create([
                'holiday_date' => $holidayDate,
                'name' => $name,
                'type' => $type,
                'attendance_required' => $attendanceRequired,
                'counts_toward_hours' => $countsTowardHours,
                'is_active' => true,
                'notes' => $notes,
                'created_by' => $admin->id,
            ]);

            $candidate->update([
                'status' => HolidayCandidateStatus::Confirmed,
                'reviewed_by' => $admin->id,
                'reviewed_at' => CarbonImmutable::now('Asia/Manila')->utc(),
                'holiday_id' => $holiday->id,
            ]);

            $this->recalculateAffectedInterns([$holidayDate]);

            $this->auditLogger->log(
                actor: $admin,
                action: 'holiday_candidate.confirmed',
                subject: $candidate,
                oldValues: $oldCandidateValues,
                newValues: array_merge(
                    $this->snapshotCandidate($candidate),
                    ['holiday' => $this->snapshotHoliday($holiday)],
                ),
                reason: $notes,
                ipAddress: $ipAddress,
            );

            return $holiday->load('creator:id,name');
        });
    }

    /**
     * Dismiss a pending holiday candidate and write an audit log entry.
     */
    public function dismissCandidate(
        HolidayCandidate $candidate,
        User $admin,
        ?string $reason = null,
        ?string $ipAddress = null,
    ): HolidayCandidate {
        if ($candidate->status !== HolidayCandidateStatus::Pending) {
            throw ValidationException::withMessages([
                'candidate' => ['Only pending holiday candidates can be dismissed.'],
            ]);
        }

        $trimmedReason = $reason !== null && trim($reason) !== '' ? trim($reason) : null;

        return DB::transaction(function () use ($candidate, $admin, $trimmedReason, $ipAddress): HolidayCandidate {
            $oldValues = $this->snapshotCandidate($candidate);

            $candidate->update([
                'status' => HolidayCandidateStatus::Dismissed,
                'reviewed_by' => $admin->id,
                'reviewed_at' => CarbonImmutable::now('Asia/Manila')->utc(),
            ]);

            $this->auditLogger->log(
                actor: $admin,
                action: 'holiday_candidate.dismissed',
                subject: $candidate,
                oldValues: $oldValues,
                newValues: $this->snapshotCandidate($candidate),
                reason: $trimmedReason,
                ipAddress: $ipAddress,
            );

            return $candidate->load(['reviewer:id,name', 'holiday']);
        });
    }

    /**
     * Reject duplicate confirmed holidays sharing the same date and name.
     */
    private function ensureUniqueHoliday(string $holidayDate, string $name, ?int $ignoreId = null): void
    {
        $query = Holiday::query()
            ->whereDate('holiday_date', $holidayDate)
            ->where('name', $name);

        if ($ignoreId !== null) {
            $query->whereKeyNot($ignoreId);
        }

        if ($query->exists()) {
            throw ValidationException::withMessages([
                'name' => ['A confirmed holiday with this date and name already exists.'],
            ]);
        }
    }

    /**
     * Recalculate OJT progress for every intern who has an attendance record on any of the affected dates.
     *
     * @param  list<string>  $dates
     */
    private function recalculateAffectedInterns(array $dates): void
    {
        if ($dates === []) {
            return;
        }

        $internIds = AttendanceDay::query()
            ->where(function ($query) use ($dates): void {
                foreach ($dates as $date) {
                    $query->orWhereDate('work_date', $date);
                }
            })
            ->distinct()
            ->pluck('intern_profile_id');

        foreach ($internIds as $internId) {
            $intern = InternProfile::query()
                ->whereKey($internId)
                ->lockForUpdate()
                ->first();

            if ($intern !== null) {
                $this->ojtProgressService->recalculate($intern);
            }
        }
    }

    /**
     * @return array<string, mixed>
     */
    private function snapshotHoliday(Holiday $holiday): array
    {
        return [
            'id' => $holiday->id,
            'holiday_date' => $holiday->holiday_date->toDateString(),
            'name' => $holiday->name,
            'type' => $holiday->type->value,
            'attendance_required' => $holiday->attendance_required,
            'counts_toward_hours' => $holiday->counts_toward_hours,
            'is_active' => $holiday->is_active ?? true,
            'notes' => $holiday->notes,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function snapshotCandidate(HolidayCandidate $candidate): array
    {
        return [
            'id' => $candidate->id,
            'holiday_date' => $candidate->holiday_date->toDateString(),
            'name' => $candidate->name,
            'suggested_type' => $candidate->suggested_type->value,
            'source' => $candidate->source,
            'status' => $candidate->status->value,
            'holiday_id' => $candidate->holiday_id,
        ];
    }
}
