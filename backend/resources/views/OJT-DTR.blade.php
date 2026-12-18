{{--
    resources/views/dtr/dtr.blade.php
    Civil Service Form No. 48 - Daily Time Record (TWO copies side by side, Letter size)
    Layout measured from "Santiago Ryan - December.pdf".

    Variables (all optional except $month, or pass $pages for multi-sheet PDF/print):
      $pages    array          Optional list of sheets, each with month/name/office/address/hours/records/copies
      $isPdf    bool           When true (DomPDF), omits the screen-only Print button bar
      $copies   int            Number of copies per page, default 2 (use 1 for a single form)
      $month    Carbon|string  Any date inside the target month, e.g. '2026-12-01'
      $name     string         Trainee name, e.g. 'SANTIAGO, RYAN A.'
      $office   string         Office / agency name
      $address  string         Office address
      $hours    array          ['regular' => '', 'saturday' => '']  (printed on the two lines)
      $records  array          Keyed by day number (1-31):
                               [7 => ['am_in' => '07:16 am', 'am_out' => '', 'pm_in' => '', 'pm_out' => '', 'remarks' => '']]
--}}
@php
    $isPdf = (bool) ($isPdf ?? false);
    $defaultOffice  = $office ?? 'DSWD Field Office 10';
    $defaultAddress = $address ?? 'Masterson Ave., Carmen, Cagayan de Oro City';
    $defaultCopies  = $copies ?? 2;

    // Normalize either flat single-sheet variables or a multi-page $pages array into one list.
    $sheets = isset($pages) && is_array($pages) && count($pages) > 0
        ? $pages
        : [[
            'month'   => $month ?? now(),
            'name'    => $name ?? '',
            'office'  => $defaultOffice,
            'address' => $defaultAddress,
            'hours'   => $hours ?? ['regular' => '', 'saturday' => ''],
            'records' => $records ?? [],
            'copies'  => $defaultCopies,
        ]];

    // "Dec. 1, 2026" (May has no period)
    $fmt = function ($d) {
        $m = $d->format('M');
        return $m . ($m === 'May' ? '' : '.') . ' ' . $d->format('j, Y');
    };

    $firstMonth = \Carbon\Carbon::parse($sheets[0]['month'] ?? now())->startOfMonth();
    $docTitle = count($sheets) === 1
        ? 'DTR - ' . (($sheets[0]['name'] ?? '') ?: 'Template') . ' - ' . $firstMonth->format('F Y')
        : 'DTR Report - ' . count($sheets) . ' Pages';
