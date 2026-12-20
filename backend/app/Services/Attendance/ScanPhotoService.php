<?php

declare(strict_types=1);

namespace App\Services\Attendance;

use App\Enums\AttendanceSession;
use App\Enums\ScanMethod;
use App\Enums\ScanPhotoStatus;
use App\Models\AttendanceScan;
use App\Models\AttendanceScanPhoto;
use App\Models\User;
use App\Services\AuditLogger;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Symfony\Component\HttpKernel\Exception\HttpException;

class ScanPhotoService
{
    /**
     * Maximum seconds after a QR scan that a kiosk photo upload is accepted.
     */
    private const int PHOTO_UPLOAD_WINDOW_SECONDS = 60;

    /**
     * Maximum seconds after a QR scan that a missing-photo fallback report is accepted.
     */
    private const int MISSING_REPORT_WINDOW_SECONDS = 120;

    public function __construct(
        private readonly AuditLogger $auditLogger,
    ) {}

    /**
     * Store a compressed webcam photo or record a missing-photo fallback for a QR scan.
     */
    public function storeFromKiosk(
        AttendanceScan $scan,
        ?UploadedFile $photo,
        bool $missing,
        ?string $missingReason = null,
    ): AttendanceScanPhoto {
        if ($scan->method !== ScanMethod::Qr || $scan->is_voided) {
            throw ValidationException::withMessages([
                'scan' => 'Photos can only be attached to active QR attendance scans.',
            ]);
        }

        $nowUtc = CarbonImmutable::now('UTC');
        $recordedAtUtc = CarbonImmutable::instance($scan->recorded_at)->utc();
        $elapsedSeconds = (int) $recordedAtUtc->diffInSeconds($nowUtc, true);
        $maxWindow = $photo !== null ? self::PHOTO_UPLOAD_WINDOW_SECONDS : self::MISSING_REPORT_WINDOW_SECONDS;

        if ($elapsedSeconds > $maxWindow) {
            throw ValidationException::withMessages([
                'photo' => 'The photo capture window for this attendance scan has expired.',
            ]);
        }

        return DB::transaction(function () use ($scan, $photo, $missing, $missingReason, $nowUtc): AttendanceScanPhoto {
            // Lock the scan row to prevent concurrent duplicate photo uploads from racing.
            $lockedScan = AttendanceScan::query()
                ->whereKey($scan->id)
                ->lockForUpdate()
                ->firstOrFail();

            $existing = AttendanceScanPhoto::query()
                ->where('attendance_scan_id', $lockedScan->id)
                ->first();

            if ($existing !== null && $existing->status === ScanPhotoStatus::Captured && $existing->photo_path !== null) {
                throw new HttpException(409, 'A photo has already been captured for this scan.');
            }

            if ($photo !== null) {
                $manilaDate = CarbonImmutable::instance($lockedScan->recorded_at)
                    ->setTimezone('Asia/Manila')
                    ->toDateString();
                $extension = strtolower($photo->extension() ?: 'jpg');
                $filename = sprintf('scan-%d-%s.%s', $lockedScan->id, Str::lower(Str::random(12)), $extension);
                $storedPath = $photo->storeAs("scan-photos/{$manilaDate}", $filename, 'local');

                if ($storedPath === false) {
                    throw new HttpException(500, 'Unable to store scan photo on private storage.');
                }

                try {
                    return AttendanceScanPhoto::query()->updateOrCreate(
                        ['attendance_scan_id' => $lockedScan->id],
                        [
                            'photo_path' => $storedPath,
                            'status' => ScanPhotoStatus::Captured,
                            'captured_at' => $nowUtc,
                            // Preserve any admin review_note if already flagged for identity review.
                            'review_note' => $existing?->flagged_for_review ? $existing->review_note : null,
                        ],
                    );
                } catch (\Throwable $e) {
                    Storage::disk('local')->delete($storedPath);
                    throw $e;
                }
            }

            // Record missing-photo fallback without altering the saved attendance scan (TC-168) or wiping admin notes.
            $cleanReason = $missing && $missingReason !== null && trim($missingReason) !== ''
                ? mb_substr(trim($missingReason), 0, 255)
                : 'Photo capture unavailable or upload failed.';

            return AttendanceScanPhoto::query()->updateOrCreate(
                ['attendance_scan_id' => $lockedScan->id],
                [
                    'photo_path' => null,
                    'status' => ScanPhotoStatus::Missing,
                    'captured_at' => null,
                    'review_note' => $existing?->flagged_for_review ? $existing->review_note : $cleanReason,
                ],
            );
        });
    }

