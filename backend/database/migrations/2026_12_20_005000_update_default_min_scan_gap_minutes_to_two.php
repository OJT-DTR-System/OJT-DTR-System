<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Align default scan gap with approved 2-minute policy and update schedules still using the old 10-minute default.
        Schema::table('work_schedules', function (Blueprint $table): void {
            $table->unsignedInteger('min_scan_gap_minutes')->default(2)->change();
        });

        DB::table('work_schedules')
            ->where('min_scan_gap_minutes', 10)
            ->update(['min_scan_gap_minutes' => 2]);
    }

    public function down(): void
    {
        Schema::table('work_schedules', function (Blueprint $table): void {
            $table->unsignedInteger('min_scan_gap_minutes')->default(10)->change();
        });
    }
};
