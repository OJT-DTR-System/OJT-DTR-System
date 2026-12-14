<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\PreviewIdTemplateRequest;
use App\Http\Requests\Admin\UpdateIdTemplateRequest;
use App\Http\Requests\Admin\UploadIdTemplateLogoRequest;
use App\Http\Resources\IdCardResource;
use App\Http\Resources\IdTemplateResource;
use App\Models\User;
use App\Services\IdCard\IdTemplateService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class IdTemplateController extends Controller
{
    public function __construct(
        private readonly IdTemplateService $idTemplateService,
    ) {}

    public function show(): IdTemplateResource
    {
        return new IdTemplateResource($this->idTemplateService->getActive());
    }

    public function update(UpdateIdTemplateRequest $request): IdTemplateResource
    {
        /** @var User $admin */
        $admin = $request->user();

        $template = $this->idTemplateService->update(
            admin: $admin,
            data: $request->validated(),
            ipAddress: $request->ip(),
        );

        return new IdTemplateResource($template);
    }

    public function uploadLogo(UploadIdTemplateLogoRequest $request): IdTemplateResource
    {
        /** @var User $admin */
        $admin = $request->user();

        /** @var UploadedFile $file */
        $file = $request->file('logo');

        $template = $this->idTemplateService->uploadLogo(
            admin: $admin,
            file: $file,
            ipAddress: $request->ip(),
        );

        return new IdTemplateResource($template);
    }

    public function removeLogo(Request $request): IdTemplateResource
    {
        /** @var User $admin */
        $admin = $request->user();

        $template = $this->idTemplateService->removeLogo(
            admin: $admin,
            ipAddress: $request->ip(),
        );

        return new IdTemplateResource($template);
    }

    public function reset(Request $request): IdTemplateResource
    {
        /** @var User $admin */
        $admin = $request->user();

        $template = $this->idTemplateService->reset(
            admin: $admin,
            ipAddress: $request->ip(),
        );

        return new IdTemplateResource($template);
    }

    public function preview(PreviewIdTemplateRequest $request): JsonResponse
    {
        /** @var list<int> $internIds */
        $internIds = array_map('intval', $request->validated('intern_ids', []));
        $preview = $this->idTemplateService->previewData($internIds);

        return response()->json([
            'data' => [
                'template' => (new IdTemplateResource($preview['template']))->resolve($request),
                'sample_card' => $preview['sample_card'],
                'cards' => IdCardResource::collection($preview['cards'])->resolve($request),
            ],
        ]);
    }

    public function serveLogo(string $filename): StreamedResponse
    {
        $relativePath = $this->idTemplateService->resolveLogoStoragePath($filename);
        abort_if($relativePath === null, 404);

        // Serve from private local disk with sandbox CSP + nosniff so SVGs cannot execute scripts.
        return Storage::disk('local')->response($relativePath, $filename, [
            'X-Content-Type-Options' => 'nosniff',
            'Content-Security-Policy' => "default-src 'none'; style-src 'unsafe-inline'; sandbox",
            'Cache-Control' => 'public, max-age=86400',
        ]);
    }
}
