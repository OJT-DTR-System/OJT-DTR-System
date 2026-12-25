import { expect, type Page } from '@playwright/test';

export type VirtualCameraMode =
  | 'active'
  | 'permission_denied'
  | 'in_use'
  | 'no_camera';

export interface MockScanResult {
  state:
    | 'success'
    | 'duplicate'
    | 'completed'
    | 'invalid_time'
    | 'invalid_qr'
    | 'not_approved'
    | 'inactive'
    | 'error';
  message: string;
  warning?: string | null;
  intern_name?: string | null;
  intern_code?: string | null;
  photo_url?: string | null;
  session?: 'morning_in' | 'morning_out' | 'afternoon_in' | 'afternoon_out' | null;
  session_label?: string | null;
  action?: 'Time In' | 'Time Out' | null;
  is_late?: boolean | null;
  recorded_at?: string | null;
  recorded_time?: string | null;
  credited_time?: string | null;
  work_date?: string | null;
  scan_id?: number | null;
  retry_after_seconds?: number | null;
}

export const TEST_KIOSK_CODE = 'e2e-kiosk-secret-code';

/* Build a complete ScanResult payload with sensible defaults for scanner E2E specs */
export function buildScanResult(
  overrides: Partial<MockScanResult> = {},
): MockScanResult {
  return {
    state: 'success',
    message: 'Attendance Successfully Recorded',
    warning: null,
    intern_name: 'Juan Dela Cruz',
    intern_code: 'OJT-2026-0001',
    photo_url: null,
    session: 'morning_in',
    session_label: 'Morning Time-In',
    action: 'Time In',
    is_late: false,
    recorded_at: '2026-12-18T08:00:00+08:00',
    recorded_time: '8:00 AM',
    credited_time: '8:00 AM',
    work_date: '2026-12-18',
    scan_id: null,
    retry_after_seconds: null,
    ...overrides,
  };
}

export interface VirtualCameraOptions {
  width?: number;
  height?: number;
  pattern?: 'default' | 'high-detail';
}

/* Install a virtual webcam stream + controllable BarcodeDetector before page load */
export async function installVirtualCamera(
  page: Page,
  mode: VirtualCameraMode = 'active',
  options: VirtualCameraOptions = {},
): Promise<void> {
  const width = options.width ?? 640;
  const height = options.height ?? 480;
  const pattern = options.pattern ?? 'default';

  await page.addInitScript(
    ({ cameraMode, camWidth, camHeight, camPattern }) => {
      const win = window as unknown as {
        __e2ePendingQrToken?: string | null;
        BarcodeDetector?: unknown;
      };
      win.__e2ePendingQrToken = null;

      /* Expose a lightweight BarcodeDetector so html5-qrcode decodes injected tokens */
      class FakeBarcodeDetector {
        static async getSupportedFormats() {
          return ['qr_code'];
        }
        async detect() {
          if (!win.__e2ePendingQrToken) return [];
          const rawValue = win.__e2ePendingQrToken;
          win.__e2ePendingQrToken = null;
          return [
            {
              rawValue,
              format: 'qr_code',
              boundingBox: { x: 100, y: 100, width: 200, height: 200 },
            },
          ];
        }
      }
      win.BarcodeDetector = FakeBarcodeDetector;

      const fakeDevices =
        cameraMode === 'no_camera'
          ? []
          : [
              {
                deviceId: 'e2e-virtual-cam',
                groupId: 'e2e-group',
                kind: 'videoinput',
                label: 'E2E Virtual Webcam',
                toJSON() {
                  return this;
                },
              },
            ];

      const mediaDevicesMock = {
        enumerateDevices: async () => fakeDevices,
        getUserMedia: async () => {
          if (cameraMode === 'permission_denied') {
            const err = new Error('Permission denied by user');
            err.name = 'NotAllowedError';
            throw err;
          }
          if (cameraMode === 'in_use') {
            const err = new Error('Could not start video source (camera in use)');
            err.name = 'NotReadableError';
            throw err;
          }
          if (cameraMode === 'no_camera') {
            const err = new Error('Requested device not found');
            err.name = 'NotFoundError';
            throw err;
          }

          const canvas = document.createElement('canvas');
          canvas.width = camWidth;
          canvas.height = camHeight;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            if (camPattern === 'high-detail') {
              // Render high-entropy colored blocks so uncompressed frames are large and compression is verified.
              for (let y = 0; y < camHeight; y += 16) {
                for (let x = 0; x < camWidth; x += 16) {
                  ctx.fillStyle = `rgb(${(x * 3) % 255}, ${(y * 5) % 255}, ${((x + y) * 7) % 255})`;
                  ctx.fillRect(x, y, 16, 16);
                }
              }
            } else {
              ctx.fillStyle = '#0f172a';
              ctx.fillRect(0, 0, camWidth, camHeight);
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(220, 140, 200, 200);
            }
          }
          return canvas.captureStream(15);
        },
        addEventListener: () => {},
        removeEventListener: () => {},
      };

      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: mediaDevicesMock,
      });
    },
    {
      cameraMode: mode,
      camWidth: width,
      camHeight: height,
      camPattern: pattern,
    },
  );
}

/* Mock /api/v1/scanner/bootstrap with optional server time or error status */
export async function mockScannerBootstrap(
  page: Page,
  options: {
    status?: number;
    serverTime?: string;
    scheduleName?: string;
  } = {},
): Promise<void> {
  const status = options.status ?? 200;
  const serverTime = options.serverTime ?? new Date().toISOString();

  await page.route('**/api/v1/scanner/bootstrap', async (route) => {
    if (status !== 200) {
      await route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Scanner bootstrap failed.' }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          server_time: serverTime,
          active_schedule: {
            id: 1,
            name: options.scheduleName ?? 'Regular Office Schedule',
            working_days: [1, 2, 3, 4, 5],
            morning_in_opens: '07:00:00',
            morning_in_late_after: '08:00:00',
            morning_out_opens: '12:00:00',
            morning_out_closes: '12:20:00',
            afternoon_in_opens: '12:45:00',
            afternoon_start: '13:00:00',
            afternoon_in_late_after: '13:15:00',
            afternoon_out_opens: '18:00:00',
            day_closes: '19:00:00',
            grace_minutes: 0,
          },
          recent_scans: [],
        },
      }),
    });
  });
}

/* Mock /api/v1/scanner/scan with a single result or sequential queue of results */
export async function mockScannerScan(
  page: Page,
  responses: MockScanResult | MockScanResult[],
): Promise<void> {
  const queue = Array.isArray(responses) ? [...responses] : [responses];

  await page.route('**/api/v1/scanner/scan', async (route) => {
    const next = queue.length > 1 ? queue.shift()! : queue[0];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: next }),
    });
  });
}

/* Open the coded scanner route and wait until camera + kiosk are ready */
export async function openScannerReady(
  page: Page,
  code: string = TEST_KIOSK_CODE,
): Promise<void> {
  await page.goto(`/scanner/${code}`);
  await expect(page.getByText('Ready to Scan')).toBeVisible();
  await expect(page.getByText('Waiting for Scan')).toBeVisible();
}

/* Feed a QR token into the virtual camera's BarcodeDetector loop */
export async function emitQrScan(page: Page, token: string): Promise<void> {
  await page.evaluate((nextToken: string) => {
    const win = window as unknown as { __e2ePendingQrToken?: string | null };
    win.__e2ePendingQrToken = nextToken;
  }, token);
}
