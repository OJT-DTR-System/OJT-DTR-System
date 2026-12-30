<?php

declare(strict_types=1);

namespace App\Services\Attendance;

use App\Enums\AccountStatus;
use App\Models\InternProfile;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\Cell\DataValidation;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Style\Alignment;
use PhpOffice\PhpSpreadsheet\Style\Fill;
use PhpOffice\PhpSpreadsheet\Style\NumberFormat;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class LogbookTemplateExporter
{
    public const FILENAME = 'dswd-logbook-import-template.xlsx';

    private const TEMPLATE_INPUT_ROWS = 500;

    /**
     * Build and stream a multi-sheet Excel (.xlsx) logbook import template with an Active Interns reference tab.
     */
    public function download(): BinaryFileResponse
    {
        // Eager-load user and office in one query to populate the Active Interns lookup sheet without N+1.
        $activeInterns = InternProfile::query()
            ->with(['user:id,name,account_status', 'office:id,name'])
            ->whereHas('user', fn (Builder $query) => $query->where('account_status', AccountStatus::Active))
            ->orderBy('intern_code')
            ->get();

        $spreadsheet = new Spreadsheet;
        $spreadsheet->getProperties()
            ->setCreator('DSWD OJT DTR System')
            ->setTitle('DSWD Physical Logbook Attendance Import Template');

        $entriesSheet = $spreadsheet->getActiveSheet();
        $this->buildEntriesSheet($entriesSheet, $activeInterns->count());

        $internsSheet = $spreadsheet->createSheet();
        $this->buildActiveInternsSheet($internsSheet, $activeInterns);

        $instructionsSheet = $spreadsheet->createSheet();
        $this->buildInstructionsSheet($instructionsSheet);

        $spreadsheet->setActiveSheetIndex(0);

        $tempPath = tempnam(sys_get_temp_dir(), 'dswd-logbook-tpl-');
        if ($tempPath === false) {
            throw new \RuntimeException('Unable to allocate temporary file for logbook template.');
        }

        $xlsxPath = $tempPath.'.xlsx';
        @unlink($tempPath);

        $writer = new Xlsx($spreadsheet);
        $writer->save($xlsxPath);
        $spreadsheet->disconnectWorksheets();

        return response()
            ->download($xlsxPath, self::FILENAME, [
                'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            ])
            ->deleteFileAfterSend(true);
    }

    /**
     * Configure Sheet 1 ("Logbook Entries") with exact import headers, text/date formats, and intern dropdown validation.
     */
    private function buildEntriesSheet(Worksheet $sheet, int $activeInternCount): void
    {
        $sheet->setTitle('Logbook Entries');

        $headers = [
            'A1' => 'intern_code',
            'B1' => 'work_date',
            'C1' => 'morning_in',
            'D1' => 'morning_out',
            'E1' => 'afternoon_in',
            'F1' => 'afternoon_out',
            'G1' => 'reason',
        ];

        foreach ($headers as $cell => $label) {
            $sheet->setCellValueExplicit($cell, $label, DataType::TYPE_STRING);
        }

        $this->styleHeaderRow($sheet, 'A1:G1');
        $sheet->freezePane('A2');

        // Pre-format input ranges so Excel preserves YYYY-MM-DD dates and HH:MM times cleanly.
        $lastRow = self::TEMPLATE_INPUT_ROWS;
        $sheet->getStyle("A2:A{$lastRow}")->getNumberFormat()->setFormatCode(NumberFormat::FORMAT_TEXT);
        $sheet->getStyle("B2:B{$lastRow}")->getNumberFormat()->setFormatCode('yyyy-mm-dd');
        $sheet->getStyle("C2:F{$lastRow}")->getNumberFormat()->setFormatCode(NumberFormat::FORMAT_TEXT);
        $sheet->getStyle("G2:G{$lastRow}")->getNumberFormat()->setFormatCode(NumberFormat::FORMAT_TEXT);

        // Attach a soft dropdown referencing Active Interns so admins can pick or type intern codes.
        if ($activeInternCount > 0) {
            $lookupEndRow = $activeInternCount + 1;
            $validation = new DataValidation;
            $validation->setType(DataValidation::TYPE_LIST);
            $validation->setErrorStyle(DataValidation::STYLE_INFORMATION);
            $validation->setAllowBlank(true);
            $validation->setShowDropDown(true);
            $validation->setShowInputMessage(true);
            $validation->setPromptTitle('Intern Code');
            $validation->setPrompt('Select from Active Interns or type the intern code.');
            $validation->setFormula1("'Active Interns'!\$A\$2:\$A\${$lookupEndRow}");
            $sheet->setDataValidation("A2:A{$lastRow}", $validation);
        }

        $widths = [
            'A' => 20,
            'B' => 16,
            'C' => 15,
            'D' => 15,
            'E' => 15,
            'F' => 16,
            'G' => 34,
        ];
        foreach ($widths as $col => $width) {
            $sheet->getColumnDimension($col)->setWidth($width);
        }
    }

    /**
     * Configure Sheet 2 ("Active Interns") as a read-only reference list of active intern codes and names.
     *
     * @param  Collection<int, InternProfile>  $activeInterns
     */
    private function buildActiveInternsSheet(Worksheet $sheet, Collection $activeInterns): void
    {
        $sheet->setTitle('Active Interns');

        $headers = [
            'A1' => 'intern_code',
            'B1' => 'full_name',
            'C1' => 'school',
            'D1' => 'course',
            'E1' => 'office',
        ];
        foreach ($headers as $cell => $label) {
            $sheet->setCellValueExplicit($cell, $label, DataType::TYPE_STRING);
        }

        $this->styleHeaderRow($sheet, 'A1:E1');
        $sheet->freezePane('A2');

        $row = 2;
        foreach ($activeInterns as $intern) {
            $fullName = trim(implode(' ', array_filter([
                $intern->first_name,
                $intern->middle_name,
                $intern->last_name,
            ])));
            if ($fullName === '') {
                $fullName = (string) ($intern->user?->name ?? '');
            }

            $sheet->setCellValueExplicit("A{$row}", (string) $intern->intern_code, DataType::TYPE_STRING);
            $sheet->setCellValueExplicit("B{$row}", $fullName, DataType::TYPE_STRING);
            $sheet->setCellValueExplicit("C{$row}", (string) ($intern->school ?? ''), DataType::TYPE_STRING);
            $sheet->setCellValueExplicit("D{$row}", (string) ($intern->course ?? ''), DataType::TYPE_STRING);
            $sheet->setCellValueExplicit("E{$row}", (string) ($intern->office?->name ?? ''), DataType::TYPE_STRING);
            $row++;
        }

        $widths = [
            'A' => 20,
            'B' => 30,
            'C' => 28,
            'D' => 24,
            'E' => 28,
        ];
        foreach ($widths as $col => $width) {
            $sheet->getColumnDimension($col)->setWidth($width);
        }
    }

    /**
     * Configure Sheet 3 ("Instructions") with concise field format rules and examples.
     */
    private function buildInstructionsSheet(Worksheet $sheet): void
    {
        $sheet->setTitle('Instructions');

        $rows = [
            ['Field / Rule', 'Details & Example'],
            ['Sheet to fill', 'Fill your attendance rows in Sheet 1 ("Logbook Entries"). Keep Row 1 headers unchanged.'],
            ['intern_code (Required)', 'Pick from the dropdown or copy from the "Active Interns" tab (e.g. OJT-2026-0001).'],
            ['work_date (Required)', 'Exact duty date in YYYY-MM-DD format (e.g. 2026-12-07). Skip non-working days (e.g. Fri-Sun).'],
            ['Time slots (At least 1)', 'morning_in, morning_out, afternoon_in, afternoon_out. Use 24-hour HH:MM (07:55, 18:00) or 12-hour (7:55 AM, 6:00 PM). Leave blank for half-day/missing slots.'],
            ['reason (Optional)', 'Audit note per row. If blank, the import dialog default reason is used ("Physical logbook import").'],
            ['How to upload', 'Save this .xlsx file directly (no need to convert to CSV) and upload it in Admin > Attendance > Import Logbook. Existing QR scans are never overwritten.'],
        ];

        foreach ($rows as $index => $rowValues) {
            $rowNum = $index + 1;
            $sheet->setCellValueExplicit("A{$rowNum}", $rowValues[0], DataType::TYPE_STRING);
            $sheet->setCellValueExplicit("B{$rowNum}", $rowValues[1], DataType::TYPE_STRING);
        }

        $this->styleHeaderRow($sheet, 'A1:B1');
        $sheet->getStyle('A2:A7')->getFont()->setBold(true);
        $sheet->getStyle('B2:B7')->getAlignment()->setWrapText(true);
        $sheet->getColumnDimension('A')->setWidth(24);
        $sheet->getColumnDimension('B')->setWidth(92);
    }

    /**
     * Apply consistent DSWD navy header styling to a table header range.
     */
    private function styleHeaderRow(Worksheet $sheet, string $range): void
    {
        $sheet->getStyle($range)->applyFromArray([
            'font' => [
                'bold' => true,
                'color' => ['rgb' => 'FFFFFF'],
                'size' => 10,
            ],
            'fill' => [
                'fillType' => Fill::FILL_SOLID,
                'startColor' => ['rgb' => '1E3A8A'],
            ],
            'alignment' => [
                'vertical' => Alignment::VERTICAL_CENTER,
            ],
        ]);
        $sheet->getRowDimension(1)->setRowHeight(24);
    }
}
