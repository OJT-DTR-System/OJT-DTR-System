import { expect, test } from '@playwright/test';
import {
  buildScanResult,
  emitQrScan,
  installVirtualCamera,
  mockScannerBootstrap,
  mockScannerScan,
  openScannerReady,
} from './scannerTestHelpers';

/* Section B: Morning Time-Out Scenarios (TC-57 to TC-64) */
test.describe('Scanner — B. Morning Time-Out (TC-57 to TC-64)', () => {
  test.beforeEach(async ({ page }) => {
    await installVirtualCamera(page, 'active');
    await mockScannerBootstrap(page, {
      serverTime: '2026-12-18T12:00:00+08:00',
    });
  });

  test('TC-57: Early lunch-out at 11:30 AM displays actual time', async ({
    page,
  }) => {
    await mockScannerScan(
      page,
      buildScanResult({
        session: 'morning_out',
        session_label: 'Morning Time-Out',
        action: 'Time Out',
        recorded_at: '2026-12-18T11:30:00+08:00',
        recorded_time: '11:30 AM',
        credited_time: '11:30 AM',
      }),
    );

    await openScannerReady(page);
    await emitQrScan(page, 'qr-tc57-1130');

    const panel = page.getByTestId('scanner-status-panel');
    await expect(panel).toHaveAttribute('data-state', 'success');
    await expect(panel).toContainText('11:30 AM');
    await expect(panel).toContainText('Morning Time-Out');
  });

  test('TC-58 / TC-59: Lunch-out at 11:59 AM and 12:00 PM record accurately', async ({
    page,
  }) => {
    await mockScannerScan(page, [
      buildScanResult({
        session: 'morning_out',
        session_label: 'Morning Time-Out',
        action: 'Time Out',
        recorded_at: '2026-12-18T11:59:00+08:00',
        recorded_time: '11:59 AM',
        credited_time: '11:59 AM',
      }),
      buildScanResult({
        session: 'morning_out',
        session_label: 'Morning Time-Out',
        action: 'Time Out',
        recorded_at: '2026-12-18T12:00:00+08:00',
        recorded_time: '12:00 PM',
        credited_time: '12:00 PM',
      }),
    ]);

    await openScannerReady(page);
    const panel = page.getByTestId('scanner-status-panel');

    await emitQrScan(page, 'qr-tc58-1159');
    await expect(panel).toContainText('11:59 AM');

    await emitQrScan(page, 'qr-tc59-1200');
    await expect(panel).toContainText('12:00 PM');
  });

  test('TC-60: Lunch-out at 12:30 PM displays actual time and caps credited time at 12:00 PM', async ({
    page,
  }) => {
    await mockScannerScan(
      page,
      buildScanResult({
        session: 'morning_out',
        session_label: 'Morning Time-Out',
        action: 'Time Out',
        recorded_at: '2026-12-18T12:30:00+08:00',
        recorded_time: '12:30 PM',
        credited_time: '12:00 PM',
      }),
    );

    await openScannerReady(page);
    await emitQrScan(page, 'qr-tc60-1230');

    const panel = page.getByTestId('scanner-status-panel');
    await expect(panel).toHaveAttribute('data-state', 'success');
    await expect(panel).toContainText('12:30 PM');
    await expect(panel).toContainText('Counted as 12:00 PM');
  });

  test('TC-61: Duplicate lunch-out without lunch-in is rejected', async ({
    page,
  }) => {
    await mockScannerScan(
      page,
      buildScanResult({
        state: 'duplicate',
        message: 'Morning Time-Out already recorded.',
        session: 'morning_out',
        session_label: 'Morning Time-Out',
      }),
    );

    await openScannerReady(page);
    await emitQrScan(page, 'qr-tc61-dup-out');

    const panel = page.getByTestId('scanner-status-panel');
    await expect(panel).toHaveAttribute('data-state', 'duplicate');
    await expect(panel).toContainText('Morning Time-Out already recorded.');
  });

  test('TC-62 / TC-63: Out-of-sequence lunch-out is rejected with clear message', async ({
    page,
  }) => {
    await mockScannerScan(page, [
      buildScanResult({
        state: 'invalid_time',
        message: 'Cannot record Morning Time-Out without Morning Time-In.',
      }),
      buildScanResult({
        state: 'invalid_time',
        message: 'Morning Time-Out is not allowed after Afternoon Time-In.',
      }),
    ]);

    await openScannerReady(page);
    const panel = page.getByTestId('scanner-status-panel');

    await emitQrScan(page, 'qr-tc62-no-in');
    await expect(panel).toHaveAttribute('data-state', 'invalid_time');
    await expect(panel).toContainText('without Morning Time-In');

    await emitQrScan(page, 'qr-tc63-after-aft-in');
    await expect(panel).toHaveAttribute('data-state', 'invalid_time');
    await expect(panel).toContainText('after Afternoon Time-In');
  });

  test('TC-64: Unusually early lunch-out displays advisory warning banner', async ({
    page,
  }) => {
    await mockScannerScan(
      page,
      buildScanResult({
        session: 'morning_out',
        session_label: 'Morning Time-Out',
        action: 'Time Out',
        recorded_at: '2026-12-18T09:15:00+08:00',
        recorded_time: '9:15 AM',
        credited_time: '9:15 AM',
        warning:
          'Unusually early Morning Time-Out detected and flagged for admin review.',
      }),
    );

    await openScannerReady(page);
    await emitQrScan(page, 'qr-tc64-unusually-early');

    await expect(page.getByTestId('scanner-warning-banner')).toContainText(
      'Unusually early Morning Time-Out',
    );
  });
});
