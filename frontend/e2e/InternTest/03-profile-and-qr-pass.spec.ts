import { expect, test } from '@playwright/test';
import {
  installInternSession,
  INTERN_QR_CARD,
} from './internTestHelpers';

/* Intern Profile & Digital QR ID Pass E2E flows */
test.describe('Intern — Profile & QR Pass', () => {
  test.beforeEach(async ({ page }) => {
    await installInternSession(page);
  });

  test('displays intern ID number, profile info, and active QR attendance pass', async ({
    page,
  }) => {
    await page.route('**/api/v1/intern/me/qr', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: INTERN_QR_CARD }),
      });
    });

    await page.route('**/api/v1/intern/id-template', async (route) => {
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Default template' }),
      });
    });

    await page.goto('/intern/profile');

    await expect(page.getByText('OJT-2026-0022').first()).toBeVisible();
    await expect(
      page.getByText('Cebu Technological University').first(),
    ).toBeVisible();
    await expect(page.getByText('BS Computer Science').first()).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Print ID Card/i }),
    ).toHaveCount(0);
  });

  test('shows error state with retry action when QR pass fails to load', async ({
    page,
  }) => {
    let calls = 0;

    await page.route('**/api/v1/intern/me/qr', async (route) => {
      calls += 1;
      if (calls === 1) {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'QR service temporarily unavailable' }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: INTERN_QR_CARD }),
      });
    });

    await page.goto('/intern/profile');

    await expect(page.getByText('Unable to load your ID & QR')).toBeVisible();
    await page.getByRole('button', { name: /try again|retry/i }).click();
    await expect(page.getByText('OJT-2026-0022').first()).toBeVisible();
  });
});
