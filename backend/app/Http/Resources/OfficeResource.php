<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\Office;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin Office
 */
class OfficeResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'is_active' => $this->is_active,
            'interns_count' => $this->whenCounted('internProfiles'),
            'created_at' => $this->created_at?->timezone('Asia/Manila')->toIso8601String(),
            'updated_at' => $this->updated_at?->timezone('Asia/Manila')->toIso8601String(),
        ];
    }
}
