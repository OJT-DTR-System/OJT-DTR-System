<?php

declare(strict_types=1);

namespace App\Services\Schedule;

use App\Models\User;
use App\Models\WorkSchedule;
use App\Services\AuditLogger;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ScheduleService
{
    public function __construct(
        private readonly AuditLogger $auditLogger,
    ) {}

    /**
     * List all schedule versions ordered by effective date descending.
     *
     * @return LengthAwarePaginator<int, WorkSchedule>
     */
    public function list(int $perPage = 15): LengthAwarePaginator
    {
        return WorkSchedule::query()
            ->with('creator')
            ->orderByDesc('effective_from')
            ->orderByDesc('id')
            ->paginate($perPage);
    }

    /**
     * Resolve the schedule version that applies to a given Asia/Manila date.
     */
    public function resolveForDate(CarbonInterface|string $date): ?WorkSchedule
    {
        return WorkSchedule::query()
            ->effectiveOn($date)
            ->first();
    }

    /**
     * Resolve the schedule version effective today in Asia/Manila.
     */
    public function resolveCurrent(): ?WorkSchedule
    {
        return $this->resolveForDate(CarbonImmutable::now('Asia/Manila')->toDateString());
    }

    /**
     * Create a new immutable schedule version and record an audit log entry.
     *
     * @param  array<string, mixed>  $data
     */
    public function createVersion(array $data, User $admin, ?string $ipAddress = null): WorkSchedule
    {
        return DB::transaction(function () use ($data, $admin, $ipAddress): WorkSchedule {
            // Normalize working days to sorted unique ISO-8601 weekday integers.
            $workingDays = array_values(array_unique(array_map('intval', $data['working_days'])));
            sort($workingDays);

            $schedule = WorkSchedule::create([
                'name' => trim((string) $data['name']),
                'effective_from' => (string) $data['effective_from'],
                'working_days' => implode(',', $workingDays),
                'morning_in_opens' => $this->normalizeTime((string) $data['morning_in_opens']),
                'morning_in_late_after' => $this->normalizeTime((string) $data['morning_in_late_after']),
                'morning_out_opens' => $this->normalizeTime((string) $data['morning_out_opens']),
                'morning_out_closes' => $this->normalizeTime((string) $data['morning_out_closes']),
                'afternoon_in_opens' => $this->normalizeTime((string) $data['afternoon_in_opens']),
                'afternoon_start' => $this->normalizeTime((string) ($data['afternoon_start'] ?? $data['afternoon_in_opens'])),
                'afternoon_in_late_after' => $this->normalizeTime((string) $data['afternoon_in_late_after']),
                'afternoon_out_opens' => $this->normalizeTime((string) $data['afternoon_out_opens']),
                'day_closes' => $this->normalizeTime((string) $data['day_closes']),
                'grace_minutes' => (int) $data['grace_minutes'],
                'min_scan_gap_minutes' => isset($data['min_scan_gap_minutes']) ? (int) $data['min_scan_gap_minutes'] : 2,
                'required_minutes_per_day' => (int) $data['required_minutes_per_day'],
                'max_minutes_per_day' => isset($data['max_minutes_per_day']) ? (int) $data['max_minutes_per_day'] : null,
                'created_by' => $admin->id,
            ]);

            $this->auditLogger->log(
                actor: $admin,
                action: 'schedule.created',
                subject: $schedule,
                oldValues: null,
                newValues: [
                    'name' => $schedule->name,
                    'effective_from' => $schedule->effective_from->toDateString(),
                    'working_days' => $workingDays,
                    'required_minutes_per_day' => $schedule->required_minutes_per_day,
                    'max_minutes_per_day' => $schedule->max_minutes_per_day,
                    'grace_minutes' => $schedule->grace_minutes,
                    'afternoon_start' => substr($schedule->afternoon_start, 0, 5),
                    'min_scan_gap_minutes' => $schedule->min_scan_gap_minutes,
                ],
                reason: isset($data['reason']) ? (string) $data['reason'] : null,
                ipAddress: $ipAddress,
            );

            return $schedule->load('creator');
        });
    }

    /**
     * Update the currently active schedule in place and record field-level audit diffs.
     *
     * @param  array<string, mixed>  $data
     */
    public function updateCurrent(
        WorkSchedule $schedule,
        array $data,
        User $admin,
        ?string $ipAddress = null,
    ): WorkSchedule {
        // Guard against mutating historical or future schedule versions.
        $current = $this->resolveCurrent();
        if ($current === null || $current->id !== $schedule->id) {
            throw ValidationException::withMessages([
                'schedule' => ['Only the currently active schedule can be edited.'],
            ]);
        }

        return DB::transaction(function () use ($schedule, $data, $admin, $ipAddress): WorkSchedule {
            // Normalize working days to sorted unique ISO-8601 weekday integers.
            $workingDays = array_values(array_unique(array_map('intval', $data['working_days'])));
            sort($workingDays);

            $before = $this->auditSnapshot($schedule);

            $schedule->update([
                'name' => trim((string) $data['name']),
                'working_days' => implode(',', $workingDays),
                'morning_in_opens' => $this->normalizeTime((string) $data['morning_in_opens']),
                'morning_in_late_after' => $this->normalizeTime((string) $data['morning_in_late_after']),
                'morning_out_opens' => $this->normalizeTime((string) $data['morning_out_opens']),
                'morning_out_closes' => $this->normalizeTime((string) $data['morning_out_closes']),
                'afternoon_in_opens' => $this->normalizeTime((string) $data['afternoon_in_opens']),
                'afternoon_start' => array_key_exists('afternoon_start', $data)
                    ? $this->normalizeTime((string) $data['afternoon_start'])
                    : ($schedule->afternoon_start ?? $this->normalizeTime((string) $data['afternoon_in_opens'])),
                'afternoon_in_late_after' => $this->normalizeTime((string) $data['afternoon_in_late_after']),
                'afternoon_out_opens' => $this->normalizeTime((string) $data['afternoon_out_opens']),
                'day_closes' => $this->normalizeTime((string) $data['day_closes']),
                'grace_minutes' => (int) $data['grace_minutes'],
                'min_scan_gap_minutes' => array_key_exists('min_scan_gap_minutes', $data)
                    ? (int) $data['min_scan_gap_minutes']
                    : ($schedule->min_scan_gap_minutes ?? 2),
                'required_minutes_per_day' => (int) $data['required_minutes_per_day'],
                'max_minutes_per_day' => isset($data['max_minutes_per_day']) ? (int) $data['max_minutes_per_day'] : null,
            ]);

            $schedule->refresh();
            $after = $this->auditSnapshot($schedule);

            // Record only changed fields in the audit trail.
            $oldValues = [];
            $newValues = [];
            foreach ($before as $key => $previousValue) {
                if ($previousValue !== $after[$key]) {
                    $oldValues[$key] = $previousValue;
                    $newValues[$key] = $after[$key];
                }
            }

            $reason = isset($data['reason']) && trim((string) $data['reason']) !== ''
                ? trim((string) $data['reason'])
                : null;

            if ($oldValues !== []) {
                $this->auditLogger->log(
                    actor: $admin,
                    action: 'schedule.updated',
                    subject: $schedule,
                    oldValues: $oldValues,
                    newValues: $newValues,
                    reason: $reason,
                    ipAddress: $ipAddress,
                );
            }

            return $schedule->load('creator');
        });
    }

    /**
     * Build a normalized schedule snapshot for clean audit diffing.
     *
     * @return array<string, mixed>
     */
    private function auditSnapshot(WorkSchedule $schedule): array
    {
        return [
            'name' => $schedule->name,
            'working_days' => $schedule->workingDaysList(),
            'morning_in_opens' => substr($schedule->morning_in_opens, 0, 5),
            'morning_in_late_after' => substr($schedule->morning_in_late_after, 0, 5),
            'morning_out_opens' => substr($schedule->morning_out_opens, 0, 5),
            'morning_out_closes' => substr($schedule->morning_out_closes, 0, 5),
            'afternoon_in_opens' => substr($schedule->afternoon_in_opens, 0, 5),
            'afternoon_start' => substr($schedule->afternoon_start ?? '13:00:00', 0, 5),
            'afternoon_in_late_after' => substr($schedule->afternoon_in_late_after, 0, 5),
            'afternoon_out_opens' => substr($schedule->afternoon_out_opens, 0, 5),
            'day_closes' => substr($schedule->day_closes, 0, 5),
            'grace_minutes' => $schedule->grace_minutes,
            'min_scan_gap_minutes' => $schedule->min_scan_gap_minutes ?? 2,
            'required_minutes_per_day' => $schedule->required_minutes_per_day,
            'max_minutes_per_day' => $schedule->max_minutes_per_day,
        ];
    }

    private function normalizeTime(string $time): string
    {
        return strlen($time) === 5 ? $time.':00' : $time;
    }
}
