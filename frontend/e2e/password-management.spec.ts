import { expect, test } from '@playwright/test';
import {
  ACTIVE_INTERN,
  installAdminSession,
} from './AdminTest/adminTestHelpers';
import { INTERN_DASHBOARD_DATA } from './InternTest/internTestHelpers';

/* Password recovery, admin reset, forced password change & admin password rotation E2E flows */
test.describe('Password Management E2E flows', () => {
  test('intern navigates from login to forgot-password and submits request', async ({
    page,
  }) => {
    let submittedEmail: string | null = null;

    await page.route('**/api/v1/auth/forgot-password', async (route) => {
      const payload = route.request().postDataJSON() as { email?: string };
      submittedEmail = payload.email ?? null;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          message:
            'If an active intern account matches that email, the administrator has been notified. Please coordinate with the admin to receive your temporary password.',
        }),
      });
    });

    await page.goto('/login');
    await page.getByRole('link', { name: /forgot password\?/i }).click();

    await expect(page).toHaveURL(/\/forgot-password/);
    await expect(
      page.getByRole('heading', { name: 'Request Password Reset' }),
    ).toBeVisible();

    await page.getByLabel(/email address/i).fill('juan@example.com');
    await page.getByRole('button', { name: /notify administrator/i }).click();

    await expect(page.getByText(/request submitted/i)).toBeVisible();
    await expect(page.getByText(/coordinate with the admin/i)).toBeVisible();
    expect(submittedEmail).toBe('juan@example.com');

    await page.getByRole('link', { name: /back to sign in/i }).click();
    await expect(page).toHaveURL(/\/login/);
  });

  test('intern with temporary password is forced to /change-password and unlocked after update', async ({
    page,
  }) => {
    let mustChange = true;
    const baseIntern = {
      id: 22,
      name: 'Juan Dela Cruz',
      email: 'juan@example.com',
      role: 'intern',
      account_status: 'active',
      created_at: '2026-12-02T08:00:00+08:00',
    };

    await page.route('**/api/v1/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: [] }),
      });
    });

    await page.route('**/api/v1/auth/login', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          token: 'e2e-temp-token',
          user: { ...baseIntern, must_change_password: true },
        }),
      });
    });

    await page.route('**/api/v1/auth/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: { ...baseIntern, must_change_password: mustChange },
        }),
      });
    });

    await page.route('**/api/v1/auth/change-password', async (route) => {
      mustChange = false;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          message: 'Password updated successfully.',
          user: { ...baseIntern, must_change_password: false },
        }),
      });
    });

    await page.route('**/api/v1/intern/me/dashboard', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: INTERN_DASHBOARD_DATA }),
      });
    });

    await page.goto('/login');
    await page.getByLabel(/email address/i).fill('juan@example.com');
    await page.getByLabel(/^password$/i).fill('TempPass1234');
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page).toHaveURL(/\/change-password/);
    await expect(
      page.getByRole('heading', { name: 'Set a New Password' }),
    ).toBeVisible();

    // Direct navigation to /intern while flagged redirects back to /change-password.
    await page.goto('/intern');
    await expect(page).toHaveURL(/\/change-password/);

    await page.getByLabel(/^temporary password$/i).fill('TempPass1234');
    await page.getByLabel(/^new password$/i).fill('NewStrongPass2026');
    await page.getByLabel(/^confirm new password$/i).fill('NewStrongPass2026');
    await page.getByRole('button', { name: /update password/i }).click();

    await expect(page).toHaveURL(/\/intern$/);
    await expect(
      page.getByRole('heading', { name: 'My OJT Dashboard' }),
    ).toBeVisible();
  });

  test('admin resets intern password and sees one-time temporary password', async ({
    page,
  }) => {
    await installAdminSession(page);
    let internState = { ...ACTIVE_INTERN, must_change_password: false };

    await page.route('**/api/v1/admin/offices**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: [] }),
      });
    });

    await page.route('**/api/v1/admin/interns/22', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: internState }),
      });
    });

    await page.route(
      '**/api/v1/admin/interns/22/reset-password',
      async (route) => {
        internState = { ...ACTIVE_INTERN, must_change_password: true };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            message:
              'Intern password has been reset. Share the temporary password securely with the intern.',
            temporary_password: 'XyZ987654321',
            user: internState,
          }),
        });
      },
    );

    await page.goto('/admin/interns/22');

    await page.getByRole('button', { name: /reset password/i }).click();
    const dialog = page.getByRole('dialog');
    await expect(
      dialog.getByRole('heading', { name: 'Reset Intern Password' }),
    ).toBeVisible();

    await dialog
      .getByLabel(/reason for reset/i)
      .fill('Intern verified identity at HR desk.');
    await dialog.getByRole('button', { name: /^reset password$/i }).click();

    await expect(
      dialog.getByRole('heading', { name: 'Temporary Password Issued' }),
    ).toBeVisible();
    await expect(dialog.getByText('XyZ987654321')).toBeVisible();

    await dialog.getByRole('button', { name: /^done$/i }).click();
    await expect(dialog).toBeHidden();
    await expect(
      page.getByText(/temporary password active/i),
    ).toBeVisible();
  });

  test('admin changes own password from Settings page', async ({ page }) => {
    await installAdminSession(page);

    await page.route('**/api/v1/auth/change-password', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          message: 'Password updated successfully.',
          user: {
            id: 1,
            name: 'DSWD Admin',
            email: 'admin@dswd.gov.ph',
            role: 'admin',
            account_status: 'active',
            must_change_password: false,
            created_at: '2026-12-01T08:00:00+08:00',
          },
        }),
      });
    });

    await page.goto('/admin/settings');
    await page.getByRole('button', { name: /change password/i }).click();

    await page.getByLabel(/^current password$/i).fill('OldAdminPass123');
    await page.getByLabel(/^new password$/i).fill('NewAdminPass456');
    await page.getByLabel(/^confirm new password$/i).fill('NewAdminPass456');
    await page.getByRole('button', { name: /save password/i }).click();

    await expect(
      page.getByText('Password updated successfully.'),
    ).toBeVisible();
  });
});
