import { expect, test } from '@playwright/test';
import {
  buildScanResult,
  emitQrScan,
  installVirtualCamera,
  mockScannerBootstrap,
  mockScannerScan,
  openScannerReady,
} from './scannerTestHelpers';

interface ParsedMultipartFile {
  filename: string;
  contentType: string;
  bytes: Buffer;
}

/* Extract the uploaded `photo` file part from a raw multipart/form-data request buffer */
function extractUploadedPhotoPart(
  body: Buffer,
  contentTypeHeader: string,
): ParsedMultipartFile | null {
  const boundaryMatch = contentTypeHeader.match(/boundary=([^;]+)/i);
  if (!boundaryMatch) return null;
  const boundary = boundaryMatch[1].replace(/^"|"$/g, '');
  const delimiter = Buffer.from(`--${boundary}`);

  let offset = body.indexOf(delimiter);
  while (offset !== -1) {
    const partStart = offset + delimiter.length + 2; // skip \r\n
    const nextOffset = body.indexOf(delimiter, partStart);
    if (nextOffset === -1) break;

    const headerEnd = body.indexOf(Buffer.from('\r\n\r\n'), partStart);
    if (headerEnd !== -1 && headerEnd < nextOffset) {
      const headersText = body.subarray(partStart, headerEnd).toString('utf8');
      if (headersText.includes('name="photo"')) {
        const filenameMatch = headersText.match(/filename="([^"]+)"/i);
        const typeMatch = headersText.match(/Content-Type:\s*([^\r\n]+)/i);
        // Strip trailing \r\n before the next boundary delimiter.
        const fileBytes = body.subarray(headerEnd + 4, nextOffset - 2);
        return {
          filename: filenameMatch?.[1] ?? '',
          contentType: (typeMatch?.[1] ?? '').trim().toLowerCase(),
          bytes: fileBytes,
        };
      }
    }

    offset = nextOffset;
  }

  return null;
}

/* Section F: Kiosk Photo Capture Compression (WebP + JPEG fallback) */
test.describe('Scanner — Photo Capture Compression', () => {
  test('captures and downscales a 1280x960 webcam frame into a compressed WebP/JPEG under 180 KB', async ({
    page,
  }) => {
    await installVirtualCamera(page, 'active', {
      width: 1280,
      height: 960,
      pattern: 'high-detail',
    });
    await mockScannerBootstrap(page, {
      serverTime: '2026-12-26T08:00:00+08:00',
    });

    let capturedFile: ParsedMultipartFile | null = null;
    await page.route('**/api/v1/scanner/scans/601/photo', async (route) => {
      const req = route.request();
      const rawBody = req.postDataBuffer();
      const ct = req.headers()['content-type'] ?? '';
      if (rawBody) {
        capturedFile = extractUploadedPhotoPart(rawBody, ct);
      }

      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            scan_id: 601,
            photo_status: 'captured',
            has_photo: true,
          },
        }),
      });
    });

    await mockScannerScan(
      page,
      buildScanResult({
        intern_name: 'Elena Cruz',
        intern_code: 'OJT-2026-0601',
        scan_id: 601,
      }),
    );

    await openScannerReady(page);
    await emitQrScan(page, 'qr-compress-601');

    await expect(page.getByTestId('photo-countdown-overlay')).toBeVisible();
    await expect(page.getByTestId('photo-countdown-number')).toHaveText('3');
    await expect(page.getByTestId('scanner-photo-status')).toContainText(
      'Photo Captured',
      { timeout: 10_000 },
    );

    expect(capturedFile).not.toBeNull();
    const file = capturedFile!;

    // Must be compressed WebP (or JPEG on engines without WebP canvas encoding), never PNG.
    expect(['image/webp', 'image/jpeg']).toContain(file.contentType);
    if (file.contentType === 'image/webp') {
      expect(file.filename).toBe('scan-601.webp');
      expect(file.bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(file.bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
    } else {
      expect(file.filename).toBe('scan-601.jpg');
      expect(file.bytes[0]).toBe(0xff);
      expect(file.bytes[1]).toBe(0xd8);
    }

    // Compressed payload must be non-empty and under the 180 KB target ceiling.
    expect(file.bytes.length).toBeGreaterThan(500);
    expect(file.bytes.length).toBeLessThanOrEqual(180 * 1024);

    // Decode the uploaded bytes in-browser to confirm downscaling from 1280x960 -> 640x480.
    const dimensions = await page.evaluate(
      async ({ base64, mime }) => {
        const res = await fetch(`data:${mime};base64,${base64}`);
        const blob = await res.blob();
        const bitmap = await createImageBitmap(blob);
        const dims = { width: bitmap.width, height: bitmap.height };
        bitmap.close();
        return dims;
      },
      {
        base64: file.bytes.toString('base64'),
        mime: file.contentType,
      },
    );

    expect(dimensions.width).toBe(640);
    expect(dimensions.height).toBe(480);
  });

  test('falls back to compressed JPEG when canvas.toBlob returns PNG for WebP (Safari/WebKit guard)', async ({
    page,
  }) => {
    await installVirtualCamera(page, 'active', {
      width: 1280,
      height: 960,
      pattern: 'high-detail',
    });

    // Simulate a browser that silently returns image/png when asked for image/webp.
    await page.addInitScript(() => {
      const originalToBlob = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (
        callback: BlobCallback,
        type?: string,
        quality?: unknown,
      ) {
        if (type === 'image/webp') {
          return originalToBlob.call(this, callback, 'image/png');
        }
        return originalToBlob.call(this, callback, type, quality);
      };
    });

    await mockScannerBootstrap(page, {
      serverTime: '2026-12-26T08:05:00+08:00',
    });

    let capturedFile: ParsedMultipartFile | null = null;
    await page.route('**/api/v1/scanner/scans/602/photo', async (route) => {
      const req = route.request();
      const rawBody = req.postDataBuffer();
      const ct = req.headers()['content-type'] ?? '';
      if (rawBody) {
        capturedFile = extractUploadedPhotoPart(rawBody, ct);
      }

      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            scan_id: 602,
            photo_status: 'captured',
            has_photo: true,
          },
        }),
      });
    });

    await mockScannerScan(
      page,
      buildScanResult({
        intern_name: 'Marco Reyes',
        intern_code: 'OJT-2026-0602',
        scan_id: 602,
      }),
    );

    await openScannerReady(page);
    await emitQrScan(page, 'qr-compress-602');

    await expect(page.getByTestId('scanner-photo-status')).toContainText(
      'Photo Captured',
      { timeout: 10_000 },
    );

    expect(capturedFile).not.toBeNull();
    const file = capturedFile!;
    expect(file.filename).toBe('scan-602.jpg');
    expect(file.contentType).toBe('image/jpeg');
    expect(file.bytes[0]).toBe(0xff);
    expect(file.bytes[1]).toBe(0xd8);
    expect(file.bytes.length).toBeLessThanOrEqual(180 * 1024);
  });
});
