import { expect, test } from '@playwright/test';
import {
  buildScanResult,
  emitQrScan,
  installVirtualCamera,
  mockScannerBootstrap,
  mockScannerScan,
  openScannerReady,
  TEST_KIOSK_CODE,
} from './scannerTestHelpers';

/* Sections E, H, I, K, L: Security, Abuse, Maintenance, Camera, Clock & Recovery */
test.describe('Scanner — E/H/I/K/L. Security, Abuse & Recovery', () => {
  test('TC-91 / TC-100 / TC-152 / TC-163: Rapid duplicate QR scan is debounced so only one request fires', async ({
    page,
  }) => {
    await installVirtualCamera(page, 'active');
    await mockScannerBootstrap(page);

    let postCount = 0;
    await page.route('**/api/v1/scanner/scan', async (route) => {
      postCount += 1;
      await new Promise((r) => setTimeout(r, 200));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: buildScanResult() }),
      });
    });

    await openScannerReady(page);
    await emitQrScan(page, 'qr-rapid-same-token');
    await page.waitForTimeout(300);
    await emitQrScan(page, 'qr-rapid-same-token');
    await page.waitForTimeout(400);

    expect(postCount).toBe(1);
  });

  test('TC-92 / TC-93 / TC-153 / TC-165: Server 500 or network failure shows error and never false success', async ({
    page,
  }) => {
    await installVirtualCamera(page, 'active');
    await mockScannerBootstrap(page);

    await page.route('**/api/v1/scanner/scan', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          message: 'Database temporarily unavailable. Please retry.',
        }),
      });
    });

    await openScannerReady(page);
    await emitQrScan(page, 'qr-tc165-db-down');

    const panel = page.getByTestId('scanner-status-panel');
    await expect(panel).toHaveAttribute('data-state', 'network_error');
    await expect(panel).toContainText('Server Unreachable');
    await expect(panel).not.toContainText('Attendance Successfully Recorded');
  });

  test('TC-95 / TC-159: Invalid kiosk code returns 403 and kiosk lock blocks /admin and /login', async ({
    page,
  }) => {
    await installVirtualCamera(page, 'active');
    await mockScannerBootstrap(page, { status: 403 });

    await page.goto('/scanner/invalid-tampered-code');
    await expect(page.getByText('Invalid Scanner Link')).toBeVisible();

    /* Now open a valid coded kiosk and verify KioskLockGuard blocks leaving /scanner */
    await page.unroute('**/api/v1/scanner/bootstrap');
    await mockScannerBootstrap(page, { status: 200 });
    await openScannerReady(page, TEST_KIOSK_CODE);

    await page.goto('/admin');
    await expect(page.getByText('403')).toBeVisible();

    await page.goto('/login');
    await expect(page.getByText('403')).toBeVisible();
  });

  test('TC-99: Rate-limited repeated invalid scans return error state (429)', async ({
    page,
  }) => {
    await installVirtualCamera(page, 'active');
    await mockScannerBootstrap(page);

    await page.route('**/api/v1/scanner/scan', async (route) => {
      await route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({
          message: 'Too many scan attempts. Please slow down.',
        }),
      });
    });

    await openScannerReady(page);
    await emitQrScan(page, 'qr-tc99-spam');

    const panel = page.getByTestId('scanner-status-panel');
    await expect(panel).toHaveAttribute('data-state', 'network_error');
    await expect(panel).toContainText('Too many scan attempts');
  });

  test('TC-125 / TC-170: Connection failure on load shows recovery UI and Retry Connection restores scanner', async ({
    page,
  }) => {
    await installVirtualCamera(page, 'active');

    let attempts = 0;
    await page.route('**/api/v1/scanner/bootstrap', async (route) => {
      attempts += 1;
      if (attempts === 1) {
        await route.abort('failed');
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            server_time: '2026-12-18T10:00:00+08:00',
            active_schedule: null,
            recent_scans: [],
          },
        }),
      });
    });

    await page.goto(`/scanner/${TEST_KIOSK_CODE}`);
    await expect(page.getByTestId('scanner-bootstrap-error')).toBeVisible();
    await page.getByRole('button', { name: /retry connection/i }).click();

    await expect(page.getByText('Waiting for Scan')).toBeVisible();
  });

  test('TC-127: Manual page refresh returns scanner to Ready state without QR regeneration', async ({
    page,
  }) => {
    await installVirtualCamera(page, 'active');
    await mockScannerBootstrap(page);

    await openScannerReady(page);
    await page.reload();

    await expect(page.getByText('Ready to Scan')).toBeVisible();
    await expect(page.getByText('Waiting for Scan')).toBeVisible();
  });

  test('TC-129 / TC-137 / TC-138: Exact actual timestamp (11:58 AM), 12:00 AM midnight, and 12:00 PM noon display accurately', async ({
    page,
  }) => {
    await installVirtualCamera(page, 'active');
    await mockScannerBootstrap(page);
    await mockScannerScan(page, [
      buildScanResult({
        recorded_at: '2026-12-18T11:58:00+08:00',
        recorded_time: '11:58 AM',
        credited_time: '11:58 AM',
      }),
      buildScanResult({
        recorded_at: '2026-12-18T00:00:00+08:00',
        recorded_time: '12:00 AM',
        credited_time: '12:00 AM',
      }),
      buildScanResult({
        recorded_at: '2026-12-18T12:00:00+08:00',
        recorded_time: '12:00 PM',
        credited_time: '12:00 PM',
      }),
    ]);

    await openScannerReady(page);
    const panel = page.getByTestId('scanner-status-panel');

    await emitQrScan(page, 'qr-tc129-1158');
    await expect(panel).toContainText('11:58 AM');

    await emitQrScan(page, 'qr-tc137-midnight');
    await expect(panel).toContainText('12:00 AM');

    await emitQrScan(page, 'qr-tc138-noon');
    await expect(panel).toContainText('12:00 PM');
  });

  test('TC-166: Camera permission denied displays clear error message', async ({
    page,
  }) => {
    await installVirtualCamera(page, 'permission_denied');
    await mockScannerBootstrap(page);

    await page.goto(`/scanner/${TEST_KIOSK_CODE}`);
    await expect(
      page.getByText(/Camera permission was denied/i),
    ).toBeVisible();
  });

  test('TC-167: Camera already in use displays clear unavailable error', async ({
    page,
  }) => {
    await installVirtualCamera(page, 'in_use');
    await mockScannerBootstrap(page);

    await page.goto(`/scanner/${TEST_KIOSK_CODE}`);
    await expect(
      page.getByText(/Could not start video source|Unable to start the camera/i),
    ).toBeVisible();
  });

  test('TC-168: Failed photo upload triggers missing-photo fallback without losing attendance', async ({
    page,
  }) => {
    await installVirtualCamera(page, 'active');
    await mockScannerBootstrap(page);
    await mockScannerScan(
      page,
      buildScanResult({
        intern_name: 'Ana Reyes',
        scan_id: 168,
      }),
    );

    let missingFallbackSent = false;
    await page.route('**/api/v1/scanner/scans/168/photo', async (route) => {
      const contentType = route.request().headers()['content-type'] ?? '';
      if (contentType.includes('application/json')) {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        if (body.missing === true) {
          missingFallbackSent = true;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: { status: 'missing' } }),
        });
        return;
      }

      /* Simulate primary multipart JPEG upload failing */
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Storage write failed' }),
      });
    });

    await openScannerReady(page);
    await emitQrScan(page, 'qr-tc168-upload-fail');

    await expect(page.getByTestId('scanner-photo-status')).toContainText(
      'Attendance Saved — Photo Missing',
      { timeout: 10_000 },
    );
    expect(missingFallbackSent).toBe(true);
  });

  test('TC-179: Out-of-sync server clock shows technical clock alert banner', async ({
    page,
  }) => {
    await installVirtualCamera(page, 'active');
    /* Return a server_time far drifted from browser Date.now() */
    await mockScannerBootstrap(page, {
      serverTime: '2020-01-01T08:00:00+08:00',
    });

    await page.goto(`/scanner/${TEST_KIOSK_CODE}`);
    await expect(page.getByTestId('scanner-clock-alert')).toBeVisible();
  });
});
