<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\FlagScanPhotoRequest;
use App\Http\Resources\ScanPhotoResource;
use App\Models\AttendanceScan;
use App\Services\Attendance\ScanPhotoService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ScanPhotoController extends Controller
{
    public function __construct(
        private readonly ScanPhotoService $scanPhotoService,
    ) {}

    /**
     * List QR attendance scans with photo capture and visual verification status (TC-147).
     */
    public function index(Request $request): AnonymousResourceCollection
    {
        $scans = $this->scanPhotoService->listForAdmin($request->only([
            'search',
            'date',
            'from',
            'to',
            'scan_type',
            'photo_status',
            'per_page',
        ]));

        return ScanPhotoResource::collection($scans);
    }

    /**
     * Stream a captured scan photo from private local storage for admins only (TC-169).
     */
    public function image(AttendanceScan $scan): StreamedResponse
    {
        return $this->scanPhotoService->getPrivatePhotoResponse($scan);
    }

    /**
     * Mark a captured scan photo as visually verified without altering attendance status (TC-140).
     */
    public function verify(Request $request, AttendanceScan $scan): ScanPhotoResource
    {
        $this->scanPhotoService->markVisuallyVerified($scan, $request->user());

        return new ScanPhotoResource($scan->load([
            'attendanceDay.internProfile.user',
            'photo.verifier',
        ]));
    }

    /**
     * Flag or unflag a scan photo for identity review with an optional admin note (TC-86, TC-156).
     */
    public function flag(FlagScanPhotoRequest $request, AttendanceScan $scan): ScanPhotoResource
    {
        $this->scanPhotoService->flagForReview(
            scan: $scan,
            admin: $request->user(),
            flagged: $request->boolean('flagged'),
            reviewNote: $request->validated('review_note'),
        );

        return new ScanPhotoResource($scan->load([
            'attendanceDay.internProfile.user',
            'photo.verifier',
        ]));
    }
}
