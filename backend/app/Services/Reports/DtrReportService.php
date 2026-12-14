<?php

declare(strict_types=1);

namespace App\Services\Reports;

use App\Models\InternProfile;
use App\Models\User;
use App\Services\Attendance\InternDtrService;
use App\Services\AuditLogger;
use Carbon\CarbonImmutable;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

class DtrReportService
{
    public function __construct(
        private readonly InternDtrService $internDtrService,
        private readonly DtrPdfExporter $pdfExporter,
        private readonly DtrExcelExporter $excelExporter,
        private readonly AuditLogger $auditLogger,
    ) {}

    /**
     * Build DTR report datasets for selected interns, audit-log the export, and return a file download response.
     *
     * @param  list<int>  $internIds
     *
     * @throws ValidationException
     */
    public function export(
        User $admin,
        array $internIds,
        string $from,
        string $to,
        string $format,
        ?string $ipAddress = null,
    ): Response {
        $payload = $this->buildReportData($internIds, $from, $to);
        $filename = $this->buildFilename($payload['intern_reports'], $payload['from'], $payload['to'], $format);

        // Audit-log every admin DTR export (single intern uses that profile as subject; batch uses the admin).
        $subject = count($payload['intern_reports']) === 1
            ? $payload['intern_reports'][0]['profile']
            : $admin;

        $this->auditLogger->log(
            actor: $admin,
            action: 'report.dtr_exported',
            subject: $subject,
            oldValues: null,
            newValues: [
                'intern_ids' => array_map(
                    static fn (array $item): int => (int) $item['intern']['id'],
                    $payload['intern_reports'],
                ),
                'intern_count' => count($payload['intern_reports']),
                'from' => $payload['from'],
                'to' => $payload['to'],
                'format' => $format,
                'filename' => $filename,
            ],
            reason: null,
            ipAddress: $ipAddress,
        );

        return match ($format) {
            'pdf' => $this->pdfExporter->download($payload, $filename),
            'xlsx' => $this->excelExporter->download($payload, $filename),
            default => throw ValidationException::withMessages([
                'format' => ['Unsupported export format.'],
            ]),
        };
    }

    /**
     * Compile DTR records, totals, and month-grouped printable rows for the requested interns and date range.
     *
     * @param  list<int>  $internIds
     * @return array{
     *   from: string,
     *   to: string,
     *   generated_at: string,
     *   office: string,
     *   address: string,
     *   intern_reports: list<array<string, mixed>>
     * }
     *
     * @throws ValidationException
     */
    public function buildReportData(
        array $internIds,
        string $from,
        string $to,
        ?CarbonImmutable $now = null,
    ): array {
        $manilaNow = ($now ?? CarbonImmutable::now('Asia/Manila'))->setTimezone('Asia/Manila');
        $uniqueIds = array_values(array_unique(array_map('intval', $internIds)));

        $interns = InternProfile::query()
            ->with('user:id,name,email')
            ->whereIn('id', $uniqueIds)
            ->orderBy('last_name')
            ->orderBy('first_name')
            ->orderBy('intern_code')
            ->get();

        if ($interns->isEmpty()) {
            throw ValidationException::withMessages([
                'intern_ids' => ['Select at least one valid intern to export.'],
            ]);
        }

        $internReports = [];
        foreach ($interns as $intern) {
            $dtr = $this->internDtrService->getDtrForIntern(
                intern: $intern,
                from: $from,
                to: $to,
                now: $manilaNow,
            );

            $internReports[] = [
                'profile' => $intern,
                'intern' => [
                    'id' => $intern->id,
                    'intern_code' => $intern->intern_code,
                    'full_name' => $intern->user?->name ?? trim("{$intern->first_name} {$intern->last_name}"),
                    'printable_name' => $this->formatPrintableName($intern),
                    'school' => $intern->school,
                    'course' => $intern->course,
                    'required_hours' => round(((int) $intern->required_minutes) / 60, 2),
                    'ojt_status' => $intern->ojt_status->value,
                ],
                'records' => $dtr['records'],
                'summary' => $dtr['summary'],
                'months' => $this->buildMonthlyPages($dtr['records'], $from, $to),
            ];
        }

        return [
            'from' => $from,
            'to' => $to,
            'generated_at' => $manilaNow->format('M j, Y g:i A'),
            'office' => 'DSWD Field Office 10',
            'address' => 'Masterson Ave., Carmen, Cagayan de Oro City',
            'intern_reports' => $internReports,
        ];
    }

