<?php

declare(strict_types=1);

namespace App\Http\Requests\Intern;

use Illuminate\Foundation\Http\FormRequest;

class PrintOwnDtrRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Validate optional target month (YYYY-MM) for printable Civil Service Form 48 DTR.
     *
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'month' => ['nullable', 'date_format:Y-m'],
        ];
    }
}
