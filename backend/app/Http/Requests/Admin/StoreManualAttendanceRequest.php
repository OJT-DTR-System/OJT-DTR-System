<?php

declare(strict_types=1);

namespace App\Http\Requests\Admin;

use App\Enums\AttendanceSession;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreManualAttendanceRequest extends FormRequest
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
            'intern_profile_id' => ['required', 'integer', 'exists:intern_profiles,id'],
            'work_date' => ['required', 'date_format:Y-m-d'],
            'scan_type' => ['required', Rule::enum(AttendanceSession::class)],
            'recorded_time' => ['required', 'regex:/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/'],
            'reason' => ['required', 'string', 'min:5', 'max:500'],
        ];
    }
}
