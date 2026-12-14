<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\IdTemplate;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Serialized active ID card template with resolved custom logo URL and Asia/Manila timestamps.
 *
 * @mixin IdTemplate
 */
class IdTemplateResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $settings = is_array($this->settings) ? $this->settings : [];
        $customPath = $settings['logo']['custom_path'] ?? null;
        $customLogoUrl = is_string($customPath) && $customPath !== ''
            ? url('/api/v1/id-templates/logo/'.basename($customPath))
            : null;

        return [
            'id' => $this->id,
            'name' => $this->name,
            'is_active' => $this->is_active,
            'settings' => $settings,
            'custom_logo_url' => $customLogoUrl,
            'updated_by' => $this->whenLoaded('updatedByUser', fn () => $this->updatedByUser !== null
                ? [
                    'id' => $this->updatedByUser->id,
                    'name' => $this->updatedByUser->name,
                    'email' => $this->updatedByUser->email,
                ]
                : null),
            'created_at' => $this->created_at?->setTimezone('Asia/Manila')->toIso8601String(),
            'updated_at' => $this->updated_at?->setTimezone('Asia/Manila')->toIso8601String(),
        ];
    }
}
