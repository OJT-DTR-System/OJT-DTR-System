<?php

declare(strict_types=1);

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateInternOfficeRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->isAdmin() ?? false;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'office_id' => ['required', 'integer', Rule::exists('offices', 'id')],
            'section_unit' => ['nullable', 'string', 'max:255'],
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ];
    }
}
