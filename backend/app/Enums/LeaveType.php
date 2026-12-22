<?php

declare(strict_types=1);

namespace App\Enums;

enum LeaveType: string
{
    case SickLeave = 'sick_leave';
    case SchoolActivity = 'school_activity';

    /**
     * Human-readable label for leave types.
     */
    public function label(): string
    {
        return match ($this) {
            self::SickLeave => 'Sick Leave',
            self::SchoolActivity => 'School Activity',
        };
    }
}
