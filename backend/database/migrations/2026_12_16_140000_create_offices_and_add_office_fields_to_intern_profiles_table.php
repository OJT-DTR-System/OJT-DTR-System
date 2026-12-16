<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        /* Create admin-managed offices table for DSWD Region 10 offices/divisions */
        Schema::create('offices', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 255)->unique();
            $table->boolean('is_active')->default(true)->index();
            $table->timestamps();
        });

        /* Link intern profiles to an assigned office and optional admin-entered section/unit */
        Schema::table('intern_profiles', function (Blueprint $table): void {
            $table->foreignId('office_id')
                ->nullable()
                ->after('course')
                ->constrained('offices')
                ->restrictOnDelete();
            $table->string('section_unit', 255)
                ->nullable()
                ->after('office_id');
        });
    }

    public function down(): void
    {
        Schema::table('intern_profiles', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('office_id');
            $table->dropColumn('section_unit');
        });

        Schema::dropIfExists('offices');
    }
};
