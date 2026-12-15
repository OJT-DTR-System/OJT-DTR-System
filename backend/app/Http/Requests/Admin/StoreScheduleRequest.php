<?php

declare(strict_types=1);

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

class StoreScheduleRequest extends FormRequest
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
            'name' => ['required', 'string', 'max:120'],
            'effective_from' => ['required', 'date_format:Y-m-d'],
            'working_days' => ['required', 'array', 'min:1'],
            'working_days.*' => ['integer', 'between:1,7', 'distinct'],
            'morning_in_opens' => ['required', 'date_format:H:i'],
            'morning_in_late_after' => ['required', 'date_format:H:i'],
            'morning_out_opens' => ['required', 'date_format:H:i'],
            'morning_out_closes' => ['required', 'date_format:H:i'],
            'afternoon_in_opens' => ['required', 'date_format:H:i'],
            'afternoon_start' => ['sometimes', 'required', 'date_format:H:i'],
            'afternoon_in_late_after' => ['required', 'date_format:H:i'],
            'afternoon_out_opens' => ['required', 'date_format:H:i'],
            'day_closes' => ['required', 'date_format:H:i'],
            'grace_minutes' => ['required', 'integer', 'min:0', 'max:120'],
            'min_scan_gap_minutes' => ['sometimes', 'required', 'integer', 'min:0', 'max:60'],
            'required_minutes_per_day' => ['required', 'integer', 'min:60', 'max:1440'],
            'max_minutes_per_day' => ['nullable', 'integer', 'min:60', 'max:1440', 'gte:required_minutes_per_day'],
            'reason' => ['nullable', 'string', 'max:500'],
        ];
    }

    /**
     * Ensure scan window boundaries follow strict chronological order across the day.
     *
     * @return array<int, callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                if ($validator->errors()->isNotEmpty()) {
                    return;
                }

                $morningInOpens = (string) $this->input('morning_in_opens');
                $morningInLateAfter = (string) $this->input('morning_in_late_after');
                $morningOutOpens = (string) $this->input('morning_out_opens');
                $morningOutCloses = (string) $this->input('morning_out_closes');
                $afternoonInOpens = (string) $this->input('afternoon_in_opens');
                $afternoonStart = (string) ($this->input('afternoon_start') ?? $afternoonInOpens);
                $afternoonInLateAfter = (string) $this->input('afternoon_in_late_after');
                $afternoonOutOpens = (string) $this->input('afternoon_out_opens');
                $dayCloses = (string) $this->input('day_closes');

                if ($morningInLateAfter < $morningInOpens) {
                    $validator->errors()->add('morning_in_late_after', 'Morning late deadline must be on or after morning start.');
                }

                if ($morningOutOpens <= $morningInLateAfter) {
                    $validator->errors()->add('morning_out_opens', 'Lunch start must be after the morning late deadline.');
                }

                if ($morningOutCloses <= $morningOutOpens) {
                    $validator->errors()->add('morning_out_closes', 'Normal morning time-out end must be after lunch start.');
                }

                if ($afternoonInOpens < $morningOutCloses) {
                    $validator->errors()->add('afternoon_in_opens', 'Afternoon time-in must open on or after normal morning time-out ends.');
                }

                if ($afternoonStart < $afternoonInOpens) {
                    $validator->errors()->add('afternoon_start', 'Afternoon start must be on or after afternoon time-in opens.');
                }

                if ($afternoonInLateAfter < $afternoonStart) {
                    $validator->errors()->add('afternoon_in_late_after', 'Afternoon late deadline must be on or after afternoon start.');
                }

                if ($afternoonOutOpens <= $afternoonInLateAfter) {
                    $validator->errors()->add('afternoon_out_opens', 'Afternoon time-out must open after the afternoon late deadline.');
                }

                if ($dayCloses <= $afternoonOutOpens) {
                    $validator->errors()->add('day_closes', 'Day close time must be after afternoon time-out opens.');
                }
            },
        ];
    }
}
