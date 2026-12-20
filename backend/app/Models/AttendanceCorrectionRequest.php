<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\AttendanceSession;
use App\Enums\CorrectionRequestStatus;
use App\Enums\CorrectionRequestType;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AttendanceCorrectionRequest extends Model
{
    /**
     * @var list<string>
     */
    protected $fillable = [
        'reference_number',
        'intern_profile_id',
        'work_date',
        'scan_type',
        'request_type',
        'current_recorded_time',
        'requested_time',
        'reason',
        'status',
        'reviewed_by',
        'reviewed_at',
        'admin_notes',
        'applied_attendance_day_id',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'work_date' => 'immutable_date',
            'scan_type' => AttendanceSession::class,
            'request_type' => CorrectionRequestType::class,
            'status' => CorrectionRequestStatus::class,
            'reviewed_at' => 'immutable_datetime',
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
     * @return BelongsTo<User, $this>
     */
    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by');
    }

    /**
     * @return BelongsTo<AttendanceDay, $this>
     */
    public function appliedAttendanceDay(): BelongsTo
    {
        return $this->belongsTo(AttendanceDay::class, 'applied_attendance_day_id');
    }
}
