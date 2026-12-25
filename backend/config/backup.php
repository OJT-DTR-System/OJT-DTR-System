<?php

declare(strict_types=1);

return [
    // Private local directory where zipped database backups are stored (never under public/).
    'path' => env('BACKUP_PATH', storage_path('db-backups')),

    // Maximum number of stored backup archives; oldest files beyond this limit are pruned after a successful run.
    'max_files' => (int) env('BACKUP_MAX_FILES', 5),

    // Daily weekday schedule time in Asia/Manila (24-hour HH:MM format).
    'schedule_time' => env('BACKUP_SCHEDULE_TIME', '17:15'),

    // Optional explicit paths for mysqldump / mysql binaries (auto-detects PATH and Laragon if unset).
    'mysqldump_path' => env('BACKUP_MYSQLDUMP_PATH'),
    'mysql_path' => env('BACKUP_MYSQL_PATH'),

    // Maximum seconds allowed for a single dump or restore subprocess.
    'timeout_seconds' => (int) env('BACKUP_TIMEOUT_SECONDS', 300),
];
