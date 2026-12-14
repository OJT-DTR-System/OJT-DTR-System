<?php

declare(strict_types=1);

namespace App\Services\Reports;

use Maatwebsite\Excel\Concerns\Export;
use Maatwebsite\Excel\Concerns\WithMultipleSheets;
use Maatwebsite\Excel\Facades\Excel;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class DtrExcelExporter implements Export, WithMultipleSheets
{
    /** @var array<string, mixed> */
    private array $payload = [];

    /**
     * Generate and download the multi-sheet Excel workbook for the given DTR report payload.
     *
     * @param  array<string, mixed>  $payload
     */
    public function download(array $payload, string $filename): BinaryFileResponse
    {
        $export = new self;
        $export->payload = $payload;

        return Excel::download($export, $filename);
    }

    /**
     * Create one worksheet per intern in the export payload.
     *
     * @return list<DtrInternSheet>
     */
    public function sheets(): array
    {
        $sheets = [];
        $usedTitles = [];

        foreach ($this->payload['intern_reports'] ?? [] as $index => $report) {
            $rawTitle = (string) ($report['intern']['intern_code'] ?? ('Intern-'.($index + 1)));
            $title = $this->uniqueSheetTitle($rawTitle, $usedTitles);
            $usedTitles[] = $title;

            $sheets[] = new DtrInternSheet(
                title: $title,
                office: (string) ($this->payload['office'] ?? 'DSWD Field Office 10'),
                address: (string) ($this->payload['address'] ?? ''),
                from: (string) ($this->payload['from'] ?? ''),
                to: (string) ($this->payload['to'] ?? ''),
                report: $report,
            );
        }

        return $sheets;
    }

    /**
     * Sanitize and deduplicate an Excel worksheet tab title (max 31 chars, no invalid Excel chars).
     *
     * @param  list<string>  $usedTitles
     */
    private function uniqueSheetTitle(string $rawTitle, array $usedTitles): string
    {
        $sanitized = trim((string) preg_replace('/[\\\\\/\?\*\[\]:]+/', '-', $rawTitle));
        $base = $sanitized !== '' ? mb_substr($sanitized, 0, 31) : 'Intern';

        if (! in_array($base, $usedTitles, true)) {
            return $base;
        }

        $suffix = 2;
        while (true) {
            $tag = "-{$suffix}";
            $candidate = mb_substr($base, 0, 31 - strlen($tag)).$tag;

            if (! in_array($candidate, $usedTitles, true)) {
                return $candidate;
            }

            $suffix++;
        }
    }
}
