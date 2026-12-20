<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\AttendanceSession;
use App\Enums\ScanMethod;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;

#[Fillable([
    'attendance_day_id',
    'scan_type',
    'recorded_at',
    'method',
    'is_late',
    'qr_code_id',
    'recorded_by',
    'corrects_scan_id',
    'is_voided',
    'reason',
    'created_at',
])]
class AttendanceScan extends Model
{
    /**
     * Append-only log: rows are never updated.
     */
    public const UPDATED_AT = null;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'scan_type' => AttendanceSession::class,
            'recorded_at' => 'datetime',
            'method' => ScanMethod::class,
            'is_late' => 'boolean',
            'is_voided' => 'boolean',
            'created_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<AttendanceDay, $this>
     */
    public function attendanceDay(): BelongsTo
    {
        return $this->belongsTo(AttendanceDay::class);
    }

    /**
     * @return BelongsTo<QrCode, $this>
     */
    public function qrCode(): BelongsTo
    {
        return $this->belongsTo(QrCode::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function recorder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }

    /**
     * @return BelongsTo<self, $this>
     */
    public function correctedScan(): BelongsTo
    {
        return $this->belongsTo(self::class, 'corrects_scan_id');
    }

    /**
     * @return HasOne<AttendanceScanPhoto, $this>
     */
    public function photo(): HasOne
    {
        return $this->hasOne(AttendanceScanPhoto::class, 'attendance_scan_id');
    }
}
