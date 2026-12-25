import { expect, test } from '@playwright/test';
import {
  buildScanResult,
  emitQrScan,
  installVirtualCamera,
  mockScannerBootstrap,
  mockScannerScan,
  openScannerReady,
} from './scannerTestHelpers';

/* Section C: Afternoon Time-In & 2-Minute Gap Scenarios (TC-65 to TC-74, TC-161, TC-162) */
test.describe('Scanner — C. Afternoon Time-In (TC-65 to TC-74)', () => {
  test.beforeEach(async ({ page }) => {
    await installVirtualCamera(page, 'active');
    await mockScannerBootstrap(page, {
      serverTime: '2026-12-18T12:30:00+08:00',
    });
  });

  test('TC-65 / TC-162: Lunch-in 1 minute after lunch-out shows compact cooldown message and lunch-open header', async ({
    page,
  }) => {
    await mockScannerScan(
      page,
      buildScanResult({
        state: 'duplicate',
        message: 'Attendance Already Recorded',
        session: 'morning_out',
        session_label: 'Morning Time-Out',
        action: 'Time Out',
        retry_after_seconds: 60,
      }),
    );

    await openScannerReady(page);
    await expect(page.getByText('Lunch Break')).toBeVisible();
    await expect(page.getByText('AM Out / PM In Open')).toBeVisible();

    await emitQrScan(page, 'qr-tc65-gap-1m');

    const panel = page.getByTestId('scanner-status-panel');
    await expect(panel).toHaveAttribute('data-state', 'duplicate');
    await expect(panel).toContainText(
      'AM Out just recorded. Wait 1 min before PM Time In.',
    );
  });

  test('TC-66 / TC-67 / TC-161: Lunch-in at 2-minute boundary (12:02 PM) and 12:03 PM are accepted', async ({
    page,
  }) => {
    await mockScannerScan(page, [
      buildScanResult({
        session: 'afternoon_in',
        session_label: 'Afternoon Time-In',
        action: 'Time In',
        recorded_at: '2026-12-18T12:02:00+08:00',
        recorded_time: '12:02 PM',
        credited_time: '1:00 PM',
      }),
      buildScanResult({
        session: 'afternoon_in',
        session_label: 'Afternoon Time-In',
        action: 'Time In',
        recorded_at: '2026-12-18T12:03:00+08:00',
        recorded_time: '12:03 PM',
        credited_time: '1:00 PM',
      }),
    ]);

    await openScannerReady(page);
    const panel = page.getByTestId('scanner-status-panel');

    await emitQrScan(page, 'qr-tc66-1202');
    await expect(panel).toHaveAttribute('data-state', 'success');
    await expect(panel).toContainText('12:02 PM');
    await expect(panel).toContainText('Counted as 1:00 PM');

    await emitQrScan(page, 'qr-tc67-1203');
    await expect(panel).toHaveAttribute('data-state', 'success');
    await expect(panel).toContainText('12:03 PM');
    await expect(panel).toContainText('Counted as 1:00 PM');
  });

  test('TC-68 / TC-69 / TC-70: Lunch-in at 12:30 PM, 1:00 PM, and late 1:30 PM display correctly', async ({
    page,
  }) => {
    await mockScannerScan(page, [
      buildScanResult({
        session: 'afternoon_in',
        session_label: 'Afternoon Time-In',
        action: 'Time In',
        recorded_at: '2026-12-18T12:30:00+08:00',
        recorded_time: '12:30 PM',
        credited_time: '1:00 PM',
        is_late: false,
      }),
      buildScanResult({
        session: 'afternoon_in',
        session_label: 'Afternoon Time-In',
        action: 'Time In',
        recorded_at: '2026-12-18T13:00:00+08:00',
        recorded_time: '1:00 PM',
        credited_time: '1:00 PM',
        is_late: false,
      }),
      buildScanResult({
        session: 'afternoon_in',
        session_label: 'Afternoon Time-In',
        action: 'Time In',
        recorded_at: '2026-12-18T13:30:00+08:00',
        recorded_time: '1:30 PM',
        credited_time: '1:30 PM',
        is_late: true,
      }),
    ]);

    await openScannerReady(page);
    const panel = page.getByTestId('scanner-status-panel');

    await emitQrScan(page, 'qr-tc68-1230');
    await expect(panel).toContainText('12:30 PM');
    await expect(panel).toContainText('Counted as 1:00 PM');

    await page.getByRole('button', { name: /scan next now/i }).click();
    await expect(panel).toHaveAttribute('data-state', 'ready');

    await emitQrScan(page, 'qr-tc69-1300');
    await expect(panel).toContainText('1:00 PM');
    await expect(panel).not.toContainText('Marked Late');

    await page.getByRole('button', { name: /scan next now/i }).click();
    await expect(panel).toHaveAttribute('data-state', 'ready');

    await emitQrScan(page, 'qr-tc70-1330');
    await expect(panel).toContainText('1:30 PM');
    await expect(panel).toContainText('Marked Late');
  });

  test('TC-71 / TC-72: Invalid sequence and duplicate Afternoon Time-In are rejected', async ({
    page,
  }) => {
    await mockScannerScan(page, [
      buildScanResult({
        state: 'invalid_time',
        message: 'Cannot record Afternoon Time-In without Morning Time-Out.',
      }),
      buildScanResult({
        state: 'duplicate',
        message: 'Afternoon Time-In already recorded.',
      }),
    ]);

    await openScannerReady(page);
    const panel = page.getByTestId('scanner-status-panel');

    await emitQrScan(page, 'qr-tc71-no-lunch-out');
    await expect(panel).toHaveAttribute('data-state', 'invalid_time');

    await emitQrScan(page, 'qr-tc72-dup-lunch-in');
    await expect(panel).toHaveAttribute('data-state', 'duplicate');
  });

  test('TC-73 / TC-89 / TC-160: Client scan payload sends only token and displays server time', async ({
    page,
  }) => {
    let postedBody: Record<string, unknown> | null = null;
    await page.route('**/api/v1/scanner/scan', async (route) => {
      postedBody = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: buildScanResult({
            session: 'afternoon_in',
            session_label: 'Afternoon Time-In',
            recorded_at: '2026-12-18T13:05:00+08:00',
            recorded_time: '1:05 PM',
            credited_time: '1:05 PM',
            is_late: true,
          }),
        }),
      });
    });

    await openScannerReady(page);
    await emitQrScan(page, 'qr-tc73-server-time');

    await expect(page.getByTestId('scanner-status-panel')).toContainText(
      '1:05 PM',
    );
    /* Verify client never transmits a self-reported timestamp */
    expect(postedBody).toEqual({ token: 'qr-tc73-server-time' });
  });

  test('TC-74: Buddy-punch lunch-in captures photo linked to QR scan ID', async ({
    page,
  }) => {
    let uploadedScanId = '';
    await page.route('**/api/v1/scanner/scans/*/photo', async (route) => {
      uploadedScanId = route.request().url();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: { status: 'captured' } }),
      });
    });

    await mockScannerScan(
      page,
      buildScanResult({
        session: 'afternoon_in',
        session_label: 'Afternoon Time-In',
        scan_id: 740,
      }),
    );

    await openScannerReady(page);
    await emitQrScan(page, 'qr-tc74-buddy-lunch');

    await expect(page.getByTestId('scanner-photo-status')).toContainText(
      'Photo Captured',
      { timeout: 10_000 },
    );
    expect(uploadedScanId).toContain('/scans/740/photo');
  });

  test('Header shows PM Time In - Early at 12:50 PM and PM Time In - Late at 1:20 PM', async ({
    page,
  }) => {
    await mockScannerBootstrap(page, {
      serverTime: '2026-12-18T12:50:00+08:00',
    });
    await openScannerReady(page);
    await expect(page.getByText('PM Time In')).toBeVisible();
    await expect(page.getByText('Early')).toBeVisible();

    await mockScannerBootstrap(page, {
      serverTime: '2026-12-18T13:20:00+08:00',
    });
    await openScannerReady(page);
    await expect(page.getByText('PM Time In')).toBeVisible();
    await expect(page.getByText('Late')).toBeVisible();
  });
});
