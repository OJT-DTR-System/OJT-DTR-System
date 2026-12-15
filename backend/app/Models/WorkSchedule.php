<?php

declare(strict_types=1);

namespace App\Models;

use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'name',
    'effective_from',
    'working_days',
    'morning_in_opens',
    'morning_in_late_after',
    'morning_out_opens',
    'morning_out_closes',
    'afternoon_in_opens',
    'afternoon_start',
    'afternoon_in_late_after',
    'afternoon_out_opens',
    'day_closes',
    'grace_minutes',
    'min_scan_gap_minutes',
    'required_minutes_per_day',
    'max_minutes_per_day',
    'created_by',
])]
class WorkSchedule extends Model
{
    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'effective_from' => 'date',
            'grace_minutes' => 'integer',
            'min_scan_gap_minutes' => 'integer',
            'required_minutes_per_day' => 'integer',
            'max_minutes_per_day' => 'integer',
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /**
     * Scope to schedule versions effective on or before the given Manila date, latest first.
     *
     * @param  Builder<WorkSchedule>  $query
     * @return Builder<WorkSchedule>
     */
    public function scopeEffectiveOn(Builder $query, CarbonInterface|string $date): Builder
    {
        $dateString = $date instanceof CarbonInterface ? $date->toDateString() : $date;

        return $query
            ->whereDate('effective_from', '<=', $dateString)
            ->orderByDesc('effective_from')
            ->orderByDesc('id');
    }

    /**
     * Return ISO-8601 weekday integers (1 = Monday .. 7 = Sunday).
     *
     * @return list<int>
     */
    public function workingDaysList(): array
    {
        return array_values(
            array_filter(
                array_map('intval', explode(',', $this->working_days)),
                static fn (int $day): bool => $day >= 1 && $day <= 7,
            ),
        );
    }
}
