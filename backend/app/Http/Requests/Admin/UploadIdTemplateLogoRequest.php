<?php

declare(strict_types=1);

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;

class UploadIdTemplateLogoRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Accept PNG, JPG, or SVG agency logos up to 512 KB.
     *
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'logo' => [
                'required',
                'file',
                'max:512',
                'mimes:png,jpg,jpeg,svg',
            ],
        ];
    }
}
