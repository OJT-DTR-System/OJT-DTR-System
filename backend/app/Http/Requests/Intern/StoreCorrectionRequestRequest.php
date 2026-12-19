<?php

declare(strict_types=1);

namespace App\Http\Requests\Intern;

use App\Enums\AttendanceSession;
use App\Enums\CorrectionRequestType;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreCorrectionRequestRequest extends FormRequest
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
        $todayManila = CarbonImmutable::now('Asia/Manila')->toDateString();

        return [
            'work_date' => ['required', 'date_format:Y-m-d', "before_or_equal:{$todayManila}"],
            'scan_type' => ['required', Rule::enum(AttendanceSession::class)],
            'request_type' => ['sometimes', 'required', Rule::enum(CorrectionRequestType::class)],
            'requested_time' => ['required_unless:request_type,void', 'nullable', 'date_format:H:i'],
            'reason' => ['required', 'string', 'min:5', 'max:500'],
        ];
    }
}