@endphp
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>{{ $docTitle }}</title>
    <style>
        @page { size: Letter portrait; margin: 0; }

        * { box-sizing: border-box; }

        html, body { margin: 0; padding: 0; background: #fff; }

        body {
            font-family: Arial, "Liberation Sans", Helvetica, sans-serif;
            color: #000;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
        }

        /* ---- page: copies sit side by side (left box at 7.32mm, 8mm gap; table layout works in browser + DomPDF) ---- */
        .page { page-break-after: always; }
        .page:last-child { page-break-after: auto; }
        table.sheet { border-collapse: separate; border-spacing: 0; margin-left: 7.32mm; }
        table.sheet > tbody > tr > td.copy-cell { width: 98.45mm; padding: 0; vertical-align: top; }
        table.sheet > tbody > tr > td.copy-cell.with-gap { padding-left: 8mm; }
        .copy  { width: 98.45mm; }

        /* ---- agency name above the box ---- */
        .agency { padding-top: 8.5mm; width: 98.45mm; text-align: center; margin-bottom: 1.1mm; }
        .agency .office  { font-size: 9pt;   line-height: 4mm; }
        .agency .address { font-size: 7.2pt; line-height: 5.2mm; }

        /* ---- the box ---- */
        .dtr {
            position: relative;
            width: 98.45mm;
            border: 0.4pt solid #000;
        }

        /* everything inside .head / .cert is placed by measured offsets (mm) */
        .abs { position: absolute; line-height: 1; white-space: nowrap; }
        .cy  { transform: translateY(-50%); }                 /* top = vertical centre   */
        .cxy { transform: translate(-50%, -50%); }            /* left/top = centre point */

        .head { position: relative; height: 33.83mm; border-bottom: 0.5pt solid #000; }

        .head .fno   { left: 0.9mm;  top: 2.23mm;  font-size: 5.4pt; }
        .head .title { left: 48.1mm; top: 4.57mm;  font-size: 8.8pt; font-weight: bold; }
        .head .name  { left: 49.9mm; top: 12.0mm;  font-size: 11.3pt; font-weight: bold; white-space: pre; }
        .head .rule  { left: 0; right: 0; top: 15.24mm; border-top: 0.4pt solid #000; }
        .head .cap   { left: 49.4mm; top: 17.6mm;  font-size: 5pt; }

        .head .lbl   { font-size: 7.1pt; }
        .head .month-l { left: 1.5mm;   top: 22.05mm; }
        .head .month-v { left: 21.54mm; top: 22.05mm; font-size: 7pt; font-weight: bold; text-decoration: underline; }
        .head .oh1   { left: 2.03mm; top: 26.3mm; }
        .head .oh2   { left: 2.03mm; top: 30.9mm; }
        .head .rd    { left: 57.1mm; top: 26.4mm; }
        .head .sat   { left: 57.1mm; top: 30.8mm; }
        .head .ul    { left: 77.4mm; width: 15.1mm; border-top: 1.1pt solid #000; }
        .head .ul1   { top: 27.7mm; }
        .head .ul2   { top: 31.5mm; }
        .head .hv    { left: 77.4mm; width: 15.1mm; font-size: 6pt; text-align: center; transform: translateY(-100%); }
        .head .hv1   { top: 27.5mm; }
        .head .hv2   { top: 31.3mm; }

        /* ---- main table ---- */
        table.grid { width: 100%; border-collapse: collapse; table-layout: fixed; }
        table.grid th, table.grid td {
            border: 0.4pt solid #000;
            padding: 0;
            font-weight: normal;
            vertical-align: middle;
        }
        table.grid tr > :first-child { border-left: 0; }
        table.grid tr > :last-child  { border-right: 0; }

        table.grid thead tr:first-child th { border-top: 0; height: 3.76mm; }
        table.grid thead tr:last-child th  { height: 3.76mm; }
        table.grid thead tr:first-child { height: 3.76mm; }
        table.grid thead tr:last-child  { height: 3.76mm; }
        table.grid thead th { text-align: center; line-height: 1; }
        table.grid thead th.big { font-size: 9pt; }
        table.grid thead th.grp { font-size: 7.1pt; }
        table.grid thead th.sub { font-size: 5.3pt; }
        table.grid thead th.sub:nth-child(1), table.grid thead th.grp:nth-child(2) { border-left-width: 0.6pt; }

        table.grid tbody tr { height: 5.23mm; }
        table.grid tbody td { height: 5.23mm; font-size: 7.2pt; line-height: 1; text-align: center; padding: 0 0.4mm; }
        table.grid tbody td.date { font-size: 7.7pt; text-align: left; padding: 0 0 0 1.3mm; }
        table.grid tbody td.rem { font-size: 6.2pt; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; text-align: center; }
        table.grid tbody td.holiday-stamp { font-weight: bold; letter-spacing: 0.3pt; }
        table.grid tbody td:nth-child(2) { border-left-width: 0.6pt; }
        table.grid tbody tr:first-child td { border-top-width: 0.5pt; }

        /* ---- certification block ---- */
        .cert { position: relative; height: 46.98mm; }
        .cert .txt { left: 6.9mm; top: 4.31mm; font-size: 7.1pt; line-height: 3.66mm; }
        .cert .line { height: 0; border-top: 1.5pt solid #000; }
        .cert .sig-line { left: 12.9mm; top: 21.37mm; width: 69.3mm; }
        .cert .inc-line { left: 13.3mm; top: 38.73mm; width: 69.2mm; }
        .cert .sig  { left: 46.2mm; top: 25.04mm; font-size: 6.8pt; font-weight: bold; }
        .cert .ver  { left: 44.9mm; top: 30.33mm; font-size: 5.4pt; }
        .cert .inc  { left: 46.5mm; top: 42.34mm; font-size: 6.8pt; font-weight: bold; }

        /* ---- screen-only helper ---- */
        .no-print { margin: 0; padding: 6px 0; text-align: center; background: #f3f3f3; font: 13px Arial, sans-serif; }
        @media print { .no-print { display: none; } }
    </style>
</head>
<body>

@if (! $isPdf)
<div class="no-print"><button onclick="window.print()">Print DTR</button></div>
@endif

@foreach ($sheets as $sheet)
@php
    $month   = \Carbon\Carbon::parse($sheet['month'] ?? now())->startOfMonth();
    $name    = $sheet['name'] ?? '';
    $office  = $sheet['office'] ?? $defaultOffice;
    $address = $sheet['address'] ?? $defaultAddress;
    $hours   = $sheet['hours'] ?? ['regular' => '', 'saturday' => ''];
    $records = $sheet['records'] ?? [];
    $copies  = (int) ($sheet['copies'] ?? $defaultCopies);
    $range   = $fmt($month) . ' to ' . $fmt($month->copy()->endOfMonth());
@endphp
<div class="page">
<table class="sheet">
<tbody>
<tr>
@for ($copy = 1; $copy <= $copies; $copy++)
<td class="copy-cell{{ $copy > 1 ? ' with-gap' : '' }}">
<div class="copy">

<div class="agency">
    <div class="office">{{ $office }}</div>
    <div class="address">{{ $address }}</div>
</div>

<div class="dtr">

    {{-- Header --}}
    <div class="head">
        <div class="abs cy fno">Civil Service Form No. 48</div>
        <div class="abs cxy title">Daily Time Record</div>
        <div class="abs cxy name">{{ $name }}</div>
        <div class="abs rule"></div>
        <div class="abs cxy cap">Name</div>

        <div class="abs cy lbl month-l">For the month of</div>
        <div class="abs cy lbl month-v">{{ $range }}</div>

        <div class="abs cy lbl oh1">Official hours for</div>
        <div class="abs cy lbl oh2">arrival and departure</div>

        <div class="abs cy lbl rd">Regular days</div>
        <div class="abs cy lbl sat">Saturdays</div>
        <div class="abs hv hv1">{{ $hours['regular'] ?? '' }}</div>
        <div class="abs ul ul1"></div>
        <div class="abs hv hv2">{{ $hours['saturday'] ?? '' }}</div>
        <div class="abs ul ul2"></div>
    </div>

    {{-- Main table --}}
    <table class="grid">
        <colgroup>
            <col style="width:17.34%;">
            <col style="width:14.14%;">
            <col style="width:14.34%;">
            <col style="width:13.93%;">
            <col style="width:14.14%;">
            <col style="width:26.11%;">
        </colgroup>
        <thead>
            <tr>
                <th rowspan="2" class="big">Date</th>
                <th colspan="2" class="grp">AM</th>
                <th colspan="2" class="grp">PM</th>
                <th rowspan="2" class="big rem">Remarks</th>
            </tr>
            <tr>
                <th class="sub">ARRIVAL</th>
                <th class="sub">DEPARTURE</th>
                <th class="sub">ARRIVAL</th>
                <th class="sub">DEPARTURE</th>
            </tr>
        </thead>
        <tbody>
            @for ($day = 1; $day <= 31; $day++)
                @php
                    $date      = $day <= $month->daysInMonth ? $month->copy()->day($day) : null;
                    $r         = $date ? ($records[$day] ?? []) : [];
                    $label     = $date ? str_pad($day, 2, '0', STR_PAD_LEFT) . "\u{00A0}\u{00A0}" . $date->format('D') : '';
                    $remark    = $r['remarks'] ?? '';
                    $isHoliday = ($r['is_holiday'] ?? false) || strtoupper(trim((string) $remark)) === 'HOLIDAY';
                @endphp
                <tr>
                    <td class="date">{{ $label }}</td>
                    <td>{{ $r['am_in'] ?? '' }}</td>
                    <td>{{ $r['am_out'] ?? '' }}</td>
                    <td>{{ $r['pm_in'] ?? '' }}</td>
                    <td>{{ $r['pm_out'] ?? '' }}</td>
                    <td class="rem{{ $isHoliday ? ' holiday-stamp' : '' }}">{{ $remark }}</td>
                </tr>
            @endfor
        </tbody>
    </table>

    {{-- Certification --}}
    <div class="cert">
        <div class="abs txt"><b>I CERTIFY</b> on my honor that the above is true and correct report of<br>the work performed, record of which was made daily at the time of<br>arrival at and from department from office</div>

        <div class="abs line sig-line"></div>
        <div class="abs cxy sig">SIGNATURE</div>
        <div class="abs cxy ver">VERIFIED as to the prescribed office hours</div>
        <div class="abs line inc-line"></div>
        <div class="abs cxy inc">INCHARGE</div>
    </div>

</div>{{-- /.dtr --}}

</div>{{-- /.copy --}}
</td>
@endfor
</tr>
</tbody>
</table>{{-- /.sheet --}}
</div>{{-- /.page --}}
@endforeach

</body>
</html>