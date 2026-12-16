<?php

declare(strict_types=1);

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;

class CreateScannerSessionRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Validate the configured kiosk scanner duration in Manila calendar days.
     *
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'duration_days' => ['nullable', 'integer', 'min:1', 'max:30'],
        ];
    }
}
