<?php

declare(strict_types=1);

return [
    /*
    |--------------------------------------------------------------------------
    | Dedicated Kiosk Scanner Access Code
    |--------------------------------------------------------------------------
    |
    | Secret code embedded in /scanner/{code} so the kiosk can run without an
    | active admin login while preventing interns from guessing or tampering
    | with the scanner URL. Leave blank to derive a stable code from APP_KEY.
    |
    */
    'kiosk_code' => env('SCANNER_KIOSK_CODE', ''),
];
