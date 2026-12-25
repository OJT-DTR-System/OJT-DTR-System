<?php

declare(strict_types=1);

namespace App\Enums;

enum BackupTrigger: string
{
    case Scheduled = 'scheduled';
    case Manual = 'manual';

    /**
     * Human-readable label displayed in the Admin Backups table.
     */
    public function label(): string
    {
        return match ($this) {
            self::Scheduled => 'Daily Scheduled',
            self::Manual => 'Manual',
        };
    }
}
