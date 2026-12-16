<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Intern;

use App\Http\Controllers\Controller;
use App\Http\Requests\UploadInternPhotoRequest;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Services\InternService;
use Illuminate\Http\UploadedFile;

class PhotoController extends Controller
{
    public function __construct(
        private readonly InternService $internService,
    ) {}

    /* Allow an approved intern to upload their initial profile photo when none exists yet */
    public function store(UploadInternPhotoRequest $request): UserResource
    {
        /** @var User $intern */
        $intern = $request->user();

        /** @var UploadedFile $photo */
        $photo = $request->file('photo');

        $updated = $this->internService->uploadOwnPhoto(
            intern: $intern,
            photo: $photo,
            ipAddress: $request->ip(),
        );

        return new UserResource($updated);
    }
}
