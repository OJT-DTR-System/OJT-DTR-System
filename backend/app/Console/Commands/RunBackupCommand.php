<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Enums\BackupTrigger;
use App\Services\Backup\BackupService;
use Illuminate\Console\Command;

class RunBackupCommand extends Command
{
    protected $signature = 'dtr:backup {--trigger=scheduled : Trigger source (scheduled or manual)}';

    protected $description = 'Create a zipped database backup in storage/db-backups and keep at most the newest 5 files.';

    public function handle(BackupService $backupService): int
    {
        $triggerOption = (string) $this->option('trigger');
        $trigger = BackupTrigger::tryFrom($triggerOption);

        if ($trigger === null) {
            $this->error("Invalid --trigger value '{$triggerOption}'. Expected 'scheduled' or 'manual'.");

            return self::FAILURE;
        }

        $result = $backupService->createBackup($trigger);
        $sizeKb = number_format(((int) $result['size_bytes']) / 1024, 1);

        $this->info(sprintf(
            'Backup created: %s (%s KB) [%s].',
            (string) $result['filename'],
            $sizeKb,
            $trigger->label(),
        ));

        /** @var list<string> $pruned */
        $pruned = (array) ($result['pruned_files'] ?? []);
        if ($pruned !== []) {
            $this->line('Pruned oldest backup(s): '.implode(', ', $pruned));
        }

        return self::SUCCESS;
    }
}
