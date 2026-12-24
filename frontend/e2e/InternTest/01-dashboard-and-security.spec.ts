import { expect, test } from '@playwright/test';
import {
  installInternSession,
  INTERN_DASHBOARD_DATA,
} from './internTestHelpers';

/* Intern Dashboard & Role-Guard Security E2E flows (TC-95, TC-96) */
test.describe('Intern — Dashboard & Access Control', () => {
  test.beforeEach(async ({ page }) => {
    await installInternSession(page);
    await page.route('**/api/v1/intern/me/dashboard', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: INTERN_DASHBOARD_DATA }),
      });
    });
  });

  test('displays OJT progress, today sessions with Late indicator, and recent attendance', async ({
    page,
  }) => {
    await page.goto('/intern');

    await expect(page.getByText(/96h|96\s*\/\s*480|20%/i).first()).toBeVisible();
    await expect(page.getByText('8:12 AM').first()).toBeVisible();
    await expect(page.getByText('12:05 PM').first()).toBeVisible();
    await expect(page.getByText(/^Late$/i).first()).toBeVisible();
  });

  test('TC-95 / TC-96: redirects intern away from protected /admin routes back to /intern', async ({
    page,
  }) => {
    for (const restrictedPath of [
      '/admin',
      '/admin/registrations',
      '/admin/attendance',
      '/admin/audit-logs',
    ]) {
      await page.goto(restrictedPath);
      await expect(page).toHaveURL(/\/intern$/);
    }
  });
});