    /**
     * List QR attendance scans with photo capture and visual verification metadata for admin review (TC-147).
     *
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, AttendanceScan>
     */
    public function listForAdmin(array $filters): LengthAwarePaginator
    {
        $query = AttendanceScan::query()
            ->where('method', ScanMethod::Qr)
            ->where('is_voided', false)
            ->with([
                'attendanceDay.internProfile.user',
                'photo.verifier',
            ]);

        if (! empty($filters['search'])) {
            $term = mb_strtolower(trim((string) $filters['search']));
            $like = "%{$term}%";

            $query->whereHas('attendanceDay.internProfile', function (Builder $internQuery) use ($like): void {
                $internQuery->whereRaw('LOWER(intern_code) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(first_name) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(last_name) LIKE ?', [$like])
                    ->orWhereHas('user', fn (Builder $userQuery) => $userQuery->whereRaw('LOWER(name) LIKE ?', [$like]));
            });
        }

        if (! empty($filters['date'])) {
            $date = (string) $filters['date'];
            $query->whereHas('attendanceDay', fn (Builder $dayQuery) => $dayQuery->whereDate('work_date', $date));
        } else {
            if (! empty($filters['from'])) {
                $from = (string) $filters['from'];
                $query->whereHas('attendanceDay', fn (Builder $dayQuery) => $dayQuery->whereDate('work_date', '>=', $from));
            }
            if (! empty($filters['to'])) {
                $to = (string) $filters['to'];
                $query->whereHas('attendanceDay', fn (Builder $dayQuery) => $dayQuery->whereDate('work_date', '<=', $to));
            }
        }

        if (! empty($filters['scan_type']) && AttendanceSession::tryFrom((string) $filters['scan_type']) !== null) {
            $query->where('scan_type', (string) $filters['scan_type']);
        }

        $photoStatus = isset($filters['photo_status']) ? trim((string) $filters['photo_status']) : '';
        if ($photoStatus === 'captured') {
            $query->whereHas('photo', fn (Builder $photoQuery) => $photoQuery->where('status', ScanPhotoStatus::Captured));
        } elseif ($photoStatus === 'missing') {
            $query->where(function (Builder $missingQuery): void {
                $missingQuery->whereDoesntHave('photo')
                    ->orWhereHas('photo', fn (Builder $photoQuery) => $photoQuery->where('status', ScanPhotoStatus::Missing));
            });
        } elseif ($photoStatus === 'verified') {
            $query->whereHas('photo', fn (Builder $photoQuery) => $photoQuery
                ->where('status', ScanPhotoStatus::Captured)
                ->whereNotNull('verified_at'));
        } elseif ($photoStatus === 'unverified') {
            $query->whereHas('photo', fn (Builder $photoQuery) => $photoQuery
                ->where('status', ScanPhotoStatus::Captured)
                ->whereNull('verified_at'));
        } elseif ($photoStatus === 'flagged') {
            $query->whereHas('photo', fn (Builder $photoQuery) => $photoQuery->where('flagged_for_review', true));
        }

        $perPage = max(1, min((int) ($filters['per_page'] ?? 15), 100));

        return $query
            ->orderByDesc('recorded_at')
            ->orderByDesc('id')
            ->paginate($perPage);
    }

