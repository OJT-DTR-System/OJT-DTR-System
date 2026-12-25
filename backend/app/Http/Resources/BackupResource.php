<?php

declare(strict_types=1);

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class BackupResource extends JsonResource
{
    /**
     * Format a stored backup metadata entry for Admin API responses.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        /** @var array<string, mixed> $item */
        $item = (array) $this->resource;

        return [
            'filename' => (string) ($item['filename'] ?? ''),
            'trigger' => (string) ($item['trigger'] ?? 'manual'),
            'trigger_label' => (string) ($item['trigger_label'] ?? 'Manual'),
            'size_bytes' => (int) ($item['size_bytes'] ?? 0),
            'created_at' => $item['created_at'] ?? null,
            'created_at_manila' => $item['created_at_manila'] ?? null,
        ];
    }
}
