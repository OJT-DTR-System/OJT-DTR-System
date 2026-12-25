<?php

declare(strict_types=1);

namespace App\Services\Backup;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Process;
use PDO;
use RuntimeException;

class DatabaseDumpService
{
    /**
     * Dump the active default database connection to a plain SQL file.
     *
     * @return array{connection: string, database: string}
     */
    public function dumpToFile(string $outputSqlPath): array
    {
        $connection = (string) config('database.default');
        /** @var array<string, mixed> $config */
        $config = (array) config("database.connections.{$connection}", []);
        $driver = (string) ($config['driver'] ?? '');
        $database = (string) ($config['database'] ?? $connection);

        if (in_array($driver, ['mysql', 'mariadb'], true)) {
            $this->dumpMysql($config, $driver, $outputSqlPath);

            return [
                'connection' => $connection,
                'database' => $database,
            ];
        }

        if ($driver === 'sqlite') {
            $this->dumpSqlite($connection, $outputSqlPath);

            return [
                'connection' => $connection,
                'database' => $database,
            ];
        }

        throw new RuntimeException("Unsupported database driver for backups: {$driver}");
    }

    /**
     * Restore a plain SQL dump into the active default database connection.
     */
    public function restoreFromFile(string $sqlPath): void
    {
        if (! is_file($sqlPath) || ! is_readable($sqlPath)) {
            throw new RuntimeException("SQL restore file not found or unreadable: {$sqlPath}");
        }

        $connection = (string) config('database.default');
        /** @var array<string, mixed> $config */
        $config = (array) config("database.connections.{$connection}", []);
        $driver = (string) ($config['driver'] ?? '');

        if (in_array($driver, ['mysql', 'mariadb'], true)) {
            $this->restoreMysql($config, $sqlPath);

            return;
        }

        if ($driver === 'sqlite') {
            $this->restoreSqlite($connection, $sqlPath);

            return;
        }

        throw new RuntimeException("Unsupported database driver for restore: {$driver}");
    }

    /**
     * Resolve mysqldump or mysql binary from config, system PATH, or Laragon MySQL installs.
     */
    public function resolveBinary(string $binaryName, ?string $configuredPath = null): string
    {
        $trimmed = $configuredPath !== null ? trim($configuredPath) : '';
        if ($trimmed !== '' && is_file($trimmed)) {
            return $trimmed;
        }

        // Scan system PATH entries for the requested executable.
        $pathEnv = (string) (getenv('PATH') ?: '');
        $candidates = PHP_OS_FAMILY === 'Windows'
            ? [$binaryName.'.exe', $binaryName]
            : [$binaryName];

        foreach (explode(PATH_SEPARATOR, $pathEnv) as $dir) {
            $dir = trim($dir, " \t\n\r\0\x0B\"");
            if ($dir === '') {
                continue;
            }
            foreach ($candidates as $candidate) {
                $full = $dir.DIRECTORY_SEPARATOR.$candidate;
                if (is_file($full)) {
                    return $full;
                }
            }
        }

        // Auto-detect Laragon MySQL binaries on Windows (newest version first).
        if (PHP_OS_FAMILY === 'Windows') {
            $laragonMatches = glob('C:\\laragon\\bin\\mysql\\mysql-*\\bin\\'.$binaryName.'.exe') ?: [];
            rsort($laragonMatches, SORT_NATURAL | SORT_FLAG_CASE);

            foreach ($laragonMatches as $match) {
                if (is_file($match)) {
                    return $match;
                }
            }
        }

        throw new RuntimeException(
            "Unable to locate '{$binaryName}' binary. Configure BACKUP_".strtoupper($binaryName).'_PATH in backend/.env.',
        );
    }

    /**
     * Run mysqldump with MYSQL_PWD env var and --result-file to avoid credential leaks and pipe corruption.
     *
     * @param  array<string, mixed>  $config
     */
    private function dumpMysql(array $config, string $driver, string $outputSqlPath): void
    {
        $binary = $this->resolveBinary('mysqldump', is_string(config('backup.mysqldump_path')) ? config('backup.mysqldump_path') : null);
        $host = (string) ($config['host'] ?? '127.0.0.1');
        $port = (string) ($config['port'] ?? '3306');
        $username = (string) ($config['username'] ?? 'root');
        $password = (string) ($config['password'] ?? '');
        $database = (string) ($config['database'] ?? '');
        $timeout = max(30, (int) config('backup.timeout_seconds', 300));

        if ($database === '') {
            throw new RuntimeException('Database name is not configured.');
        }

        $arguments = [
            $binary,
            '--single-transaction',
            '--quick',
            '--routines',
            '--triggers',
            '--hex-blob',
            '--default-character-set=utf8mb4',
            '--set-gtid-purged=OFF',
            '--skip-lock-tables',
        ];

        // --column-statistics=0 is MySQL 8+ specific and rejected by MariaDB mysqldump.
        if ($driver === 'mysql') {
            $arguments[] = '--column-statistics=0';
        }

        $arguments = [
            ...$arguments,
            "--host={$host}",
            "--port={$port}",
            "--user={$username}",
            "--result-file={$outputSqlPath}",
            $database,
        ];

        $result = Process::env($this->buildProcessEnv($password))
            ->timeout($timeout)
            ->run($arguments);

        if (! $result->successful()) {
            $error = trim($result->errorOutput() ?: $result->output());
            throw new RuntimeException('Database dump failed: '.($error !== '' ? $error : 'mysqldump exited with status '.$result->exitCode()));
        }

        if (! is_file($outputSqlPath) || filesize($outputSqlPath) === 0) {
            throw new RuntimeException('Database dump produced an empty SQL file.');
        }
    }

