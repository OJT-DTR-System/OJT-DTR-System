<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\OjtStatus;
use Database\Factories\InternProfileFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\URL;

#[Fillable([
    'user_id',
    'intern_code',
    'last_name',
    'first_name',
    'middle_name',
    'school',
    'course',
    'office_id',
    'section_unit',
    'contact_number',
    'photo_path',
    'required_minutes',
    'start_date',
    'expected_end_date',
    'ojt_status',
    'completed_at',
    'approved_by',
    'approved_at',
    'rejection_reason',
])]
class InternProfile extends Model
{
    /** @use HasFactory<InternProfileFactory> */
    use HasFactory;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'required_minutes' => 'integer',
            'start_date' => 'date',
            'expected_end_date' => 'date',
            'ojt_status' => OjtStatus::class,
            'completed_at' => 'datetime',
            'approved_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * @return BelongsTo<Office, $this>
     */
    public function office(): BelongsTo
    {
        return $this->belongsTo(Office::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by');
    }

    /**
     * @return HasMany<QrCode, $this>
     */
    public function qrCodes(): HasMany
    {
        return $this->hasMany(QrCode::class);
    }

    /**
     * Active (non-revoked) QR code for this intern, if any.
     *
     * @return HasOne<QrCode, $this>
     */
    public function activeQrCode(): HasOne
    {
        return $this->hasOne(QrCode::class)->whereNull('revoked_at')->latestOfMany('issued_at');
    }

    /**
     * Temporary signed URL for the intern's private profile photo, or null if none uploaded.
     */
    public function photoUrl(): ?string
    {
        if (! $this->photo_path) {
            return null;
        }

        /* Quantize expiry to fixed 30-minute slots (+30m buffer) so browser HTTP cache hits on repeat scans */
        $slotSeconds = 1800;
        $expiresAt = Carbon::createFromTimestamp(
            ((int) floor(now()->timestamp / $slotSeconds) + 2) * $slotSeconds,
        );

        return URL::temporarySignedRoute(
            'api.v1.intern-photos.show',
            $expiresAt,
            ['internProfile' => $this->id],
        );
    }

    /**
     * @return HasMany<AttendanceDay, $this>
     */
    public function attendanceDays(): HasMany
    {
        return $this->hasMany(AttendanceDay::class);
    }
}
