<?php

declare(strict_types=1);

namespace App\Http\Requests\Admin;

use App\Enums\AccountStatus;
use App\Enums\OjtStatus;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class ListInternsRequest extends FormRequest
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
            'search' => ['nullable', 'string', 'max:100'],
            'account_status' => ['nullable', 'string', Rule::in([
                AccountStatus::Active->value,
                AccountStatus::Disabled->value,
            ])],
            'ojt_status' => ['nullable', 'string', Rule::enum(OjtStatus::class)],
            'office_id' => ['nullable', 'integer', Rule::exists('offices', 'id')],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ];
    }
}
