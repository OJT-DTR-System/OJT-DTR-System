<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Enums\UserRole;
use App\Models\User;
use App\Models\WorkSchedule;
use Illuminate\Database\Seeder;
use RuntimeException;

class ScheduleSeeder extends Seeder
{
    public function run(): void
    {
        $admin = User::query()
            ->where('role', UserRole::Admin)
            ->orderBy('id')
            ->first();

        if ($admin === null) {
            throw new RuntimeException(
                'Run AdminSeeder before ScheduleSeeder so the initial schedule has a valid created_by admin.'
            );
        }

        // Initial example schedule (compressed workweek default per D4: Mon-Thu, 10h/day; admin-configurable).
        $exists = WorkSchedule::query()
            ->where('name', 'Default Compressed Workweek (Example)')
            ->whereDate('effective_from', '2026-01-01')
            ->exists();

        if ($exists) {
            return;
        }

        WorkSchedule::create([
            'name' => 'Default Compressed Workweek (Example)',
            'effective_from' => '2026-01-01',
            'working_days' => '1,2,3,4',
            'morning_in_opens' => '07:00:00',
            'morning_in_late_after' => '08:00:00',
            'morning_out_opens' => '12:00:00',
            'morning_out_closes' => '12:20:00',
            'afternoon_in_opens' => '12:45:00',
            'afternoon_start' => '13:00:00',
            'afternoon_in_late_after' => '13:15:00',
            'afternoon_out_opens' => '18:00:00',
            'day_closes' => '19:00:00',
            'grace_minutes' => 0,
            'min_scan_gap_minutes' => 10,
            'required_minutes_per_day' => 600,
            'max_minutes_per_day' => 600,
            'created_by' => $admin->id,
        ]);
    }
}
