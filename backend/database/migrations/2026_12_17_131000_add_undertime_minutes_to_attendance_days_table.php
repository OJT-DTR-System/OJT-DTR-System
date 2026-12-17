<?php

declare(strict_types=1);

use App\Models\AttendanceDay;
use App\Services\Attendance\DaySummaryService;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Add undertime_minutes to attendance_days and backfill existing daily summaries.
     */
    public function up(): void
    {
        Schema::table('attendance_days', function (Blueprint $table): void {
            $table->unsignedInteger('undertime_minutes')->default(0)->after('rendered_minutes');
        });

        // Recalculate existing AttendanceDay rows so past full-day records under required hours reflect Undertime/Half Day.
        $summaryService = app(DaySummaryService::class);
        AttendanceDay::query()
            ->with(['scans' => fn ($query) => $query->orderBy('id'), 'workSchedule'])
            ->chunkById(100, function ($days) use ($summaryService): void {
                foreach ($days as $day) {
                    $summaryService->recalculate($day);
                }
            });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('attendance_days', function (Blueprint $table): void {
            $table->dropColumn('undertime_minutes');
        });
    }
};
