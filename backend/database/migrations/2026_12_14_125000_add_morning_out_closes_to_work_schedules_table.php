<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Close AM Time Out before lunch so lunch-hour scans are rejected instead of credited as morning work.
        Schema::table('work_schedules', function (Blueprint $table): void {
            $table->time('morning_out_closes')->default('12:20:00')->after('morning_out_opens');
        });
    }

    public function down(): void
    {
        Schema::table('work_schedules', function (Blueprint $table): void {
            $table->dropColumn('morning_out_closes');
        });
    }
};
