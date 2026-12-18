<?php

declare(strict_types=1);

namespace App\Enums;

enum AttendanceSession: string
{
    case MorningIn = 'morning_in';
    case MorningOut = 'morning_out';
    case AfternoonIn = 'afternoon_in';
    case AfternoonOut = 'afternoon_out';

    /**
     * Human-readable session label for API responses and UI display.
     */
    public function label(): string
    {
        return match ($this) {
            self::MorningIn => 'Morning Time In',
            self::MorningOut => 'Morning Time Out',
            self::AfternoonIn => 'Afternoon Time In',
            self::AfternoonOut => 'Afternoon Time Out',
        };
    }

    /**
     * Action verb shown on the kiosk confirmation screen.
     */
    public function actionLabel(): string
    {
        return match ($this) {
            self::MorningIn, self::AfternoonIn => 'Time-In',
            self::MorningOut, self::AfternoonOut => 'Time-Out',
        };
    }

    /**
     * Whether this session is a time-in event eligible for late evaluation.
     */
    public function isTimeIn(): bool
    {
        return $this === self::MorningIn || $this === self::AfternoonIn;
    }

    /**
     * Required sessions for a given attendance arrangement.
     *
     * @return list<self>
     */
    public static function requiredForArrangement(AttendanceArrangement $arrangement): array
    {
        return match ($arrangement) {
            AttendanceArrangement::FullDay => [
                self::MorningIn,
                self::MorningOut,
                self::AfternoonIn,
                self::AfternoonOut,
            ],
            AttendanceArrangement::MorningOnly => [
                self::MorningIn,
                self::MorningOut,
            ],
            AttendanceArrangement::AfternoonOnly => [
                self::AfternoonIn,
                self::AfternoonOut,
            ],
        };
    }
}