    /**
     * Mark a captured scan photo as visually verified by an administrator without altering attendance status.
     */
    public function markVisuallyVerified(AttendanceScan $scan, User $admin): AttendanceScanPhoto
    {
        if ($scan->method !== ScanMethod::Qr || $scan->is_voided) {
            throw ValidationException::withMessages([
                'scan' => 'Only active QR attendance scans can be visually verified.',
            ]);
        }

        return DB::transaction(function () use ($scan, $admin): AttendanceScanPhoto {
            $photo = AttendanceScanPhoto::query()
                ->where('attendance_scan_id', $scan->id)
                ->lockForUpdate()
                ->first();

            if ($photo === null || $photo->status !== ScanPhotoStatus::Captured || $photo->photo_path === null) {
                throw ValidationException::withMessages([
                    'photo' => 'Cannot visually verify a scan without a captured photo.',
                ]);
            }

            $oldValues = [
                'verified_at' => $photo->verified_at?->toIso8601String(),
                'verified_by' => $photo->verified_by,
            ];

            $nowUtc = CarbonImmutable::now('UTC');
            $photo->update([
                'verified_at' => $nowUtc,
                'verified_by' => $admin->id,
            ]);

            $this->auditLogger->log(
                actor: $admin,
                action: 'attendance.photo_verified',
                subject: $photo,
                oldValues: $oldValues,
                newValues: [
                    'attendance_scan_id' => $scan->id,
                    'verified_at' => $nowUtc->toIso8601String(),
                    'verified_by' => $admin->id,
                ],
                reason: 'Visually verified captured scan photo.',
            );

            return $photo->load('verifier:id,name');
        });
    }

    /**
     * Flag or unflag a scan photo for identity review with an optional admin note (never auto-alters attendance).
     */
    public function flagForReview(
        AttendanceScan $scan,
        User $admin,
        bool $flagged,
        ?string $reviewNote = null,
    ): AttendanceScanPhoto {
        if ($scan->method !== ScanMethod::Qr || $scan->is_voided) {
            throw ValidationException::withMessages([
                'scan' => 'Only active QR attendance scans can be flagged for identity review.',
            ]);
        }

        return DB::transaction(function () use ($scan, $admin, $flagged, $reviewNote): AttendanceScanPhoto {
            $photo = AttendanceScanPhoto::query()
                ->where('attendance_scan_id', $scan->id)
                ->lockForUpdate()
                ->first();

            if ($photo === null) {
                $photo = AttendanceScanPhoto::query()->create([
                    'attendance_scan_id' => $scan->id,
                    'status' => ScanPhotoStatus::Missing,
                    'flagged_for_review' => false,
                ]);
            }

            $oldValues = [
                'flagged_for_review' => $photo->flagged_for_review,
                'review_note' => $photo->review_note,
            ];

            $cleanNote = $reviewNote !== null && trim($reviewNote) !== '' ? trim($reviewNote) : null;

            $photo->update([
                'flagged_for_review' => $flagged,
                'review_note' => $cleanNote,
            ]);

            $this->auditLogger->log(
                actor: $admin,
                action: $flagged ? 'attendance.photo_flagged' : 'attendance.photo_unflagged',
                subject: $photo,
                oldValues: $oldValues,
                newValues: [
                    'attendance_scan_id' => $scan->id,
                    'flagged_for_review' => $flagged,
                    'review_note' => $cleanNote,
                ],
                reason: $cleanNote ?? ($flagged ? 'Flagged scan photo for identity review.' : 'Cleared identity review flag.'),
            );

            return $photo->load('verifier:id,name');
        });
    }

    /**
     * Stream a captured scan photo from private local storage for authorized administrators only (TC-169).
     */
    public function getPrivatePhotoResponse(AttendanceScan $scan): StreamedResponse
    {
        $photo = $scan->photo;

        if (
            $photo === null
            || $photo->status !== ScanPhotoStatus::Captured
            || $photo->photo_path === null
            || ! Storage::disk('local')->exists($photo->photo_path)
        ) {
            abort(404, 'Scan photo not found.');
        }

        return Storage::disk('local')->response($photo->photo_path, null, [
            'Cache-Control' => 'private, max-age=300',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
