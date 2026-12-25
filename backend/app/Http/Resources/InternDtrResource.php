<?php

declare(strict_types=1);

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class InternDtrResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        /** @var array<string, mixed> $payload */
        $payload = $this->resource;

        return [
            'intern' => $payload['intern'] ?? null,
            'records' => DtrRecordResource::collection($payload['records']),
            'summary' => $payload['summary'],
        ];
    }
}
