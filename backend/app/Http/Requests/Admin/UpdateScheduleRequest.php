<?php

declare(strict_types=1);

namespace App\Http\Requests\Admin;

class UpdateScheduleRequest extends StoreScheduleRequest
{
    /**
     * Reuse schedule field and chronological window validation without allowing effective_from edits.
     *
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $rules = parent::rules();
        unset($rules['effective_from']);

        return $rules;
    }
}
