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
        Schema::table('attendance_correction_requests', function (Blueprint $table): void {
            $table->string('reference_number', 30)->nullable()->unique()->after('id');
        });

        // Backfill deterministic reference numbers for any pre-existing correction requests.
        DB::table('attendance_correction_requests')
            ->select(['id', 'created_at'])
            ->orderBy('id')
            ->chunkById(100, function ($rows): void {
                foreach ($rows as $row) {
                    $year = $row->created_at
                        ? substr((string) $row->created_at, 0, 4)
                        : date('Y');
                    $ref = sprintf('CR-%s-%04d', $year, (int) $row->id);
                    DB::table('attendance_correction_requests')
                        ->where('id', $row->id)
                        ->update(['reference_number' => $ref]);
                }
            });
    }

    public function down(): void
    {
        Schema::table('attendance_correction_requests', function (Blueprint $table): void {
            $table->dropUnique(['reference_number']);
            $table->dropColumn('reference_number');
        });
    }
};
