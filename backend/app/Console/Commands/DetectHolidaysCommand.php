<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Services\Holiday\HolidayDetectionService;
use Illuminate\Console\Command;

class DetectHolidaysCommand extends Command
{
    protected $signature = 'holidays:detect {--year=* : Specific year(s) to check (defaults to current and next year in Asia/Manila)}';

    protected $description = 'Detect announced Philippine holidays from Nager.Date and store pending candidates.';

    public function handle(HolidayDetectionService $detectionService): int
    {
        $yearOptions = array_filter(
            (array) $this->option('year'),
            static fn ($value): bool => is_numeric($value),
        );

        $years = $yearOptions !== []
            ? array_values(array_map('intval', $yearOptions))
            : null;

        $result = $detectionService->detect($years);

        $this->info(sprintf(
            'Holiday check (%s) [%s]: fetched %d, auto-confirmed %d, inserted %d, skipped %d.',
            implode(', ', $result['years']),
            $result['status'],
            $result['fetched'],
            $result['auto_confirmed'],
            $result['inserted'],
            $result['skipped'],
        ));

        foreach ($result['errors'] as $error) {
            $this->warn($error);
        }

        return self::SUCCESS;
    }
}
