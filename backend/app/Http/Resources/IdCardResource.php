<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\InternProfile;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Non-sensitive printable ID card payload for admin preview/print and intern QR view.
 *
 * @mixin InternProfile
 */
class IdCardResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $nameParts = array_filter([
            $this->first_name,
            $this->middle_name,
            $this->last_name,
        ], fn (?string $part): bool => $part !== null && trim($part) !== '');

        return [
            'user_id' => $this->user_id,
            'intern_code' => $this->intern_code,
            'full_name' => implode(' ', $nameParts),
            'first_name' => $this->first_name,
            'middle_name' => $this->middle_name,
            'last_name' => $this->last_name,
            'school' => $this->school,
            'course' => $this->course,
            'photo_url' => $this->photoUrl(),
            'account_status' => $this->whenLoaded('user', fn () => $this->user->account_status->value),
            'qr_code' => $this->whenLoaded('activeQrCode', fn () => $this->activeQrCode !== null
                ? new QrCodeResource($this->activeQrCode)
                : null),
        ];
    }
}
