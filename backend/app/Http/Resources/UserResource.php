<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin User
 */
class UserResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'role' => $this->role->value,
            'account_status' => $this->account_status->value,
            'must_change_password' => (bool) $this->must_change_password,
            'intern_profile' => new InternProfileResource($this->whenLoaded('internProfile')),
            'created_at' => $this->created_at?->timezone('Asia/Manila')->toIso8601String(),
        ];
    }
}
