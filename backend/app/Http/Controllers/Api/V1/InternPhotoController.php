<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\InternProfile;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class InternPhotoController extends Controller
{
    /* Stream an intern's private profile photo via a temporary signed URL with nosniff */
    public function show(InternProfile $internProfile): StreamedResponse
    {
        if (! $internProfile->photo_path || ! Storage::disk('local')->exists($internProfile->photo_path)) {
            abort(404);
        }

        return Storage::disk('local')->response($internProfile->photo_path, null, [
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, max-age=1800',
        ]);
    }
}
