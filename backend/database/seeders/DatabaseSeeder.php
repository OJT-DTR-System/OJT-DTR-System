<?php

declare(strict_types=1);

namespace Database\Seeders;

use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    use WithoutModelEvents;

    /**
     * Seed baseline production-safe records (admin account, DSWD offices, default schedule).
     */
    public function run(): void
    {
        $this->call([
            AdminSeeder::class,
            OfficeSeeder::class,
            ScheduleSeeder::class,
        ]);
    }
}
