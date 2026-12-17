<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\AttendanceArrangement;
use App\Enums\AttendanceSession;
use App\Enums\AttendanceStatus;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'intern_profile_id',
    'work_date',
    'work_schedule_id',
    'arrangement',
    'status',
    'rendered_minutes',
    'undertime_minutes',
    'remarks',
])]
class AttendanceDay extends Model
{
    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'work_date' => 'date',
            'arrangement' => AttendanceArrangement::class,
            'status' => AttendanceStatus::class,
            'rendered_minutes' => 'integer',
            'undertime_minutes' => 'integer',
        ];
    }

    /**
     * @return BelongsTo<InternProfile, $this>
     */
    public function internProfile(): BelongsTo
    {
        return $this->belongsTo(InternProfile::class);
    }

    /**
     * @return BelongsTo<WorkSchedule, $this>
     */
    public function workSchedule(): BelongsTo
    {
        return $this->belongsTo(WorkSchedule::class);
    }

    /**
     * @return HasMany<AttendanceScan, $this>
     */
    public function scans(): HasMany
    {
        return $this->hasMany(AttendanceScan::class);
    }

    /**
     * Resolve effective (latest non-voided) scans from any scan iterable, keyed by AttendanceSession value.
     *
     * @param  iterable<int|string, AttendanceScan>  $scans
     * @return array<string, AttendanceScan>
     */
    public static function resolveEffectiveScans(iterable $scans): array
    {
        $all = [];
        $scansById = [];
        $correctionsByParent = [];

        // Index scans and their correction edges so chains of any length resolve cleanly.
        foreach ($scans as $scan) {
            $all[] = $scan;

            if ($scan->id !== null) {
                $scansById[$scan->id] = $scan;
            }

            if ($scan->corrects_scan_id !== null) {
                $correctionsByParent[$scan->corrects_scan_id] = $scan;
            }
        }

        $effective = [];
        foreach (AttendanceSession::cases() as $session) {
            $root = null;
            foreach ($all as $scan) {
                if (
                    $scan->scan_type === $session
                    && ($scan->corrects_scan_id === null || ! isset($scansById[$scan->corrects_scan_id]))
                ) {
                    $root = $scan;
                    break;
                }
            }

            if ($root === null) {
                continue;
            }

            // Walk the correction chain to its latest node.
            $current = $root;
            while ($current->id !== null && isset($correctionsByParent[$current->id])) {
                $current = $correctionsByParent[$current->id];
            }

            if (! $current->is_voided) {
                $effective[$session->value] = $current;
            }
        }

        return $effective;
    }

    /**
     * Resolve effective (latest non-voided) scans keyed by AttendanceSession value.
     *
     * Follows each scan_type's correction chain so superseded or voided originals are respected.
     *
     * @return array<string, AttendanceScan>
     */
    public function effectiveScans(): array
    {
        $scans = $this->relationLoaded('scans')
            ? $this->scans
            : $this->scans()->orderBy('id')->get();

        return self::resolveEffectiveScans($scans);
    }
}
