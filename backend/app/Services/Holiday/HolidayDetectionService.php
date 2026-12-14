<?php

declare(strict_types=1);

namespace App\Services\Holiday;

use App\Enums\HolidayCandidateStatus;
use App\Enums\HolidayType;
use App\Models\Holiday;
use App\Models\HolidayCandidate;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Http;
use Throwable;

class HolidayDetectionService
{
    public const SOURCE_NAGER_DATE = 'nager_date';

    /**
     * Fetch Philippine public holidays for the given years (defaults to current + next year in Asia/Manila)
     * from Nager.Date. Statutory PH regular holidays are auto-confirmed into holidays (active by default so
     * admins can disable or edit them anytime), while proclamation-based holidays are queued as pending candidates.
     *
     * @param  list<int>|null  $years
     * @return array{years: list<int>, fetched: int, inserted: int, auto_confirmed: int, skipped: int, errors: list<string>, status: string}
     */
    public function detect(?array $years = null): array
    {
        $manilaNow = CarbonImmutable::now('Asia/Manila');
        $targetYears = $years !== null && $years !== []
            ? array_values(array_unique(array_map('intval', $years)))
            : [$manilaNow->year, $manilaNow->year + 1];

        $baseUrl = rtrim((string) config('services.nager_date.base_url', 'https://date.nager.at/api/v3'), '/');
        $timeout = (int) config('services.nager_date.timeout', 10);

        $fetched = 0;
        $inserted = 0;
        $autoConfirmed = 0;
        $skipped = 0;
        $errors = [];

        foreach ($targetYears as $year) {
            $url = "{$baseUrl}/PublicHolidays/{$year}/PH";

            try {
                $response = Http::timeout($timeout)->acceptJson()->get($url);
            } catch (Throwable $exception) {
                $errors[] = "Could not reach Nager.Date for {$year}: {$exception->getMessage()}";

                continue;
            }

            if (! $response->successful()) {
                $errors[] = "Nager.Date returned HTTP {$response->status()} for {$year}.";

                continue;
            }

            $payload = $response->json();

            if (! is_array($payload)) {
                $errors[] = "Nager.Date returned an unexpected response format for {$year}.";

                continue;
            }

            foreach ($payload as $item) {
                if (! is_array($item)) {
                    continue;
                }

                $date = isset($item['date']) && is_string($item['date']) ? trim($item['date']) : '';
                $rawName = isset($item['name']) && is_string($item['name']) && trim($item['name']) !== ''
                    ? trim($item['name'])
                    : (isset($item['localName']) && is_string($item['localName']) ? trim($item['localName']) : '');

                if ($date === '' || $rawName === '' || ! preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
                    continue;
                }

                $fetched++;
                $name = mb_substr($rawName, 0, 160);
                $inferredType = $this->inferHolidayType($item, $name);

                // Skip entries already recorded as holidays (including ones disabled by admin).
                $holidayExists = Holiday::query()
                    ->whereDate('holiday_date', $date)
                    ->where('name', $name)
                    ->exists();

                if ($holidayExists) {
                    $skipped++;

                    continue;
                }

                // Auto-confirm the 10 statutory Philippine regular holidays directly into holidays.
                if ($inferredType === HolidayType::Regular && $this->isStatutoryAutoConfirmHoliday($name)) {
                    $holiday = Holiday::create([
                        'holiday_date' => $date,
                        'name' => $name,
                        'type' => HolidayType::Regular,
                        'attendance_required' => false,
                        'counts_toward_hours' => false,
                        'is_active' => true,
                        'notes' => 'Auto-confirmed statutory Philippine regular holiday',
                        'created_by' => null,
                    ]);

                    // Mark any previously queued pending candidate for the same date/name as confirmed.
                    HolidayCandidate::query()
                        ->whereDate('holiday_date', $date)
                        ->where('name', $name)
                        ->where('status', HolidayCandidateStatus::Pending)
                        ->update([
                            'status' => HolidayCandidateStatus::Confirmed,
                            'reviewed_at' => $manilaNow->utc(),
                            'holiday_id' => $holiday->id,
                        ]);

                    $autoConfirmed++;

                    continue;
                }

                // Queue non-statutory / proclamation-based holidays as pending candidates for admin review.
                $existingCandidate = HolidayCandidate::query()
                    ->whereDate('holiday_date', $date)
                    ->where('name', $name)
                    ->where('source', self::SOURCE_NAGER_DATE)
                    ->first();

                if ($existingCandidate !== null) {
                    if (
                        $existingCandidate->status === HolidayCandidateStatus::Pending
                        && $existingCandidate->suggested_type !== $inferredType
                    ) {
                        $existingCandidate->update(['suggested_type' => $inferredType]);
                    }

                    $skipped++;

                    continue;
                }

                HolidayCandidate::create([
                    'holiday_date' => $date,
                    'name' => $name,
                    'suggested_type' => $inferredType,
                    'source' => self::SOURCE_NAGER_DATE,
                    'source_ref' => $url,
                    'detected_at' => $manilaNow->utc(),
                    'status' => HolidayCandidateStatus::Pending,
                ]);

                $inserted++;
            }
        }

        $status = match (true) {
            $errors === [] => 'ok',
            count($errors) === count($targetYears) => 'failed',
            default => 'partial',
        };

        return [
            'years' => $targetYears,
            'fetched' => $fetched,
            'inserted' => $inserted,
            'auto_confirmed' => $autoConfirmed,
            'skipped' => $skipped,
            'errors' => $errors,
            'status' => $status,
        ];
    }

    /**
     * Identify the 10 statutory Philippine regular holidays under EO 292 that do not require manual confirmation.
     */
    private function isStatutoryAutoConfirmHoliday(string $name): bool
    {
        $normalized = mb_strtolower($name);

        if (str_contains($normalized, 'eve')) {
            return false;
        }

        $statutoryPatterns = [
            "new year's day",
            'new years day',
            'bagong taon',
            'maundy thursday',
            'huwebes santo',
            'good friday',
            'biyernes santo',
            'kagitingan',
            'day of valor',
            'labor day',
            'labour day',
            'araw ng paggawa',
            'independence day',
            'araw ng kalayaan',
            'national heroes',
            'bonifacio',
            'christmas day',
            'araw ng pasko',
            'rizal day',
        ];

        foreach ($statutoryPatterns as $pattern) {
            if (str_contains($normalized, $pattern)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Map a Nager.Date payload entry to our HolidayType enum using official PH holiday classifications.
     *
     * @param  array<string, mixed>  $item
     */
    private function inferHolidayType(array $item, string $name): HolidayType
    {
        $normalized = mb_strtolower($name);

        $specialWorkingPatterns = [
            'special working',
            'edsa',
            'people power',
        ];
        foreach ($specialWorkingPatterns as $pattern) {
            if (str_contains($normalized, $pattern)) {
                return HolidayType::SpecialWorking;
            }
        }

        $specialNonWorkingPatterns = [
            'special',
            'chinese new year',
            'black saturday',
            'holy saturday',
            'ninoy aquino',
            'all saints',
            'all souls',
            'immaculate conception',
            'christmas eve',
            'last day of the year',
            "new year's eve",
            'new years eve',
        ];
        foreach ($specialNonWorkingPatterns as $pattern) {
            if (str_contains($normalized, $pattern)) {
                return HolidayType::SpecialNonWorking;
            }
        }

        if (! empty($item['counties'])) {
            return HolidayType::Local;
        }

        return HolidayType::Regular;
    }
}
