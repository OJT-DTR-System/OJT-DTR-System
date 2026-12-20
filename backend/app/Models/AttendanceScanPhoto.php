<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\ScanPhotoStatus;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'attendance_scan_id',
    'photo_path',
    'status',
    'captured_at',
    'verified_at',
    'verified_by',
    'flagged_for_review',
    'review_note',
])]
class AttendanceScanPhoto extends Model
{
    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'status' => ScanPhotoStatus::class,
            'captured_at' => 'datetime',
            'verified_at' => 'datetime',
            'flagged_for_review' => 'boolean',
        ];
    }

    /**
     * @return BelongsTo<AttendanceScan, $this>
     */
    public function scan(): BelongsTo
    {
        return $this->belongsTo(AttendanceScan::class, 'attendance_scan_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function verifier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'verified_by');
    }
}