    /**
     * Group DTR records into monthly pages (days 1-31) with HOLIDAY remarks for PDF rendering.
     *
     * @param  list<array<string, mixed>>  $records
     * @return list<array{month: CarbonImmutable, records: array<int, array<string, mixed>>}>
     */
    private function buildMonthlyPages(array $records, string $from, string $to): array
    {
        $startMonth = CarbonImmutable::parse($from, 'Asia/Manila')->startOfMonth();
        $endMonth = CarbonImmutable::parse($to, 'Asia/Manila')->startOfMonth();

        $byMonth = [];
        $cursor = $startMonth;
        while ($cursor->lessThanOrEqualTo($endMonth)) {
            $byMonth[$cursor->format('Y-m')] = [
                'month' => $cursor,
                'records' => [],
            ];
            $cursor = $cursor->addMonth();
        }

        foreach ($records as $entry) {
            $workDate = (string) $entry['work_date'];
            $monthKey = substr($workDate, 0, 7);
            $dayNumber = (int) substr($workDate, 8, 2);

            if (! isset($byMonth[$monthKey])) {
                continue;
            }

            $isHoliday = (bool) $entry['is_holiday'];
            $status = (string) $entry['status'];
            $remarks = $this->resolveRemarks($isHoliday, $status);

            $byMonth[$monthKey]['records'][$dayNumber] = [
                'am_in' => $this->formatPrintableTime($entry['morning_in']),
                'am_out' => $this->formatPrintableTime($entry['morning_out']),
                'pm_in' => $this->formatPrintableTime($entry['afternoon_in']),
                'pm_out' => $this->formatPrintableTime($entry['afternoon_out']),
                'rendered_hours' => $entry['rendered_minutes'] > 0 ? number_format((float) $entry['rendered_hours'], 2) : '',
                'status' => $status,
                'remarks' => $remarks,
                'is_holiday' => $isHoliday,
            ];
        }

        return array_values($byMonth);
    }

    /**
     * Resolve the printable Remarks label for a day (HOLIDAY stamp on active holidays).
     */
    private function resolveRemarks(bool $isHoliday, string $status): string
    {
        if ($isHoliday) {
            return 'HOLIDAY';
        }

        if ($status === 'incomplete') {
            return 'Incomplete';
        }

        if ($status === 'absent') {
            return 'Absent';
        }

        return '';
    }

    /**
     * Format intern name as "LAST, FIRST M." uppercase for official DTR sheets.
     */
    private function formatPrintableName(InternProfile $intern): string
    {
        $last = trim((string) $intern->last_name);
        $first = trim((string) $intern->first_name);
        $middle = trim((string) $intern->middle_name);

        if ($last === '' || $first === '') {
            return mb_strtoupper(trim((string) ($intern->user?->name ?? $intern->intern_code)));
        }

        $middleInitial = $middle !== '' ? ' '.mb_substr($middle, 0, 1).'.' : '';

        return mb_strtoupper("{$last}, {$first}{$middleInitial}");
    }

    /**
     * Format a scan slot timestamp as compact 12-hour time in Asia/Manila.
     *
     * @param  array<string, mixed>|null  $slot
     */
    private function formatPrintableTime(?array $slot): string
    {
        if ($slot === null || ! isset($slot['recorded_at'])) {
            return '';
        }

        return CarbonImmutable::parse((string) $slot['recorded_at'])
            ->setTimezone('Asia/Manila')
            ->format('h:i a');
    }

    /**
     * Build a clean, deterministic filename for single-intern or batch DTR exports.
     *
     * @param  list<array<string, mixed>>  $internReports
     */
    private function buildFilename(array $internReports, string $from, string $to, string $format): string
    {
        if (count($internReports) === 1) {
            $code = preg_replace('/[^A-Za-z0-9_-]+/', '-', (string) $internReports[0]['intern']['intern_code']);

            return "DTR-{$code}-{$from}_to_{$to}.{$format}";
        }

        $count = count($internReports);

        return "DTR-Batch-{$count}-Interns-{$from}_to_{$to}.{$format}";
    }
}
