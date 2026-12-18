<?php

declare(strict_types=1);

namespace App\Services\Attendance;

use App\Enums\AttendanceSession;
use App\Enums\ScanResultState;
use Carbon\CarbonImmutable;

final readonly class ScanResult
{
    public function __construct(
        public ScanResultState $state,
        public ?string $internName = null,
        public ?string $internEmail = null,
        public ?string $internCode = null,
        public ?string $photoUrl = null,
        public ?AttendanceSession $session = null,
        public ?bool $isLate = null,
        public ?CarbonImmutable $recordedAt = null,
        public ?CarbonImmutable $creditedAt = null,
        public bool $isLateOutScan = false,
        public ?string $workDate = null,
        public ?int $scanId = null,
        public ?int $retryAfterSeconds = null,
        public ?string $warning = null,
        public bool $flaggedForReview = false,
    ) {}
}
