import { expect, test } from '@playwright/test';
import {
  ACTIVE_INTERN,
  installAdminSession,
  paginated,
} from './adminTestHelpers';

const INITIAL_ID_CARD = {
  user_id: 22,
  intern_code: 'OJT-2026-0022',
  full_name: 'Juan Santos Dela Cruz',
  first_name: 'Juan',
  middle_name: 'Santos',
  last_name: 'Dela Cruz',
  school: 'Cebu Technological University',
  course: 'BS Computer Science',
  account_status: 'active',
  qr_code: {
    id: 10,
    token: 'a'.repeat(64),
    is_active: true,
    issued_at: '2026-12-10T08:00:00+08:00',
    revoked_at: null,
    revoke_reason: null,
    issued_by: { id: 1, name: 'DSWD Admin' },
  },
};

/* Admin Intern Directory & QR ID Card Management E2E flows */
test.describe('Admin — Interns & QR ID Cards', () => {
  test.beforeEach(async ({ page }) => {
    await installAdminSession(page);
  });

  test('lists interns in directory and shows intern code, school, and OJT progress', async ({
    page,
  }) => {
    await page.route('**/api/v1/admin/offices**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [
            {
              id: 1,
              name: 'Policy and Plans Division (PPD)',
              is_active: true,
            },
          ],
        }),
      });
    });

    await page.route('**/api/v1/admin/interns**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...paginated([ACTIVE_INTERN]),
          progress_summary: {
            today_completed_dtr: 12,
            ojt_completed_interns: 4,
            total_active_interns: 20,
          },
        }),
      });
    });

    await page.goto('/admin/interns');

    await expect(page.getByText('Dela Cruz, Juan')).toBeVisible();
    await expect(
      page.getByText('Policy and Plans Division (PPD)'),
    ).toBeVisible();
    await expect(page.getByRole('table')).toContainText(/Ongoing/i);
  });

  test('replaces active QR code with required audit reason', async ({ page }) => {
    let currentCard = { ...INITIAL_ID_CARD };
    let replaceBody: Record<string, unknown> | null = null;

    await page.route('**/api/v1/admin/interns/22/id-card', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: currentCard }),
      });
    });

    await page.route('**/api/v1/admin/interns/22/qr/replace', async (route) => {
      replaceBody = route.request().postDataJSON() as Record<string, unknown>;
      const nextQr = {
        ...INITIAL_ID_CARD.qr_code,
        id: 11,
        token: 'b'.repeat(64),
        issued_at: '2026-12-10T09:30:00+08:00',
      };
      currentCard = { ...currentCard, qr_code: nextQr };
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ data: nextQr }),
      });
    });

    await page.goto('/admin/interns/22/id-card');

    await expect(page.getByText('Intern ID Card & QR')).toBeVisible();
    await expect(
      page.getByRole('img', {
        name: /Attendance QR code for Juan Santos Dela Cruz/i,
      }),
    ).toBeVisible();

    await page.getByRole('button', { name: /Replace QR/i }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox').fill('Lost ID card at office');
    await dialog.getByRole('button', { name: /^Replace QR$/i }).click();

    await expect(
      page.getByText(/replacement QR code has been issued/i),
    ).toBeVisible();
    expect(replaceBody).toEqual({ reason: 'Lost ID card at office' });
  });

  test('revokes active QR code and switches to Generate QR state with Print disabled', async ({
    page,
  }) => {
    let currentCard: Record<string, unknown> = { ...INITIAL_ID_CARD };
    let revokeBody: Record<string, unknown> | null = null;

    await page.route('**/api/v1/admin/interns/22/id-card', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: currentCard }),
      });
    });

    await page.route('**/api/v1/admin/interns/22/qr/revoke', async (route) => {
      revokeBody = route.request().postDataJSON() as Record<string, unknown>;
      currentCard = { ...currentCard, qr_code: null };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            ...INITIAL_ID_CARD.qr_code,
            is_active: false,
            revoked_at: '2026-12-10T10:00:00+08:00',
            revoke_reason: String(revokeBody.reason),
          },
        }),
      });
    });

    await page.goto('/admin/interns/22/id-card');

    await page.getByRole('button', { name: /Revoke QR/i }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox').fill('ID reported stolen');
    await dialog.getByRole('button', { name: /^Revoke QR$/i }).click();

    await expect(
      page.getByRole('button', { name: /Generate QR/i }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Print ID Card/i }),
    ).toBeDisabled();
    expect(revokeBody).toEqual({ reason: 'ID reported stolen' });
  });
});
