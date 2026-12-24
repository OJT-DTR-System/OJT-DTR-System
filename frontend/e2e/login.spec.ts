import { expect, test } from '@playwright/test';

/* Login E2E flows with intercepted API responses so tests run reliably without mutating local DB */
test.describe('Login flow', () => {
  test('validates required fields before submitting', async ({ page }) => {
    await page.goto('/login');

    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page.getByText('Email is required.')).toBeVisible();
    await expect(page.getByText('Password is required.')).toBeVisible();
  });

  test('shows error alert on invalid credentials', async ({ page }) => {
    await page.route('**/api/v1/auth/login', async (route) => {
      await route.fulfill({
        status: 422,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Invalid email or password.' }),
      });
    });

    await page.goto('/login');
    await page.getByLabel(/email address/i).fill('wrong@example.com');
    await page.getByLabel(/^password$/i).fill('wrongpass');
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page.getByRole('alert')).toContainText(
      'Invalid email or password.',
    );
  });

  test('redirects pending intern to pending approval page', async ({ page }) => {
    await page.route('**/api/v1/auth/login', async (route) => {
      await route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({
          message: 'Your registration is pending administrator approval.',
          account_status: 'pending',
        }),
      });
    });

    await page.goto('/login');
    await page.getByLabel(/email address/i).fill('pending@example.com');
    await page.getByLabel(/^password$/i).fill('secret1234');
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page).toHaveURL(/\/pending-approval/);
    await expect(
      page.getByRole('heading', {
        name: 'Your registration is pending approval.',
      }),
    ).toBeVisible();
  });

  test('logs in as admin and navigates to /admin', async ({ page }) => {
    /* Catch-all FIRST (Playwright matches LIFO) so un-stubbed dashboard/header queries never return 401 from live backend */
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
          token: 'e2e-admin-token',
          user: {
            id: 1,
            name: 'DSWD Admin',
            email: 'admin@example.com',
            role: 'admin',
            account_status: 'active',
            created_at: '2026-12-09T08:00:00+08:00',
          },
        }),
      });
    });

    await page.goto('/login');
    await page.getByLabel(/email address/i).fill('admin@example.com');
    await page.getByLabel(/^password$/i).fill('secret1234');
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page).toHaveURL(/\/admin/);
    await expect(
      page.getByRole('heading', { name: 'Hi DSWD Admin' }),
    ).toBeVisible();
  });
});
