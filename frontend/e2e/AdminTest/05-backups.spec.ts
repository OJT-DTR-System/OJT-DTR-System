import { expect, test } from '@playwright/test';
import { installAdminSession } from './adminTestHelpers';

interface MockBackup {
  filename: string;
  trigger: 'scheduled' | 'manual';
  trigger_label: string;
  size_bytes: number;
  created_at: string;
  created_at_manila: string;
}

function makeBackup(
  filename: string,
  trigger: 'scheduled' | 'manual',
  sizeBytes: number,
  createdAtManila: string,
): MockBackup {
  return {
    filename,
    trigger,
    trigger_label: trigger === 'scheduled' ? 'Daily Scheduled' : 'Manual',
    size_bytes: sizeBytes,
    created_at: createdAtManila,
    created_at_manila: createdAtManila,
  };
}

/* Admin Database Backups E2E flows (list, manual backup + max-5 cap, ZIP download, empty & error states) */
test.describe('Admin — Database Backups', () => {
  test.beforeEach(async ({ page }) => {
    await installAdminSession(page);
  });

  test('navigates via sidebar, creates a manual backup respecting max-5 cap, and downloads ZIP with zero console errors', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    let backups: MockBackup[] = [
      makeBackup('ojt-dtr-db-20261225-171500-scheduled.zip', 'scheduled', 51200, '2026-12-25T17:15:00+08:00'),
      makeBackup('ojt-dtr-db-20261224-171500-scheduled.zip', 'scheduled', 50176, '2026-12-24T17:15:00+08:00'),
      makeBackup('ojt-dtr-db-20261223-171500-scheduled.zip', 'scheduled', 49152, '2026-12-23T17:15:00+08:00'),
      makeBackup('ojt-dtr-db-20261222-171500-scheduled.zip', 'scheduled', 48128, '2026-12-22T17:15:00+08:00'),
      makeBackup('ojt-dtr-db-20261221-171500-scheduled.zip', 'scheduled', 47104, '2026-12-21T17:15:00+08:00'),
    ];
    let createCalls = 0;
    let downloadedFilename = '';

    /* Register broad /admin/backups route FIRST (Playwright evaluates routes LIFO) */
    await page.route('**/api/v1/admin/backups', async (route) => {
      if (route.request().method() === 'POST') {
        createCalls++;
        const created = makeBackup(
          'ojt-dtr-db-20261225-180000-manual.zip',
          'manual',
          52224,
          '2026-12-25T18:00:00+08:00',
        );
        /* Mirror backend max-5 retention: prepend newest and drop oldest */
        backups = [created, ...backups].slice(0, 5);
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ data: created }),
        });
        return;
      }

      const totalSize = backups.reduce((sum, item) => sum + item.size_bytes, 0);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: backups,
          meta: {
            total_count: backups.length,
            max_backups: 5,
            total_size_bytes: totalSize,
            schedule_time: '17:15',
            schedule_timezone: 'Asia/Manila',
            last_backup_at: backups[0]?.created_at_manila ?? null,
          },
        }),
      });
    });

    /* Register specific download route AFTER broad route */
    await page.route('**/api/v1/admin/backups/*/download', async (route) => {
      const url = new URL(route.request().url());
      const parts = url.pathname.split('/');
      downloadedFilename = decodeURIComponent(parts[parts.length - 2] ?? '');

      await route.fulfill({
        status: 200,
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': `attachment; filename="${downloadedFilename}"`,
          'X-Content-Type-Options': 'nosniff',
        },
        body: Buffer.from('PK\x03\x04mock-zip-payload'),
      });
    });

    await page.goto('/admin');
    await page.getByRole('link', { name: 'Backups' }).click();
    await expect(page).toHaveURL(/\/admin\/backups$/);

    await expect(page.getByRole('heading', { name: 'Database Backups' })).toBeVisible();
    await expect(page.getByText('5 / 5')).toBeVisible();
    await expect(page.getByText('5:15 PM (Mon–Fri)')).toBeVisible();
    await expect(page.getByText('ojt-dtr-db-20261221-171500-scheduled.zip')).toBeVisible();

    /* Trigger manual backup and verify max-5 cap removes oldest entry */
    await page.getByRole('button', { name: /backup now/i }).click();
    await expect.poll(() => createCalls).toBe(1);
    await expect(
      page.getByRole('cell', { name: 'ojt-dtr-db-20261225-180000-manual.zip' }),
    ).toBeVisible();
    await expect(
      page.getByRole('cell', { name: 'ojt-dtr-db-20261221-171500-scheduled.zip' }),
    ).toHaveCount(0);
    await expect(page.getByText('5 / 5')).toBeVisible();

    /* Download the newest backup ZIP and verify browser download event */
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /download zip/i }).first().click();
    const download = await downloadPromise;
    expect(downloadedFilename).toBe('ojt-dtr-db-20261225-180000-manual.zip');
    expect(download.suggestedFilename()).toBe('ojt-dtr-db-20261225-180000-manual.zip');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('renders empty state when no backups exist and recovers from API error on retry', async ({
    page,
  }) => {
    let shouldFail = true;

    await page.route('**/api/v1/admin/backups', async (route) => {
      if (shouldFail) {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Backup storage temporarily unavailable.' }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [],
          meta: {
            total_count: 0,
            max_backups: 5,
            total_size_bytes: 0,
            schedule_time: '17:15',
            schedule_timezone: 'Asia/Manila',
            last_backup_at: null,
          },
        }),
      });
    });

    await page.goto('/admin/backups');
    await expect(page.getByRole('alert')).toContainText('Backup storage temporarily unavailable.');

    shouldFail = false;
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByText('No database backups yet')).toBeVisible();
    await expect(page.getByText('0 / 5')).toBeVisible();
  });
});
