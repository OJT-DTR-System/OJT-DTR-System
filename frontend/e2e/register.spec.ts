import { expect, test } from '@playwright/test';

/* Minimal valid 1x1 PNG buffer used for profile photo upload tests */
const TINY_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=',
  'base64',
);

/* Registration E2E flows covering multi-step validation and successful intern submission */
test.describe('Register flow', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/v1/offices**', async (route) => {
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
  });

  test('validates Step 1 fields before advancing', async ({ page }) => {
    await page.goto('/register');

    await page.getByRole('button', { name: /continue/i }).click();

    await expect(page.getByText('Profile photo is required.')).toBeVisible();
    await expect(page.getByText('First name is required.')).toBeVisible();
    await expect(page.getByText('Last name is required.')).toBeVisible();
    await expect(page.getByText('School is required.')).toBeVisible();
  });

  test('completes registration and shows pending approval screen', async ({
    page,
  }) => {
    await page.route('**/api/v1/auth/register', async (route) => {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          message:
            'Registration submitted. Your account is pending administrator approval.',
          user: {
            id: 3,
            name: 'Maria Clara',
            email: 'maria@example.com',
            role: 'intern',
            account_status: 'pending',
            created_at: '2026-12-09T08:00:00+08:00',
          },
        }),
      });
    });

    await page.goto('/register');

    /* Step 1: Profile & Contact */
    await page.getByLabel(/profile photo/i).setInputFiles({
      name: 'avatar.png',
      mimeType: 'image/png',
      buffer: TINY_PNG_BUFFER,
    });
    await page.getByLabel(/first name/i).fill('Maria');
    await page.getByLabel(/last name/i).fill('Clara');

    await page.getByLabel(/school/i).fill('Xavier University');
    await page
      .getByRole('option', {
        name: /Xavier University \(Ateneo de Cagayan\)/i,
      })
      .click();

    await page.getByLabel(/course/i).fill('BSIT');
    await page
      .getByRole('option', {
        name: 'Bachelor of Science in Information Technology (BSIT)',
      })
      .click();

    await page.getByLabel(/office|division/i).selectOption('1');
    await page.getByRole('button', { name: /continue/i }).click();

    /* Step 2: OJT & Account */
    await page.getByLabel(/ojt start date/i).fill('2026-01-12');
    await page.getByLabel(/email address/i).fill('maria@example.com');
    await page.getByLabel(/^password$/i).fill('secret1234');
    await page.getByLabel(/confirm password/i).fill('secret1234');

    await page.getByRole('button', { name: /submit registration/i }).click();

    await expect(
      page.getByRole('heading', {
        name: 'Your registration is pending approval.',
      }),
    ).toBeVisible();
  });
});
