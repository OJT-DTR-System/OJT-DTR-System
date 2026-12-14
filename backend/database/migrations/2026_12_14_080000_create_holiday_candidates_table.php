<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('holiday_candidates', function (Blueprint $table): void {
            $table->id();
            $table->date('holiday_date')->index();
            $table->string('name', 160);
            $table->string('suggested_type', 40);
            $table->string('source', 40)->default('nager_date');
            $table->string('source_ref', 255)->nullable();
            $table->timestamp('detected_at');
            $table->string('status', 20)->default('pending')->index();
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamp('reviewed_at')->nullable();
            $table->foreignId('holiday_id')->nullable()->constrained('holidays')->nullOnDelete();
            $table->timestamps();

            $table->unique(['holiday_date', 'name', 'source']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('holiday_candidates');
    }
};
