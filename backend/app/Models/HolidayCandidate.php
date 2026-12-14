<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\HolidayCandidateStatus;
use App\Enums\HolidayType;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'holiday_date',
    'name',
    'suggested_type',
    'source',
    'source_ref',
    'detected_at',
    'status',
    'reviewed_by',
    'reviewed_at',
    'holiday_id',
])]
class HolidayCandidate extends Model
{
    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'holiday_date' => 'date',
            'suggested_type' => HolidayType::class,
            'status' => HolidayCandidateStatus::class,
            'detected_at' => 'datetime',
            'reviewed_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by');
    }

    /**
     * @return BelongsTo<Holiday, $this>
     */
    public function holiday(): BelongsTo
    {
        return $this->belongsTo(Holiday::class, 'holiday_id');
    }
}
