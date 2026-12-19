<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('attendance_correction_requests', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('intern_profile_id')->constrained('intern_profiles')->cascadeOnDelete();
            $table->date('work_date');
            $table->string('scan_type', 20);
            $table->time('requested_time');
            $table->text('reason');
            $table->string('status', 20)->default('pending')->index();
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('reviewed_at')->nullable();
            $table->text('admin_notes')->nullable();
            $table->foreignId('applied_attendance_day_id')->nullable()->constrained('attendance_days')->nullOnDelete();
            $table->timestamps();

            $table->index(
                ['intern_profile_id', 'work_date', 'scan_type', 'status'],
                'idx_corr_req_intern_date_session_status',
            );
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('attendance_correction_requests');
    }
};
