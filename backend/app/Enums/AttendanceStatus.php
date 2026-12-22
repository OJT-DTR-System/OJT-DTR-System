<?php

declare(strict_types=1);

namespace App\Enums;

enum AttendanceStatus: string
{
    case Present = 'present';
    case Late = 'late';
    case Undertime = 'undertime';
    case HalfDay = 'half_day';
    case Incomplete = 'incomplete';
    case Absent = 'absent';
    case Excused = 'excused';

    /**
     * Human-readable status label for tables, dashboards, and exported DTR sheets.
     */
    public function label(): string
    {
        return match ($this) {
            self::Present => 'Present',
            self::Late => 'Late',
            self::Undertime => 'Undertime',
            self::HalfDay => 'Half Day',
            self::Incomplete => 'Incomplete',
            self::Absent => 'Absent',
            self::Excused => 'Excused',
        };
    }
}
