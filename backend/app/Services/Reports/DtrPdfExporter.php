<?php

declare(strict_types=1);

namespace App\Services\Reports;

use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\Response;

class DtrPdfExporter
{
    /**
     * Render the DTR report payload using the single OJT-DTR.blade.php template as a Letter-size PDF download.
     *
     * @param  array<string, mixed>  $payload
     */
    public function download(array $payload, string $filename): Response
    {
        $office = (string) ($payload['office'] ?? 'DSWD Field Office 10');
        $address = (string) ($payload['address'] ?? 'Masterson Ave., Carmen, Cagayan de Oro City');

        // Flatten each intern's monthly pages into sheet items consumed by OJT-DTR.blade.php.
        $pages = [];
        foreach ($payload['intern_reports'] ?? [] as $report) {
            $intern = $report['intern'];

            foreach ($report['months'] ?? [] as $monthPage) {
                $pages[] = [
                    'month' => $monthPage['month'],
                    'name' => (string) $intern['printable_name'],
                    'office' => $office,
                    'address' => $address,
                    'hours' => ['regular' => '', 'saturday' => ''],
                    'records' => $monthPage['records'],
                    'copies' => 2,
                ];
            }
        }

        $pdf = Pdf::loadView('OJT-DTR', [
            'pages' => $pages,
            'isPdf' => true,
        ])->setPaper('letter', 'portrait');

        return response($pdf->output(), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => "attachment; filename=\"{$filename}\"",
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
