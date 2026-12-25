<?php

declare(strict_types=1);

namespace App\Services\Backup;

use App\Enums\BackupTrigger;
use App\Models\User;
use App\Services\AuditLogger;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Throwable;
use ZipArchive;

class BackupService
{
    /**
     * Strict backup archive filename allowlist (prevents path traversal and ignores non-backup files).
     */
    public const FILENAME_PATTERN = '/^ojt-dtr-db-(\d{8})-(\d{6})-(scheduled|manual)(?:-(\d{1,3}))?\.zip$/';

    public function __construct(
        private readonly DatabaseDumpService $dumpService,
        private readonly AuditLogger $auditLogger,
    ) {}

    /**
     * Return the configured private backup directory, creating it if needed.
     */
    public function backupDirectory(): string
    {
        $directory = (string) config('backup.path', storage_path('db-backups'));

        if (! is_dir($directory) && ! @mkdir($directory, 0750, true) && ! is_dir($directory)) {
            throw new RuntimeException("Unable to create backup directory: {$directory}");
        }

        return $directory;
    }

    /**
     * Return the configured maximum number of stored backup archives (at least 1).
     */
    public function maxBackups(): int
    {
        return max(1, (int) config('backup.max_files', 5));
    }

    /**
     * Create a verified zipped SQL backup atomically, enforce max-5 retention, and audit-log admin triggers.
     *
     * @return array<string, mixed>
     */
    public function createBackup(
        BackupTrigger $trigger,
        ?User $admin = null,
        ?string $ipAddress = null,
    ): array {
        return $this->withLock(function () use ($trigger, $admin, $ipAddress): array {
            $backupDir = $this->backupDirectory();
            $tmpDir = $backupDir.DIRECTORY_SEPARATOR.'.tmp';

            if (! is_dir($tmpDir) && ! @mkdir($tmpDir, 0750, true) && ! is_dir($tmpDir)) {
                throw new RuntimeException("Unable to create backup staging directory: {$tmpDir}");
            }

            $nowManila = CarbonImmutable::now('Asia/Manila');
            $nowUtc = $nowManila->setTimezone('UTC');
            $filename = $this->generateUniqueFilename($backupDir, $nowManila, $trigger);
            $stem = pathinfo($filename, PATHINFO_FILENAME);

            $tmpSqlPath = $tmpDir.DIRECTORY_SEPARATOR.$stem.'.sql.tmp';
            $tmpZipPath = $tmpDir.DIRECTORY_SEPARATOR.$filename.'.tmp';
            $finalZipPath = $backupDir.DIRECTORY_SEPARATOR.$filename;

            try {
                // Step 1: Dump database to temporary SQL file.
                $dumpInfo = $this->dumpService->dumpToFile($tmpSqlPath);
                $sqlSha256 = hash_file('sha256', $tmpSqlPath);
                $sqlSize = filesize($tmpSqlPath);

                if ($sqlSha256 === false || $sqlSize === false || $sqlSize === 0) {
                    throw new RuntimeException('Failed to hash or read generated SQL dump.');
                }

                // Step 2: Build manifest metadata embedded inside the ZIP.
                $manifest = [
                    'filename' => $filename,
                    'trigger' => $trigger->value,
                    'created_at_utc' => $nowUtc->toIso8601String(),
                    'created_at_manila' => $nowManila->toIso8601String(),
                    'connection' => $dumpInfo['connection'],
                    'database' => $dumpInfo['database'],
                    'sql_sha256' => $sqlSha256,
                    'sql_size_bytes' => $sqlSize,
                    'latest_migration' => $this->latestMigrationName(),
                    'app_name' => (string) config('app.name', 'DSWD OJT DTR'),
                ];

                // Step 3: Package database.sql + manifest.json into a temporary ZIP.
                $zip = new ZipArchive;
                $opened = $zip->open($tmpZipPath, ZipArchive::CREATE | ZipArchive::OVERWRITE);
                if ($opened !== true) {
                    throw new RuntimeException("Unable to create backup ZIP archive (code {$opened}).");
                }

                try {
                    $zip->addFile($tmpSqlPath, 'database.sql');
                    $zip->addFromString(
                        'manifest.json',
                        (string) json_encode($manifest, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR),
                    );
                } finally {
                    $zip->close();
                }

                // Step 4: Verify ZIP integrity before moving into place atomically.
                $this->verifyZipIntegrity($tmpZipPath);

                if (! @rename($tmpZipPath, $finalZipPath)) {
                    throw new RuntimeException("Unable to finalize backup archive: {$filename}");
                }
            } finally {
                if (is_file($tmpSqlPath)) {
                    @unlink($tmpSqlPath);
                }
                if (is_file($tmpZipPath)) {
                    @unlink($tmpZipPath);
                }
            }

            // Step 5: Prune oldest backups beyond max_files only after the new archive is verified.
            $prunedFiles = $this->pruneExcessBackupsUnlocked();
            $item = $this->buildBackupItem($finalZipPath, $filename);
            $item['pruned_files'] = $prunedFiles;

            if ($admin !== null) {
                $this->auditLogger->log(
                    actor: $admin,
                    action: 'backup.created',
                    subject: $admin,
                    oldValues: null,
                    newValues: [
                        'filename' => $filename,
                        'trigger' => $trigger->value,
                        'size_bytes' => $item['size_bytes'],
                        'pruned_count' => count($prunedFiles),
                    ],
                    reason: null,
                    ipAddress: $ipAddress,
                );
            }

            return $item;
        });
    }

