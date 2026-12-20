<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('attendance_scan_photos', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('attendance_scan_id')
                ->unique()
                ->constrained('attendance_scans')
                ->cascadeOnDelete();
            $table->string('photo_path', 255)->nullable();
            $table->string('status', 20)->default('missing')->index();
            $table->timestamp('captured_at')->nullable();
            $table->timestamp('verified_at')->nullable()->index();
            $table->foreignId('verified_by')
                ->nullable()
                ->constrained('users')
                ->nullOnDelete();
            $table->boolean('flagged_for_review')->default(false)->index();
            $table->string('review_note', 500)->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('attendance_scan_photos');
    }
};
