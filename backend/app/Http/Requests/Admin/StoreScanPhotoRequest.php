<?php

declare(strict_types=1);

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

class StoreScanPhotoRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'photo' => ['nullable', 'file', 'mimes:jpg,jpeg,png,webp', 'max:1024'],
            'missing' => ['sometimes', 'boolean'],
            'missing_reason' => ['nullable', 'string', 'max:255'],
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            if (! $this->hasFile('photo') && ! $this->boolean('missing')) {
                $validator->errors()->add('photo', 'Either a captured photo file or missing=true must be provided.');
            }
        });
    }
}
