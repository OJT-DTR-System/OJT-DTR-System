import { expect, test } from '@playwright/test';
import {
  buildScanResult,
  emitQrScan,
  installVirtualCamera,
  mockScannerBootstrap,
  mockScannerScan,
  openScannerReady,
} from './scannerTestHelpers';

/* Section A: Morning Time-In Scenarios (TC-47 to TC-56) */
test.describe('Scanner — A. Morning Time-In (TC-47 to TC-56)', () => {
  test.beforeEach(async ({ page }) => {
    await installVirtualCamera(page, 'active');
    await mockScannerBootstrap(page, {
      serverTime: '2026-12-18T08:00:00+08:00',
    });
  });

  test('TC-47: Early arrival at 7:30 AM displays actual time and credited 8:00 AM', async ({
    page,
  }) => {
    await mockScannerScan(
      page,
      buildScanResult({
        recorded_at: '2026-12-18T07:30:00+08:00',
        recorded_time: '7:30 AM',
        credited_time: '8:00 AM',
        is_late: false,
      }),
    );

    await openScannerReady(page);
    await emitQrScan(page, 'qr-tc47-early');

    const panel = page.getByTestId('scanner-status-panel');
    await expect(panel).toHaveAttribute('data-state', 'success');
    await expect(panel).toContainText('7:30 AM');
    await expect(panel).toContainText('Counted as 8:00 AM');
    await expect(panel).not.toContainText('Marked Late');
  });

  test('TC-48: Scan at 7:59 AM displays 7:59 AM accurately', async ({
    page,
  }) => {
    await mockScannerScan(
      page,
      buildScanResult({
        recorded_at: '2026-12-18T07:59:00+08:00',
        recorded_time: '7:59 AM',
        credited_time: '8:00 AM',
        is_late: false,
      }),
    );

    await openScannerReady(page);
    await emitQrScan(page, 'qr-tc48-759');

    const panel = page.getByTestId('scanner-status-panel');
    await expect(panel).toHaveAttribute('data-state', 'success');
    await expect(panel).toContainText('7:59 AM');
  });

  test('TC-49: Scan at exact 8:00 AM records on-time attendance', async ({
    page,
  }) => {
    await mockScannerScan(
      page,
      buildScanResult({
        recorded_at: '2026-12-18T08:00:00+08:00',
        recorded_time: '8:00 AM',
        credited_time: '8:00 AM',
        is_late: false,
      }),
    );

    await openScannerReady(page);
    await emitQrScan(page, 'qr-tc49-800');

    const panel = page.getByTestId('scanner-status-panel');
    await expect(panel).toHaveAttribute('data-state', 'success');
    await expect(panel).toContainText('8:00 AM');
    await expect(panel).not.toContainText('Marked Late');
  });

  test('TC-50 / TC-51 / TC-52: Late scans at 8:01 AM, 8:30 AM, and 9:00 AM show actual time and Marked Late', async ({
    page,
  }) => {
    await mockScannerScan(page, [
      buildScanResult({
        intern_name: 'Intern 801',
        recorded_at: '2026-12-18T08:01:00+08:00',
        recorded_time: '8:01 AM',
        credited_time: '8:01 AM',
        is_late: true,
      }),
      buildScanResult({
        intern_name: 'Intern 830',
        recorded_at: '2026-12-18T08:30:00+08:00',
        recorded_time: '8:30 AM',
        credited_time: '8:30 AM',
        is_late: true,
      }),
      buildScanResult({
        intern_name: 'Intern 900',
        recorded_at: '2026-12-18T09:00:00+08:00',
        recorded_time: '9:00 AM',
        credited_time: '9:00 AM',
        is_late: true,
      }),
    ]);

    await openScannerReady(page);
    const panel = page.getByTestId('scanner-status-panel');

    await emitQrScan(page, 'qr-tc50-801');
    await expect(panel).toContainText('8:01 AM');
    await expect(panel).toContainText('Marked Late');

    await emitQrScan(page, 'qr-tc51-830');
    await expect(panel).toContainText('8:30 AM');
    await expect(panel).toContainText('Marked Late');

    await emitQrScan(page, 'qr-tc52-900');
    await expect(panel).toContainText('9:00 AM');
    await expect(panel).toContainText('Marked Late');
    await expect(panel).not.toContainText('Counted as 8:00 AM');
  });

  test('TC-53: Duplicate Morning Time-In is rejected and preserves original record', async ({
    page,
  }) => {
    await mockScannerScan(
      page,
      buildScanResult({
        state: 'duplicate',
        message: 'Attendance Already Recorded',
        recorded_time: '8:00 AM',
      }),
    );

    await openScannerReady(page);
    await emitQrScan(page, 'qr-tc53-dup');

    const panel = page.getByTestId('scanner-status-panel');
    await expect(panel).toHaveAttribute('data-state', 'duplicate');
    await expect(panel).toContainText('Attendance Already Recorded');
  });

  test('TC-54: Another intern QR triggers 5-second photo capture and uploads evidence', async ({
    page,
  }) => {
    let photoUploadHit = false;
    await page.route('**/api/v1/scanner/scans/540/photo', async (route) => {
      photoUploadHit = true;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: { status: 'captured' } }),
      });
    });

    await mockScannerScan(
      page,
      buildScanResult({
        intern_name: 'Maria Clara',
        intern_code: 'OJT-2026-0054',
        scan_id: 540,
      }),
    );

    await openScannerReady(page);
    await emitQrScan(page, 'qr-tc54-shared');

    await expect(page.getByTestId('photo-countdown-overlay')).toBeVisible();
    await expect(page.getByTestId('scanner-photo-status')).toContainText(
      'Photo Captured',
      { timeout: 10_000 },
    );
    expect(photoUploadHit).toBe(true);
  });

  test('TC-55: Scan outside permitted attendance window shows invalid_time response', async ({
    page,
  }) => {
    await mockScannerScan(
      page,
      buildScanResult({
        state: 'invalid_time',
        message: 'Scanning is outside the permitted attendance window.',
      }),
    );

    await openScannerReady(page);
    await emitQrScan(page, 'qr-tc55-window');

    const panel = page.getByTestId('scanner-status-panel');
    await expect(panel).toHaveAttribute('data-state', 'invalid_time');
    await expect(panel).toContainText('outside the permitted attendance window');
  });

  test('TC-56: Morning-absent scan after lunch records afternoon_in with warning banner', async ({
    page,
  }) => {
    await mockScannerScan(
      page,
      buildScanResult({
        session: 'afternoon_in',
        session_label: 'Afternoon Time-In',
        action: 'Time In',
        recorded_at: '2026-12-18T12:15:00+08:00',
        recorded_time: '12:15 PM',
        credited_time: '1:00 PM',
        warning:
          'No Morning Time-In found. Recorded as Afternoon Time-In and flagged for admin review.',
      }),
    );

    await openScannerReady(page);
    await emitQrScan(page, 'qr-tc56-after-lunch');

    await expect(page.getByTestId('scanner-status-panel')).toHaveAttribute(
      'data-state',
      'success',
    );
    await expect(page.getByTestId('scanner-warning-banner')).toContainText(
      'No Morning Time-In found',
    );
  });
});
