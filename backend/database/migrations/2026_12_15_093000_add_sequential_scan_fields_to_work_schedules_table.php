<?php

declare(strict_types=1);

use App\Models\AttendanceDay;
use App\Models\InternProfile;
use App\Services\Attendance\DaySummaryService;
use App\Services\Hours\OjtProgressService;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Add afternoon credit start (13:00) and In->Out double-scan gap (10 min) to work schedules.
        Schema::table('work_schedules', function (Blueprint $table): void {
            $table->time('afternoon_start')->default('13:00:00')->after('afternoon_in_opens');
            $table->unsignedInteger('min_scan_gap_minutes')->default(10)->after('grace_minutes');
        });

        // Update the default seeded schedule's afternoon_in_opens to 12:45 if still at legacy 12:55.
        DB::table('work_schedules')
            ->where('afternoon_in_opens', '12:55:00')
            ->update(['afternoon_in_opens' => '12:45:00']);

        // Recalculate existing attendance days and intern OJT progress under the credited-time rules.
        $daySummaryService = app(DaySummaryService::class);
        $ojtProgressService = app(OjtProgressService::class);
        $affectedInternIds = [];

        AttendanceDay::query()
            ->with(['scans' => fn ($query) => $query->orderBy('id'), 'workSchedule'])
            ->chunkById(200, function ($days) use ($daySummaryService, &$affectedInternIds): void {
                foreach ($days as $day) {
                    if ($day->workSchedule === null) {
                        continue;
                    }

                    $daySummaryService->recalculate($day);
                    $affectedInternIds[$day->intern_profile_id] = true;
                }
            });

        if ($affectedInternIds !== []) {
            InternProfile::query()
                ->whereIn('id', array_keys($affectedInternIds))
                ->chunkById(200, function ($interns) use ($ojtProgressService): void {
                    foreach ($interns as $intern) {
                        $ojtProgressService->recalculate($intern);
                    }
                });
        }
    }

    public function down(): void
    {
        Schema::table('work_schedules', function (Blueprint $table): void {
            $table->dropColumn(['afternoon_start', 'min_scan_gap_minutes']);
        });
    }
};
