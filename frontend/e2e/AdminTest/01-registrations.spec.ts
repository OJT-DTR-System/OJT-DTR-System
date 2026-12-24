import { expect, test } from '@playwright/test';
import {
  installAdminSession,
  paginated,
  PENDING_APPLICANT,
} from './adminTestHelpers';

/* Admin Registration Review E2E flows: approve, reject with required reason, and error retry */
test.describe('Admin — Registrations', () => {
  test.beforeEach(async ({ page }) => {
    await installAdminSession(page);
  });

  test('lists pending applicant and approves via confirmation dialog', async ({
    page,
  }) => {
    let approved = false;

    await page.route('**/api/v1/admin/registrations/10/approve', async (route) => {
      approved = true;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            ...PENDING_APPLICANT,
            account_status: 'active',
            intern_profile: {
              ...PENDING_APPLICANT.intern_profile,
              intern_code: 'OJT-2026-0001',
              approved_at: '2026-12-10T10:00:00+08:00',
            },
          },
        }),
      });
    });

    await page.route('**/api/v1/admin/registrations**', async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(paginated(approved ? [] : [PENDING_APPLICANT])),
      });
    });

    await page.goto('/admin/registrations');

    await expect(page.getByText('Clara, Maria')).toBeVisible();
    await expect(page.getByText('480 hrs')).toBeVisible();

    await page.getByRole('button', { name: /actions for clara, maria/i }).click();
    await page.getByRole('menuitem', { name: /approve applicant/i }).click();

    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: /approve intern/i }).click();

    await expect(
      page.getByText(/Approved Maria Clara \(OJT-2026-0001\)/),
    ).toBeVisible();
    await expect(page.getByText('No pending registrations')).toBeVisible();
  });

  test('requires a rejection reason before rejecting an applicant', async ({
    page,
  }) => {
    let capturedReason = '';

    await page.route('**/api/v1/admin/registrations/10/reject', async (route) => {
      const body = route.request().postDataJSON() as { reason: string };
      capturedReason = body.reason;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            ...PENDING_APPLICANT,
            account_status: 'rejected',
            intern_profile: {
              ...PENDING_APPLICANT.intern_profile,
              rejection_reason: body.reason,
            },
          },
        }),
      });
    });

    await page.route('**/api/v1/admin/registrations**', async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          paginated(capturedReason ? [] : [PENDING_APPLICANT]),
        ),
      });
    });

    await page.goto('/admin/registrations');
    await expect(page.getByText('Clara, Maria')).toBeVisible();

    await page.getByRole('button', { name: /actions for clara, maria/i }).click();
    await page.getByRole('menuitem', { name: /^reject$/i }).click();

    const dialog = page.getByRole('dialog');
    const confirmBtn = dialog.getByRole('button', {
      name: /reject application/i,
    });
    await expect(confirmBtn).toBeDisabled();

    await dialog
      .getByLabel(/reason for rejection/i)
      .fill('Incomplete endorsement letter');
    await expect(confirmBtn).toBeEnabled();
    await confirmBtn.click();

    await expect(
      page.getByText(/Rejected registration for Maria Clara/),
    ).toBeVisible();
    expect(capturedReason).toBe('Incomplete endorsement letter');
  });

  test('shows error alert with retry when registrations fail to load', async ({
    page,
  }) => {
    await page.route('**/api/v1/admin/registrations**', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Server unavailable' }),
      });
    });

    await page.goto('/admin/registrations');

    await expect(page.getByText('Unable to load records')).toBeVisible();
    await expect(page.getByText('Server unavailable')).toBeVisible();
    await expect(page.getByRole('button', { name: /try again/i })).toBeVisible();
  });
});
