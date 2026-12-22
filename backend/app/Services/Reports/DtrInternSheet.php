<?php

declare(strict_types=1);

namespace App\Services\Reports;

use App\Enums\AttendanceStatus;
use App\Services\Attendance\InternDtrService;
use Carbon\CarbonImmutable;
use Maatwebsite\Excel\Concerns\Export;
use Maatwebsite\Excel\Concerns\FromArray;
use Maatwebsite\Excel\Concerns\ShouldAutoSize;
use Maatwebsite\Excel\Concerns\WithStyles;
use Maatwebsite\Excel\Concerns\WithTitle;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;

class DtrInternSheet implements Export, FromArray, ShouldAutoSize, WithStyles, WithTitle
{
    /**
     * @param  array<string, mixed>  $report
     */
    public function __construct(
        private readonly string $title,
        private readonly string $office,
        private readonly string $address,
        private readonly string $from,
        private readonly string $to,
        private readonly array $report,
    ) {}

    public function title(): string
    {
        return $this->title;
    }

    /**
     * Build the worksheet rows: intern metadata, daily attendance table, totals, and signature lines.
     *
     * @return list<list<int|float|string>>
     */
    public function array(): array
    {
        $intern = $this->report['intern'];
        $summary = $this->report['summary'];
        $counts = $summary['counts'];

        $rows = [
            [$this->office],
            [$this->address],
            ['DAILY TIME RECORD (Civil Service Form No. 48)'],
            [''],
            ['Intern Name', (string) $intern['printable_name'], 'Intern Code', (string) $intern['intern_code']],
            ['School', (string) ($intern['school'] ?? ''), 'Course', (string) ($intern['course'] ?? '')],
            ['Period', CarbonImmutable::parse($this->from, 'Asia/Manila')->format('j F Y').' – '.CarbonImmutable::parse($this->to, 'Asia/Manila')->format('j F Y'), 'Required Hours', (float) $intern['required_hours']],
            [''],
            [
                'Date',
                'Day',
                'Morning Time-In',
                'Morning Time-Out',
                'Afternoon Time-In',
                'Afternoon Time-Out',
                'Rendered Hours',
                'Credited Hours',
                'Undertime',
                'Status',
                'Remarks',
            ],
        ];

        foreach ($this->report['records'] as $entry) {
            $date = CarbonImmutable::parse((string) $entry['work_date'], 'Asia/Manila');
            $isHoliday = (bool) $entry['is_holiday'];
            $status = (string) $entry['status'];
            $undertimeMinutes = (int) ($entry['undertime_minutes'] ?? 0);

            $remarks = InternDtrService::formatPrintableRemarks(
                $isHoliday,
                $status,
                (int) $entry['rendered_minutes'],
                $undertimeMinutes,
            );
            $statusLabel = AttendanceStatus::tryFrom($status)?->label() ?? ucfirst($status);

            $rows[] = [
                $date->format('j F Y'),
                $date->format('D'),
                $this->formatTime($entry['morning_in']),
                $this->formatTime($entry['morning_out']),
                $this->formatTime($entry['afternoon_in']),
                $this->formatTime($entry['afternoon_out']),
                (float) $entry['rendered_hours'],
                (float) $entry['credited_hours'],
                InternDtrService::formatCompactDuration($undertimeMinutes),
                $statusLabel,
                $remarks,
            ];
        }

        $totalUndertimeMinutes = (int) ($summary['total_undertime_minutes'] ?? 0);

        $rows[] = [''];
        $rows[] = [
            'TOTALS',
            '',
            '',
            '',
            '',
            '',
            (float) $summary['total_rendered_hours'],
            (float) $summary['total_credited_hours'],
            InternDtrService::formatCompactDuration($totalUndertimeMinutes),
            '',
            '',
        ];
        $rows[] = [
            'Summary Counts',
            "Present: {$counts['present']}",
            "Late: {$counts['late']}",
            'Undertime: '.($counts['undertime'] ?? 0),
            'Half Day: '.($counts['half_day'] ?? 0),
            "Incomplete: {$counts['incomplete']}",
            "Absent: {$counts['absent']}",
            'Excused: '.($counts['excused'] ?? 0),
            "Holiday: {$counts['holiday']}",
        ];
        $rows[] = [''];
        $rows[] = ['I CERTIFY on my honor that the above is a true and correct report of the hours of work performed.'];
        $rows[] = [''];
        $rows[] = ['Trainee Signature:', '____________________________', '', 'Verified By (In-Charge):', '____________________________'];

        return $rows;
    }

    /**
     * Apply bold styling to title and table header rows.
     *
     * @return array<int|string, array<string, mixed>>
     */
    public function styles(Worksheet $sheet): array
    {
        return [
            1 => ['font' => ['bold' => true, 'size' => 12]],
            3 => ['font' => ['bold' => true, 'size' => 11]],
            9 => ['font' => ['bold' => true]],
        ];
    }

    /**
     * Format a scan slot's actual recorded timestamp as 12-hour time in Asia/Manila.
     *
     * @param  array<string, mixed>|null  $slot
     */
    private function formatTime(?array $slot): string
    {
        $timestamp = $slot['recorded_at'] ?? null;
        if ($slot === null || $timestamp === null) {
            return '';
        }

        return CarbonImmutable::parse((string) $timestamp)
            ->setTimezone('Asia/Manila')
            ->format('g:i A');
    }
}
