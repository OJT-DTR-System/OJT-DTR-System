<?php

declare(strict_types=1);

namespace App\Enums;

enum ScanPhotoStatus: string
{
    case Captured = 'captured';
    case Missing = 'missing';
}
