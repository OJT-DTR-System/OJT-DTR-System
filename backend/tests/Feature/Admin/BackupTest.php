<?php

declare(strict_types=1);

use App\Enums\AccountStatus;
use App\Enums\BackupTrigger;
use App\Enums\UserRole;
use App\Models\AuditLog;
use App\Models\User;
use App\Services\Backup\BackupService;
use App\Services\Backup\DatabaseDumpService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Process\PendingProcess;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->tempBackupDir = sys_get_temp_dir().DIRECTORY_SEPARATOR.'dswd-ojt-backup-test-'.uniqid('', true);
    mkdir($this->tempBackupDir, 0750, true);
    config([
        'backup.path' => $this->tempBackupDir,
        'backup.max_files' => 5,
        'backup.schedule_time' => '17:15',
    ]);
});

afterEach(function (): void {
    CarbonImmutable::setTestNow();
    if (isset($this->tempBackupDir) && is_dir($this->tempBackupDir)) {
        File::deleteDirectory($this->tempBackupDir);
    }
});

function createBackupAdmin(): User
{
    return User::factory()->create([
        'name' => 'Backup Admin',
        'role' => UserRole::Admin,
        'account_status' => AccountStatus::Active,
    ]);
}

function createBackupIntern(): User
{
    return User::factory()->create([
        'name' => 'Regular Intern',
        'role' => UserRole::Intern,
        'account_status' => AccountStatus::Active,
    ]);
}

it('rejects unauthenticated and non-admin access to backup endpoints', function (): void {
    $this->getJson('/api/v1/admin/backups')->assertUnauthorized();
    $this->postJson('/api/v1/admin/backups')->assertUnauthorized();
    $this->getJson('/api/v1/admin/backups/ojt-dtr-db-20261225-171500-manual.zip/download')->assertUnauthorized();

    $intern = createBackupIntern();
    Sanctum::actingAs($intern, ['intern:read']);

    $this->getJson('/api/v1/admin/backups')->assertForbidden();
    $this->postJson('/api/v1/admin/backups')->assertForbidden();
    $this->getJson('/api/v1/admin/backups/ojt-dtr-db-20261225-171500-manual.zip/download')->assertForbidden();
});

it('creates a valid zipped SQL backup with manifest and writes an audit log entry', function (): void {
    $admin = createBackupAdmin();
    Sanctum::actingAs($admin, ['admin:full']);

    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-25 17:15:00', 'Asia/Manila'));

    $response = $this->postJson('/api/v1/admin/backups');

    $response->assertCreated()
        ->assertJsonPath('data.filename', 'ojt-dtr-db-20261225-171500-manual.zip')
        ->assertJsonPath('data.trigger', 'manual')
        ->assertJsonPath('data.trigger_label', 'Manual');

    $zipPath = $this->tempBackupDir.DIRECTORY_SEPARATOR.'ojt-dtr-db-20261225-171500-manual.zip';
    expect(is_file($zipPath))->toBeTrue();

    $zip = new ZipArchive;
    expect($zip->open($zipPath, ZipArchive::CHECKCONS))->toBeTrue();
    expect($zip->locateName('database.sql'))->not->toBeFalse();
    expect($zip->locateName('manifest.json'))->not->toBeFalse();

    $manifest = json_decode((string) $zip->getFromName('manifest.json'), true, 512, JSON_THROW_ON_ERROR);
    $sql = (string) $zip->getFromName('database.sql');
    $zip->close();

    expect($manifest['filename'])->toBe('ojt-dtr-db-20261225-171500-manual.zip');
    expect($manifest['trigger'])->toBe('manual');
    expect($sql)->toContain('CREATE TABLE');
    expect($sql)->toContain('Backup Admin');

    $audit = AuditLog::query()->where('action', 'backup.created')->first();
    expect($audit)->not->toBeNull();
    expect($audit->user_id)->toBe($admin->id);
    expect($audit->new_values['filename'])->toBe('ojt-dtr-db-20261225-171500-manual.zip');
});

it('keeps at most 5 backups and deletes the oldest when a 6th backup is created', function (): void {
    $admin = createBackupAdmin();
    Sanctum::actingAs($admin, ['admin:full']);

    $base = CarbonImmutable::parse('2026-12-20 17:15:00', 'Asia/Manila');
    $createdFilenames = [];

    for ($day = 0; $day < 6; $day++) {
        CarbonImmutable::setTestNow($base->addDays($day));
        $res = $this->postJson('/api/v1/admin/backups')->assertCreated();
        $createdFilenames[] = (string) $res->json('data.filename');
    }

    $listResponse = $this->getJson('/api/v1/admin/backups')->assertOk();

    $listResponse->assertJsonPath('meta.total_count', 5)
        ->assertJsonPath('meta.max_backups', 5)
        ->assertJsonPath('meta.schedule_time', '17:15')
        ->assertJsonPath('meta.schedule_timezone', 'Asia/Manila');

    $storedFilenames = array_column($listResponse->json('data'), 'filename');

    expect($storedFilenames)->toHaveCount(5);
    expect($storedFilenames)->not->toContain($createdFilenames[0]);
    expect($storedFilenames[0])->toBe($createdFilenames[5]);
    expect($storedFilenames[4])->toBe($createdFilenames[1]);
    expect(is_file($this->tempBackupDir.DIRECTORY_SEPARATOR.$createdFilenames[0]))->toBeFalse();
});

