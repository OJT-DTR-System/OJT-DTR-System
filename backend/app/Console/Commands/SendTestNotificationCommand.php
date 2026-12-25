<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Enums\AccountStatus;
use App\Enums\UserRole;
use App\Models\User;
use App\Notifications\SystemNotification;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Notification;

class SendTestNotificationCommand extends Command
{
    protected $signature = 'notifications:test
        {role=admin : Target role (admin or intern)}
        {--type= : Notification type (defaults to new_registration for admin, correction_request_reviewed for intern)}
        {--count=1 : Number of notifications to send (use 2+ to test grouped toasts)}
        {--email= : Target a specific user email instead of all active users of that role}';

    protected $description = 'Send sample database notifications in local/testing environments to verify the bell popover and toast UI.';

    /** @var array<string, list<string>> */
    private const ALLOWED_TYPES = [
        'admin' => [
            'new_registration',
            'attendance_flagged',
            'correction_request_submitted',
            'leave_request_submitted',
        ],
        'intern' => [
            'correction_request_reviewed',
            'leave_request_reviewed',
            'attendance_updated_by_admin',
            'qr_status_changed',
        ],
    ];

    public function handle(): int
    {
        // Guard against accidental execution in production environments.
        if (! app()->environment(['local', 'testing'])) {
            $this->error('notifications:test can only run in local or testing environments.');

            return self::FAILURE;
        }

        $role = strtolower((string) $this->argument('role'));
        if (! in_array($role, ['admin', 'intern'], true)) {
            $this->error('Role must be "admin" or "intern".');

            return self::FAILURE;
        }

        $defaultType = $role === 'admin' ? 'new_registration' : 'correction_request_reviewed';
        $type = (string) ($this->option('type') ?: $defaultType);

        if (! in_array($type, self::ALLOWED_TYPES[$role], true)) {
            $allowed = implode(', ', self::ALLOWED_TYPES[$role]);
            $this->error("Invalid --type \"{$type}\" for {$role}. Allowed: {$allowed}");

            return self::FAILURE;
        }

        $count = max(1, min((int) $this->option('count'), 10));
        $email = $this->option('email');

        // Resolve active target users for the requested role (or a specific email).
        $query = User::query()
            ->where('role', $role === 'admin' ? UserRole::Admin : UserRole::Intern)
            ->where('account_status', AccountStatus::Active);

        if (is_string($email) && trim($email) !== '') {
            $query->where('email', trim($email));
        }

        $recipients = $query->get();

        if ($recipients->isEmpty()) {
            $this->error("No active {$role} user found to notify.");

            return self::FAILURE;
        }

        $nowManila = CarbonImmutable::now('Asia/Manila');

        for ($i = 1; $i <= $count; $i++) {
            $payload = $this->buildSamplePayload($type, $i, $nowManila);
            Notification::send($recipients, new SystemNotification($type, $payload));
        }

        $emails = $recipients->pluck('email')->implode(', ');
        $this->info("Sent {$count} \"{$type}\" notification(s) to {$role}: {$emails}");
        $this->line('Switch focus back to the browser tab (or wait up to 15s) to see the bell badge and toast.');

        return self::SUCCESS;
    }

    /**
     * Build a realistic sample payload matching production notification shapes.
     *
     * @return array<string, mixed>
     */
    private function buildSamplePayload(string $type, int $index, CarbonImmutable $nowManila): array
    {
        $today = $nowManila->toDateString();
        $time = $nowManila->format('g:i A');
        $suffix = $index > 1 ? " #{$index}" : '';

        return match ($type) {
            'new_registration' => [
                'user_id' => 9000 + $index,
                'intern_name' => "Juan Dela Cruz{$suffix}",
                'email' => "juan.demo{$index}@example.com",
                'school' => 'University of Mindanao',
                'office_name' => 'ICTMS',
                'submitted_at' => $nowManila->toIso8601String(),
            ],
            'attendance_flagged' => [
                'intern_profile_id' => 100 + $index,
                'intern_name' => "Maria Clara{$suffix}",
                'intern_code' => sprintf('OJT-%s-%04d', $nowManila->year, $index),
                'work_date' => $today,
                'scan_type' => 'morning_out',
                'recorded_time' => $time,
                'reason' => 'Early lunch-out scan flagged for review',
            ],
            'correction_request_submitted' => [
                'request_id' => 500 + $index,
                'reference_number' => sprintf('CR-%s-%04d', $nowManila->year, 500 + $index),
                'intern_profile_id' => 100 + $index,
                'intern_name' => "Jose Rizal{$suffix}",
                'intern_code' => sprintf('OJT-%s-%04d', $nowManila->year, $index),
                'work_date' => $today,
                'scan_type' => 'morning_in',
                'request_type' => 'add',
                'reason' => 'Forgot to scan ID at kiosk',
            ],
            'leave_request_submitted' => [
                'request_id' => 600 + $index,
                'intern_profile_id' => 100 + $index,
                'intern_name' => "Ana Reyes{$suffix}",
                'intern_code' => sprintf('OJT-%s-%04d', $nowManila->year, $index),
                'leave_date' => $today,
                'leave_type' => 'sick_leave',
                'reason' => 'Medical check-up with doctor note',
            ],
            'correction_request_reviewed' => [
                'request_id' => 500 + $index,
                'reference_number' => sprintf('CR-%s-%04d', $nowManila->year, 500 + $index),
                'decision' => $index % 2 === 1 ? 'approved' : 'rejected',
                'work_date' => $today,
                'scan_type' => 'morning_in',
                'admin_notes' => $index % 2 === 1 ? 'Verified against logbook.' : 'Time did not match logbook.',
            ],
            'leave_request_reviewed' => [
                'request_id' => 600 + $index,
                'decision' => $index % 2 === 1 ? 'approved' : 'rejected',
                'leave_date' => $today,
                'leave_type' => 'sick_leave',
                'review_notes' => $index % 2 === 1 ? 'Excused absence noted.' : 'Please attach medical certificate.',
            ],
            'attendance_updated_by_admin' => [
                'attendance_day_id' => 700 + $index,
                'work_date' => $today,
                'scan_type' => 'afternoon_out',
                'action' => 'manual_added',
                'recorded_time' => $time,
                'reason' => 'Manual entry from physical logbook',
            ],
            'qr_status_changed' => [
                'qr_code_id' => 800 + $index,
                'action' => $index % 2 === 1 ? 'replaced' : 'revoked',
                'reason' => 'Damaged ID card replaced by admin',
            ],
            default => [],
        };
    }
}
