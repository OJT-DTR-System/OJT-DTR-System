<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('attendance_correction_requests', function (Blueprint $table): void {
            $table->string('request_type', 15)->default('change')->after('scan_type');
            $table->time('current_recorded_time')->nullable()->after('request_type');
            $table->time('requested_time')->nullable()->change();
        });
    }

    public function down(): void
    {
        Schema::table('attendance_correction_requests', function (Blueprint $table): void {
            $table->dropColumn(['request_type', 'current_recorded_time']);
            $table->time('requested_time')->nullable(false)->change();
        });
    }
};