it('downloads a stored backup zip with security headers and logs the download', function (): void {
    $admin = createBackupAdmin();
    Sanctum::actingAs($admin, ['admin:full']);

    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-25 17:15:00', 'Asia/Manila'));
    $created = $this->postJson('/api/v1/admin/backups')->assertCreated();
    $filename = (string) $created->json('data.filename');

    $download = $this->get("/api/v1/admin/backups/{$filename}/download");

    $download->assertOk()
        ->assertHeader('Content-Type', 'application/zip')
        ->assertHeader('X-Content-Type-Options', 'nosniff');

    $audit = AuditLog::query()->where('action', 'backup.downloaded')->first();
    expect($audit)->not->toBeNull();
    expect($audit->user_id)->toBe($admin->id);
    expect($audit->new_values['filename'])->toBe($filename);
});

it('rejects path traversal and unknown filenames on download', function (): void {
    $admin = createBackupAdmin();
    Sanctum::actingAs($admin, ['admin:full']);

    $this->get('/api/v1/admin/backups/..%2F.env/download')->assertNotFound();
    $this->get('/api/v1/admin/backups/evil.zip/download')->assertNotFound();
    $this->get('/api/v1/admin/backups/ojt-dtr-db-20261225-171500-manual.zip/download')->assertNotFound();
});

it('runs the dtr:backup CLI command and enforces the max-5 retention cap', function (): void {
    $base = CarbonImmutable::parse('2026-12-10 17:15:00', 'Asia/Manila');

    for ($i = 0; $i < 6; $i++) {
        CarbonImmutable::setTestNow($base->addDays($i));
        $this->artisan('dtr:backup', ['--trigger' => 'scheduled'])
            ->assertSuccessful();
    }

    /** @var BackupService $service */
    $service = app(BackupService::class);
    $listed = $service->listBackups();

    expect($listed['meta']['total_count'])->toBe(5);
    expect($listed['backups'][0]['filename'])->toBe('ojt-dtr-db-20261215-171500-scheduled.zip');
    expect($listed['backups'][4]['filename'])->toBe('ojt-dtr-db-20261211-171500-scheduled.zip');
});

it('restores deleted SQLite test data cleanly from a backup ZIP archive', function (): void {
    $admin = createBackupAdmin();
    $intern = createBackupIntern();
    CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-25 17:15:00', 'Asia/Manila'));

    /** @var BackupService $service */
    $service = app(BackupService::class);
    $created = $service->createBackup(BackupTrigger::Manual, $admin);
    $zipPath = $this->tempBackupDir.DIRECTORY_SEPARATOR.$created['filename'];

    User::query()->whereKey($intern->id)->delete();
    expect(User::query()->whereKey($intern->id)->exists())->toBeFalse();

    $result = $service->restoreFromZip($zipPath, createSafetyBackup: false);

    expect($result['restored_from'])->toBe($created['filename']);
    expect(User::query()->whereKey($intern->id)->exists())->toBeTrue();
});

it('preserves Windows SystemRoot alongside MYSQL_PWD when invoking mysqldump', function (): void {
    $fakeBinary = $this->tempBackupDir.DIRECTORY_SEPARATOR.'fake-mysqldump.exe';
    file_put_contents($fakeBinary, 'stub');

    $sqlOut = $this->tempBackupDir.DIRECTORY_SEPARATOR.'dump.sql';

    $originalDefault = config('database.default');

    try {
        config([
            'database.default' => 'mysql_fake_test',
            'database.connections.mysql_fake_test' => [
                'driver' => 'mysql',
                'host' => '127.0.0.1',
                'port' => '3306',
                'database' => 'fake_db',
                'username' => 'root',
                'password' => 'secret-pass',
            ],
            'backup.mysqldump_path' => $fakeBinary,
        ]);

        Process::fake([
            '*' => function (PendingProcess $process) use ($sqlOut) {
                file_put_contents($sqlOut, "-- fake sql dump\n");

                return Process::result(output: '', errorOutput: '', exitCode: 0);
            },
        ]);

        /** @var DatabaseDumpService $dumpService */
        $dumpService = app(DatabaseDumpService::class);
        $dumpService->dumpToFile($sqlOut);

        Process::assertRan(function (PendingProcess $process): bool {
            $hasPwd = ($process->environment['MYSQL_PWD'] ?? null) === 'secret-pass';
            if (PHP_OS_FAMILY === 'Windows') {
                return $hasPwd && ! empty($process->environment['SystemRoot']);
            }

            return $hasPwd;
        });
    } finally {
        config(['database.default' => $originalDefault]);
    }
});
