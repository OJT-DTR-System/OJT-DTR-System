<?php

declare(strict_types=1);

namespace App\Http\Requests\Admin;

use App\Enums\AttendanceStatus;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class ListAdminAttendanceRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Normalize string boolean query parameters before validation.
     */
    protected function prepareForValidation(): void
    {
        if ($this->has('incomplete_only') && is_string($this->input('incomplete_only'))) {
            $parsed = filter_var($this->input('incomplete_only'), FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
            if ($parsed !== null) {
                $this->merge(['incomplete_only' => $parsed]);
            }
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'search' => ['nullable', 'string', 'max:100'],
            'date' => ['nullable', 'date_format:Y-m-d'],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', Rule::when($this->filled('from'), 'after_or_equal:from')],
            'status' => ['nullable', Rule::enum(AttendanceStatus::class)],
            'incomplete_only' => ['nullable', 'boolean'],
            'intern_id' => ['nullable', 'integer', 'exists:intern_profiles,id'],
            'sort_by' => ['nullable', 'string', Rule::in(['work_date', 'rendered_minutes', 'status'])],
            'sort_dir' => ['nullable', 'string', Rule::in(['asc', 'desc'])],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ];
    }
}