    /**
     * Stream an SQL dump into mysql.exe via binary file handle without shell redirection.
     *
     * @param  array<string, mixed>  $config
     */
    private function restoreMysql(array $config, string $sqlPath): void
    {
        $binary = $this->resolveBinary('mysql', is_string(config('backup.mysql_path')) ? config('backup.mysql_path') : null);
        $host = (string) ($config['host'] ?? '127.0.0.1');
        $port = (string) ($config['port'] ?? '3306');
        $username = (string) ($config['username'] ?? 'root');
        $password = (string) ($config['password'] ?? '');
        $database = (string) ($config['database'] ?? '');
        $timeout = max(30, (int) config('backup.timeout_seconds', 300));

        $stream = fopen($sqlPath, 'rb');
        if ($stream === false) {
            throw new RuntimeException("Unable to open SQL file for restore: {$sqlPath}");
        }

        try {
            $result = Process::env($this->buildProcessEnv($password))
                ->timeout($timeout)
                ->input($stream)
                ->run([
                    $binary,
                    '--default-character-set=utf8mb4',
                    "--host={$host}",
                    "--port={$port}",
                    "--user={$username}",
                    $database,
                ]);
        } finally {
            fclose($stream);
        }

        if (! $result->successful()) {
            $error = trim($result->errorOutput() ?: $result->output());
            throw new RuntimeException('Database restore failed: '.($error !== '' ? $error : 'mysql exited with status '.$result->exitCode()));
        }
    }

    /**
     * Preserve essential Windows system environment variables (SystemRoot/WINDIR) required by Winsock TCP/IP
     * when PHP runs with variables_order=GPCS and passes custom env vars to proc_open.
     *
     * @return array<string, string>
     */
    private function buildProcessEnv(string $password): array
    {
        $env = [];

        foreach (['SystemRoot', 'WINDIR', 'SystemDrive', 'COMSPEC', 'TEMP', 'TMP', 'PATH'] as $key) {
            $value = getenv($key);
            if (is_string($value) && $value !== '') {
                $env[$key] = $value;
            }
        }

        if (PHP_OS_FAMILY === 'Windows' && ! isset($env['SystemRoot'])) {
            $fallbackRoot = $env['WINDIR'] ?? 'C:\\Windows';
            $env['SystemRoot'] = $fallbackRoot;
            $env['WINDIR'] = $fallbackRoot;
        }

        $env['MYSQL_PWD'] = $password;

        return $env;
    }

    /**
     * Export SQLite schema and rows via PDO (used for in-memory Pest feature tests).
     */
    private function dumpSqlite(string $connection, string $outputSqlPath): void
    {
        $pdo = DB::connection($connection)->getPdo();
        $handle = fopen($outputSqlPath, 'wb');
        if ($handle === false) {
            throw new RuntimeException("Unable to open SQL dump target: {$outputSqlPath}");
        }

        try {
            fwrite($handle, "PRAGMA foreign_keys = OFF;\n");

            $tables = $pdo->query("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
                ->fetchAll(PDO::FETCH_ASSOC);

            foreach ($tables as $table) {
                $name = (string) $table['name'];
                $createSql = (string) $table['sql'];
                $quotedTable = '"'.str_replace('"', '""', $name).'"';

                fwrite($handle, "DROP TABLE IF EXISTS {$quotedTable};\n");
                fwrite($handle, "{$createSql};\n");

                $rows = $pdo->query("SELECT * FROM {$quotedTable}")->fetchAll(PDO::FETCH_ASSOC);
                foreach ($rows as $row) {
                    $columns = array_map(
                        static fn (string $col): string => '"'.str_replace('"', '""', $col).'"',
                        array_keys($row),
                    );
                    $values = array_map(
                        static function (mixed $value) use ($pdo): string {
                            if ($value === null) {
                                return 'NULL';
                            }
                            if (is_int($value) || is_float($value)) {
                                return (string) $value;
                            }

                            return $pdo->quote((string) $value);
                        },
                        array_values($row),
                    );

                    fwrite(
                        $handle,
                        sprintf("INSERT INTO %s (%s) VALUES (%s);\n", $quotedTable, implode(', ', $columns), implode(', ', $values)),
                    );
                }
            }

            fwrite($handle, "PRAGMA foreign_keys = ON;\n");
        } finally {
            fclose($handle);
        }
    }

    /**
     * Execute a SQLite dump file via PDO (used for in-memory Pest restore tests).
     */
    private function restoreSqlite(string $connection, string $sqlPath): void
    {
        $sql = file_get_contents($sqlPath);
        if ($sql === false || trim($sql) === '') {
            throw new RuntimeException('SQL restore file is empty.');
        }

        $pdo = DB::connection($connection)->getPdo();
        $pdo->exec($sql);
    }
}
