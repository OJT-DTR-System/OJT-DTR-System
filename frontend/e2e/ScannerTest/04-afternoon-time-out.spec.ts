import { expect, test } from '@playwright/test';
import {
  buildScanResult,
  emitQrScan,
  installVirtualCamera,
  mockScannerBootstrap,
  mockScannerScan,
  openScannerReady,
} from './scannerTestHelpers';

/* Section D: Afternoon Time-Out Scenarios (TC-75 to TC-84) */
test.describe('Scanner — D. Afternoon Time-Out (TC-75 to TC-84)', () => {
  test.beforeEach(async ({ page }) => {
    await installVirtualCamera(page, 'active');
    await mockScannerBootstrap(page, {
      serverTime: '2026-12-18T17:00:00+08:00',
    });
  });

  test('TC-75 / TC-76 / TC-77: Early Time-Out at 4:00 PM, 4:30 PM, and 4:59 PM display exact actual times', async ({
    page,
  }) => {
    await mockScannerScan(page, [
      buildScanResult({
        session: 'afternoon_out',
        session_label: 'Afternoon Time-Out',
        action: 'Time Out',
        recorded_at: '2026-12-18T16:00:00+08:00',
        recorded_time: '4:00 PM',
        credited_time: '4:00 PM',
      }),
      buildScanResult({
        session: 'afternoon_out',
        session_label: 'Afternoon Time-Out',
        action: 'Time Out',
        recorded_at: '2026-12-18T16:30:00+08:00',
        recorded_time: '4:30 PM',
        credited_time: '4:30 PM',
      }),
      buildScanResult({
        session: 'afternoon_out',
        session_label: 'Afternoon Time-Out',
        action: 'Time Out',
        recorded_at: '2026-12-18T16:59:00+08:00',
        recorded_time: '4:59 PM',
        credited_time: '4:59 PM',
      }),
    ]);

    await openScannerReady(page);
    const panel = page.getByTestId('scanner-status-panel');

    await emitQrScan(page, 'qr-tc75-1600');
    await expect(panel).toContainText('4:00 PM');

    await emitQrScan(page, 'qr-tc76-1630');
    await expect(panel).toContainText('4:30 PM');

    await emitQrScan(page, 'qr-tc77-1659');
    await expect(panel).toContainText('4:59 PM');
  });

  test('TC-78 / TC-79 / TC-80: Exact 5:00 PM and post-shift 5:30 PM / 6:00 PM cap credited time at 5:00 PM', async ({
    page,
  }) => {
    await mockScannerScan(page, [
      buildScanResult({
        session: 'afternoon_out',
        session_label: 'Afternoon Time-Out',
        action: 'Time Out',
        recorded_at: '2026-12-18T17:00:00+08:00',
        recorded_time: '5:00 PM',
        credited_time: '5:00 PM',
      }),
      buildScanResult({
        session: 'afternoon_out',
        session_label: 'Afternoon Time-Out',
        action: 'Time Out',
        recorded_at: '2026-12-18T17:30:00+08:00',
        recorded_time: '5:30 PM',
        credited_time: '5:00 PM',
      }),
      buildScanResult({
        session: 'afternoon_out',
        session_label: 'Afternoon Time-Out',
        action: 'Time Out',
        recorded_at: '2026-12-18T18:00:00+08:00',
        recorded_time: '6:00 PM',
        credited_time: '5:00 PM',
      }),
    ]);

    await openScannerReady(page);
    const panel = page.getByTestId('scanner-status-panel');

    await emitQrScan(page, 'qr-tc78-1700');
    await expect(panel).toContainText('5:00 PM');
    await expect(panel).not.toContainText('Counted as');

    await emitQrScan(page, 'qr-tc79-1730');
    await expect(panel).toContainText('5:30 PM');
    await expect(panel).toContainText('Counted as 5:00 PM');

    await emitQrScan(page, 'qr-tc80-1800');
    await expect(panel).toContainText('6:00 PM');
    await expect(panel).toContainText('Counted as 5:00 PM');
  });

  test('TC-81: Duplicate Time-Out after completing the day shows completed state', async ({
    page,
  }) => {
    await mockScannerScan(
      page,
      buildScanResult({
        state: 'completed',
        message: 'Attendance Already Completed for Today',
        session: 'afternoon_out',
        session_label: 'Afternoon Time-Out',
      }),
    );

    await openScannerReady(page);
    await emitQrScan(page, 'qr-tc81-completed');

    const panel = page.getByTestId('scanner-status-panel');
    await expect(panel).toHaveAttribute('data-state', 'completed');
    await expect(panel).toContainText('Attendance Already Completed for Today');
  });

  test('TC-82 / TC-83: Afternoon Time-Out without Afternoon Time-In is rejected', async ({
    page,
  }) => {
    await mockScannerScan(
      page,
      buildScanResult({
        state: 'invalid_time',
        message:
          'Cannot record Afternoon Time-Out before Afternoon Time-In.',
      }),
    );

    await openScannerReady(page);
    await emitQrScan(page, 'qr-tc82-no-aft-in');

    const panel = page.getByTestId('scanner-status-panel');
    await expect(panel).toHaveAttribute('data-state', 'invalid_time');
    await expect(panel).toContainText('before Afternoon Time-In');
  });

  test('TC-84: Next-day scan records today Morning Time-In instead of backdating yesterday', async ({
    page,
  }) => {
    await mockScannerScan(
      page,
      buildScanResult({
        session: 'morning_in',
        session_label: 'Morning Time-In',
        action: 'Time In',
        recorded_at: '2026-12-19T08:00:00+08:00',
        recorded_time: '8:00 AM',
        credited_time: '8:00 AM',
        work_date: '2026-12-19',
      }),
    );

    await openScannerReady(page);
    await emitQrScan(page, 'qr-tc84-next-day');

    const panel = page.getByTestId('scanner-status-panel');
    await expect(panel).toHaveAttribute('data-state', 'success');
    await expect(panel).toContainText('Morning Time-In');
  });
});
