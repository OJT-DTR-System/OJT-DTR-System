<?php

declare(strict_types=1);

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;

class PreviewIdTemplateRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Optional list of intern user IDs to render in a multi-card print sheet preview.
     *
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'intern_ids' => ['sometimes', 'array', 'max:50'],
            'intern_ids.*' => ['integer', 'min:1'],
        ];
    }
}
