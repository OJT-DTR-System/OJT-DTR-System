<?php

declare(strict_types=1);

namespace App\Http\Requests\Intern;

use App\Enums\LeaveType;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreLeaveRequestRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->internProfile !== null;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'leave_date' => ['required', 'date'],
            'leave_type' => ['required', Rule::enum(LeaveType::class)],
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
            'document' => ['nullable', 'file', 'mimes:pdf,jpg,jpeg,png', 'max:5120'],
        ];
    }
}
