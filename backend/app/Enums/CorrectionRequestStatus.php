<?php

declare(strict_types=1);

namespace App\Enums;

enum CorrectionRequestStatus: string
{
    case Pending = 'pending';
    case Approved = 'approved';
    case Rejected = 'rejected';
    case Cancelled = 'cancelled';

    public function label(): string
    {
        return match ($this) {
            self::Pending => 'Pending – For In-Person Verification',
            self::Approved => 'Approved – DTR Updated',
            self::Rejected => 'Rejected',
            self::Cancelled => 'Cancelled',
        };
    }
}
