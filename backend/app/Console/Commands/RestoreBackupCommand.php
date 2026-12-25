<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Services\Backup\BackupService;
use Illuminate\Console\Command;

class RestoreBackupCommand extends Command
{
    protected $signature = 'dtr:backup-restore
        {source : Backup filename in storage/db-backups or full path to a .zip archive}
        {--force : Skip interactive confirmation prompt}
        {--no-snapshot : Skip creating a pre-restore safety backup}';

    protected $description = 'Restore the DSWD OJT DTR database from a backup ZIP archive (CLI disaster recovery).';

    public function handle(BackupService $backupService): int
    {
        $source = trim((string) $this->argument('source'));
        $zipPath = is_file($source)
            ? $source
            : $backupService->backupDirectory().DIRECTORY_SEPARATOR.basename($source);

        if (! is_file($zipPath)) {
            $this->error("Backup archive not found: {$source}");

            return self::FAILURE;
        }

        if (! (bool) $this->option('force')) {
            $confirmed = $this->confirm(
                "This will overwrite the current database using '{$zipPath}'. Continue?",
                false,
            );

            if (! $confirmed) {
                $this->warn('Restore cancelled.');

                return self::SUCCESS;
            }
        }

        $result = $backupService->restoreFromZip(
            zipPath: $zipPath,
            createSafetyBackup: ! (bool) $this->option('no-snapshot'),
        );

        if ($result['safety_backup'] !== null) {
            $this->line("Pre-restore safety backup saved: {$result['safety_backup']}");
        }

        $this->info("Database restored successfully from {$result['restored_from']}.");

        return self::SUCCESS;
    }
}
