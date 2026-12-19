<?php

declare(strict_types=1);

namespace App\Enums;

enum CorrectionRequestType: string
{
    case Add = 'add';
    case Change = 'change';
    case Void = 'void';
}