    /**
     * List all stored backup ZIPs newest-first along with storage and schedule metadata.
     *
     * @return array{backups: list<array<string, mixed>>, meta: array<string, mixed>}
     */
    public function listBackups(): array
    {
        $entries = $this->scanSortedBackups();
        $backups = array_map(
            fn (array $entry): array => $this->buildBackupItem($entry['path'], $entry['filename']),
            $entries,
        );

        $totalSize = array_reduce(
            $backups,
            static fn (int $carry, array $item): int => $carry + (int) $item['size_bytes'],
            0,
        );

        return [
            'backups' => $backups,
            'meta' => [
                'total_count' => count($backups),
                'max_backups' => $this->maxBackups(),
                'total_size_bytes' => $totalSize,
                'schedule_time' => (string) config('backup.schedule_time', '17:15'),
                'schedule_timezone' => 'Asia/Manila',
                'last_backup_at' => $backups[0]['created_at_manila'] ?? null,
            ],
        ];
    }

    /**
     * Validate a requested backup filename, audit-log the download, and return a private ZIP file response.
     */
    public function resolveDownload(string $filename, User $admin, ?string $ipAddress = null): BinaryFileResponse
    {
        if (preg_match(self::FILENAME_PATTERN, $filename) !== 1) {
            throw new NotFoundHttpException('Backup archive not found.');
        }

        $backupDir = $this->backupDirectory();
        $resolvedDir = realpath($backupDir);
        $fullPath = $backupDir.DIRECTORY_SEPARATOR.$filename;
        $resolvedFile = realpath($fullPath);

        if (
            $resolvedDir === false
            || $resolvedFile === false
            || ! is_file($resolvedFile)
            || ! str_starts_with($resolvedFile, $resolvedDir.DIRECTORY_SEPARATOR)
        ) {
            throw new NotFoundHttpException('Backup archive not found.');
        }

        $sizeBytes = (int) (filesize($resolvedFile) ?: 0);

        $this->auditLogger->log(
            actor: $admin,
            action: 'backup.downloaded',
            subject: $admin,
            oldValues: null,
            newValues: [
                'filename' => $filename,
                'size_bytes' => $sizeBytes,
            ],
            reason: null,
            ipAddress: $ipAddress,
        );

        return response()->download($resolvedFile, $filename, [
            'Content-Type' => 'application/zip',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    /**
     * Restore a database from a backup ZIP archive (CLI disaster recovery).
     *
     * @return array{restored_from: string, safety_backup: string|null}
     */
    public function restoreFromZip(string $zipPath, bool $createSafetyBackup = true): array
    {
        if (! is_file($zipPath) || ! is_readable($zipPath)) {
            throw new RuntimeException("Backup archive not found or unreadable: {$zipPath}");
        }

        $this->verifyZipIntegrity($zipPath);

        $tmpDir = $this->backupDirectory().DIRECTORY_SEPARATOR.'.tmp';
        if (! is_dir($tmpDir) && ! @mkdir($tmpDir, 0750, true) && ! is_dir($tmpDir)) {
            throw new RuntimeException("Unable to create restore staging directory: {$tmpDir}");
        }

        $tmpSqlPath = $tmpDir.DIRECTORY_SEPARATOR.'restore-'.uniqid('', true).'.sql.tmp';

        // Stage database.sql BEFORE taking the safety backup so max-5 pruning cannot delete the target ZIP.
        $zip = new ZipArchive;
        $opened = $zip->open($zipPath, ZipArchive::CHECKCONS);
        if ($opened !== true) {
            throw new RuntimeException("Unable to open backup ZIP for restore (code {$opened}).");
        }

        try {
            $stream = $zip->getStream('database.sql');
            if ($stream === false) {
                throw new RuntimeException('Backup ZIP does not contain database.sql.');
            }

            $out = fopen($tmpSqlPath, 'wb');
            if ($out === false) {
                fclose($stream);
                throw new RuntimeException("Unable to write temporary restore SQL: {$tmpSqlPath}");
            }

            try {
                stream_copy_to_stream($stream, $out);
            } finally {
                fclose($stream);
                fclose($out);
            }
        } catch (Throwable $e) {
            if (is_file($tmpSqlPath)) {
                @unlink($tmpSqlPath);
            }
            throw $e;
        } finally {
            $zip->close();
        }

        try {
            $safetyBackupFilename = null;
            if ($createSafetyBackup) {
                $safety = $this->createBackup(BackupTrigger::Manual);
                $safetyBackupFilename = (string) $safety['filename'];
            }

            $this->withLock(function () use ($tmpSqlPath): void {
                $this->dumpService->restoreFromFile($tmpSqlPath);
            });

            return [
                'restored_from' => basename($zipPath),
                'safety_backup' => $safetyBackupFilename,
            ];
        } finally {
            if (is_file($tmpSqlPath)) {
                @unlink($tmpSqlPath);
            }
        }
    }

    /**
     * Delete oldest stored backup archives beyond maxBackups() and sweep stale temporary files.
     *
     * @return list<string>
     */
    private function pruneExcessBackupsUnlocked(): array
    {
        $entries = $this->scanSortedBackups();
        $max = $this->maxBackups();
        $deleted = [];

        foreach (array_slice($entries, $max) as $excess) {
            if (@unlink($excess['path'])) {
                $deleted[] = $excess['filename'];
            }
        }

        // Remove stale staging files older than 1 hour left by crashed runs.
        $tmpDir = $this->backupDirectory().DIRECTORY_SEPARATOR.'.tmp';
        if (is_dir($tmpDir)) {
            $cutoff = time() - 3600;
            $items = scandir($tmpDir) ?: [];
            foreach ($items as $item) {
                if ($item === '.' || $item === '..') {
                    continue;
                }
                $path = $tmpDir.DIRECTORY_SEPARATOR.$item;
                if (is_file($path) && (filemtime($path) ?: 0) < $cutoff) {
                    @unlink($path);
                }
            }
        }

        return $deleted;
    }

    /**
     * Scan the backup directory for valid backup ZIP files sorted newest-first.
     *
     * @return list<array{filename: string, path: string, sort_key: string, mtime: int}>
     */
    private function scanSortedBackups(): array
    {
        $backupDir = $this->backupDirectory();
        $files = scandir($backupDir) ?: [];
        $entries = [];

        foreach ($files as $file) {
            if (preg_match(self::FILENAME_PATTERN, $file, $matches) !== 1) {
                continue;
            }

            $fullPath = $backupDir.DIRECTORY_SEPARATOR.$file;
            if (! is_file($fullPath)) {
                continue;
            }

            $counter = isset($matches[4]) && $matches[4] !== '' ? (int) $matches[4] : 1;
            $sortKey = sprintf('%s-%s-%04d', $matches[1], $matches[2], $counter);

            $entries[] = [
                'filename' => $file,
                'path' => $fullPath,
                'sort_key' => $sortKey,
                'mtime' => (int) (filemtime($fullPath) ?: 0),
            ];
        }

        usort($entries, static function (array $a, array $b): int {
            $cmp = strcmp($b['sort_key'], $a['sort_key']);

            return $cmp !== 0 ? $cmp : ($b['mtime'] <=> $a['mtime']);
        });

        return $entries;
    }

    /**
     * Build a normalized backup metadata array from a stored ZIP file.
     *
     * @return array<string, mixed>
     */
    private function buildBackupItem(string $fullPath, string $filename): array
    {
        preg_match(self::FILENAME_PATTERN, $filename, $matches);
        $datePart = $matches[1] ?? '';
        $timePart = $matches[2] ?? '';
        $triggerValue = $matches[3] ?? BackupTrigger::Manual->value;
        $trigger = BackupTrigger::tryFrom($triggerValue) ?? BackupTrigger::Manual;

        $createdManila = CarbonImmutable::createFromFormat('YmdHis', $datePart.$timePart, 'Asia/Manila');
        if ($createdManila === false) {
            $createdManila = CarbonImmutable::createFromTimestamp((int) (filemtime($fullPath) ?: time()), 'Asia/Manila');
        }

        return [
            'filename' => $filename,
            'trigger' => $trigger->value,
            'trigger_label' => $trigger->label(),
            'size_bytes' => (int) (filesize($fullPath) ?: 0),
            'created_at' => $createdManila->setTimezone('UTC')->toIso8601String(),
            'created_at_manila' => $createdManila->toIso8601String(),
        ];
    }

    /**
     * Generate a unique backup filename in Asia/Manila time, appending a numeric suffix on same-second collisions.
     */
    private function generateUniqueFilename(string $backupDir, CarbonImmutable $nowManila, BackupTrigger $trigger): string
    {
        $base = sprintf('ojt-dtr-db-%s-%s', $nowManila->format('Ymd-His'), $trigger->value);
        $candidate = "{$base}.zip";
        $counter = 2;

        while (file_exists($backupDir.DIRECTORY_SEPARATOR.$candidate)) {
            $candidate = "{$base}-{$counter}.zip";
            $counter++;
        }

        return $candidate;
    }

    /**
     * Verify a ZIP archive passes ZipArchive consistency checks and contains database.sql.
     */
    private function verifyZipIntegrity(string $zipPath): void
    {
        if (! is_file($zipPath) || (filesize($zipPath) ?: 0) === 0) {
            throw new RuntimeException('Backup ZIP archive is missing or empty.');
        }

        $zip = new ZipArchive;
        $result = $zip->open($zipPath, ZipArchive::CHECKCONS);
        if ($result !== true) {
            throw new RuntimeException("Backup ZIP integrity check failed (code {$result}).");
        }

        $hasSql = $zip->locateName('database.sql') !== false;
        $zip->close();

        if (! $hasSql) {
            throw new RuntimeException('Backup ZIP is missing required database.sql entry.');
        }
    }

    /**
     * Query the latest applied migration name for manifest diagnostics (returns null if unavailable).
     */
    private function latestMigrationName(): ?string
    {
        try {
            $latest = DB::table('migrations')->orderByDesc('id')->value('migration');

            return is_string($latest) ? $latest : null;
        } catch (Throwable) {
            return null;
        }
    }

    /**
     * Execute a backup or restore operation under an exclusive OS file lock (survives DB drops).
     *
     * @template T
     *
     * @param  callable(): T  $callback
     * @return T
     */
    private function withLock(callable $callback): mixed
    {
        $lockPath = $this->backupDirectory().DIRECTORY_SEPARATOR.'.operation.lock';
        $handle = fopen($lockPath, 'c+');
        if ($handle === false) {
            throw new RuntimeException("Unable to open backup lock file: {$lockPath}");
        }

        try {
            if (! flock($handle, LOCK_EX)) {
                throw new RuntimeException('Unable to acquire exclusive backup lock.');
            }

            return $callback();
        } finally {
            flock($handle, LOCK_UN);
            fclose($handle);
        }
    }
}
