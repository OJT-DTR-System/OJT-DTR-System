<?php

declare(strict_types=1);

namespace App\Http\Resources;

use Carbon\CarbonInterface;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ScannerSessionResource extends JsonResource
{
    private const MANILA_TZ = 'Asia/Manila';

    /**
     * Format scanner kiosk session metadata with Asia/Manila timestamps.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        /** @var array<string, mixed> $payload */
        $payload = is_array($this->resource) ? $this->resource : [];

        $data = [
            'status' => $payload['status'] ?? 'inactive',
            'created_at' => $this->formatManila($payload['created_at'] ?? null),
            'expires_at' => $this->formatManila($payload['expires_at'] ?? null),
            'last_used_at' => $this->formatManila($payload['last_used_at'] ?? null),
            'created_by_name' => $payload['created_by_name'] ?? null,
        ];

        if (isset($payload['kiosk_code'])) {
            $data['kiosk_code'] = $payload['kiosk_code'];
        }

        if (isset($payload['claim_token'])) {
            $data['claim_token'] = $payload['claim_token'];
        }

        return $data;
    }

    private function formatManila(mixed $value): ?string
    {
        if ($value instanceof CarbonInterface) {
            return $value->copy()->setTimezone(self::MANILA_TZ)->toIso8601String();
        }

        return null;
    }
}
