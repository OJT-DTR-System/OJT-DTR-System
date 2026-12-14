<?php

declare(strict_types=1);

namespace App\Enums;

enum HolidayCandidateStatus: string
{
    case Pending = 'pending';
    case Confirmed = 'confirmed';
    case Dismissed = 'dismissed';

    /**
     * Human-readable candidate review status label.
     */
    public function label(): string
    {
        return match ($this) {
            self::Pending => 'Pending',
            self::Confirmed => 'Confirmed',
            self::Dismissed => 'Dismissed',
        };
    }
}
