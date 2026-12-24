import { expect, test } from '@playwright/test';
import { installAdminSession, paginated } from './adminTestHelpers';

const MOCK_HOLIDAY = {
  id: 1,
  holiday_date: '2026-12-25',
  name: 'Christmas Day',
  type: 'regular',
  type_label: 'Regular Holiday',
  attendance_required: false,
  counts_toward_hours: false,
  notes: 'National holiday',
  created_at: '2026-12-01T08:00:00+08:00',
  updated_at: '2026-12-01T08:00:00+08:00',
};

const MOCK_CANDIDATE = {
  id: 10,
  holiday_date: '2026-12-30',
  name: 'Rizal Day',
  suggested_type: 'regular',
  suggested_type_label: 'Regular Holiday',
  source: 'nager_date',
  source_ref: 'https://date.nager.at/api/v3/PublicHolidays/2026/PH',
  detected_at: '2026-12-01T02:00:00+08:00',
  status: 'pending',
  status_label: 'Pending',
  reviewed_at: null,
  holiday_id: null,
};

const MOCK_AUDIT_ENTRY = {
  id: 88,
  action: 'attendance.corrected',
  subject_type: 'App\\Models\\AttendanceScan',
  subject_id: 9001,
  reason: 'Verified arrival on physical logbook',
  ip_address: '127.0.0.1',
  old_values: { recorded_time: '08:25' },
  new_values: { recorded_time: '08:00' },
  actor: {
    id: 1,
    name: 'DSWD Admin',
    email: 'admin@dswd.gov.ph',
  },
  created_at: '2026-12-18T09:15:00+08:00',
};

/* Admin Holidays Management & Audit Trail E2E flows (TC-118, TC-142, TC-201) */
test.describe('Admin — Holidays & Audit Logs', () => {
  test.beforeEach(async ({ page }) => {
    await installAdminSession(page);
  });

  test('TC-118: switches holiday tabs, confirms candidate, adds holiday, and requires reason for removal', async ({
    page,
  }) => {
    let createdPayload: Record<string, unknown> | null = null;
    let deletedReason = '';
    let confirmedId = 0;

    /* Register broad /admin/holidays route FIRST (Playwright matches routes LIFO) */
    await page.route('**/api/v1/admin/holidays**', async (route) => {
      if (route.request().method() === 'POST') {
        createdPayload = route.request().postDataJSON() as Record<
          string,
          unknown
        >;
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              ...MOCK_HOLIDAY,
              id: 2,
              name: String(createdPayload.name),
              type: String(createdPayload.type),
            },
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: [MOCK_HOLIDAY] }),
      });
    });

    await page.route('**/api/v1/admin/holidays/1', async (route) => {
      if (route.request().method() === 'DELETE') {
        const body = route.request().postDataJSON() as { reason: string };
        deletedReason = body.reason;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Holiday removed.' }),
        });
        return;
      }
      await route.fallback();
    });

    await page.route('**/api/v1/admin/holidays/candidates**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: [MOCK_CANDIDATE] }),
      });
    });

    await page.route('**/api/v1/admin/holidays/candidates/10/confirm', async (route) => {
      confirmedId = 10;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            ...MOCK_HOLIDAY,
            id: 3,
            holiday_date: '2026-12-30',
            name: 'Rizal Day',
          },
        }),
      });
    });

    await page.route('**/api/v1/admin/holidays/detect', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            years: [2026, 2027],
            fetched: 12,
            inserted: 2,
            skipped: 10,
            errors: [],
            status: 'ok',
          },
        }),
      });
    });

    await page.goto('/admin/holidays');

    await expect(
      page.getByRole('tab', { name: /^calendar$/i }),
    ).toHaveAttribute('aria-selected', 'true');

    /* Trigger Nager.Date holiday check */
    await page.getByRole('button', { name: /check for holidays/i }).click();
    await expect(
      page.getByText(/found 2 new philippine holiday candidates/i),
    ).toBeVisible();

    /* Confirm pending holiday candidate */
    await page.getByRole('tab', { name: /pending holidays/i }).click();
    await expect(page.getByText('Rizal Day')).toBeVisible();
    await page.getByRole('button', { name: /^confirm$/i }).click();
    await expect.poll(() => confirmedId).toBe(10);

    /* Add a custom office suspension holiday */
    await page.getByRole('button', { name: /add holiday/i }).click();
    await page.getByLabel(/holiday name/i).fill('Office Suspension');
    await page.getByLabel(/^holiday type$/i).selectOption('office_suspension');
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /add holiday/i })
      .click();
    await expect.poll(() => createdPayload).not.toBeNull();
    expect(createdPayload?.name).toBe('Office Suspension');

    /* Remove confirmed holiday with required audit reason */
    await page.getByRole('tab', { name: /confirmed holidays/i }).click();
    await page.getByRole('button', { name: /remove christmas day/i }).click();
    await page
      .getByLabel(/reason for removal/i)
      .fill('Duplicate holiday entry removed');
    await page.getByRole('button', { name: /^remove holiday$/i }).click();
    await expect.poll(() => deletedReason).toBe('Duplicate holiday entry removed');
  });

  test('TC-142 / TC-201: Audit Logs page displays actor, reason, and before/after diff modal', async ({
    page,
  }) => {
    await page.route('**/api/v1/admin/audit-logs**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...paginated([MOCK_AUDIT_ENTRY]),
          available_actions: ['attendance.corrected', 'registration.approved'],
          actors: [{ id: 1, name: 'DSWD Admin', email: 'admin@dswd.gov.ph' }],
        }),
      });
    });

    await page.goto('/admin/audit-logs');

    await expect(page.getByText('Attendance Corrected')).toBeVisible();
    await expect(page.getByText('DSWD Admin').first()).toBeVisible();
    await expect(
      page.getByText('Verified arrival on physical logbook'),
    ).toBeVisible();

    /* Open detail modal and confirm before/after values are preserved */
    await page
      .getByRole('button', { name: /view|details|inspect/i })
      .first()
      .click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Audit Entry #88');
    await expect(dialog).toContainText('08:25');
    await expect(dialog).toContainText('08:00');
    await expect(dialog).toContainText('Verified arrival on physical logbook');
  });
});
