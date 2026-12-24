import { expect, test } from '@playwright/test';
import {
  installInternSession,
  INTERN_DTR_DATA,
  paginated,
} from './internTestHelpers';

/* Intern Daily Time Record & Correction Request E2E flows (TC-181 to TC-187, TC-195, TC-204) */
test.describe('Intern — DTR & Correction Requests', () => {
  test.beforeEach(async ({ page }) => {
    await installInternSession(page);
  });

  test('displays DTR timestamps, summary totals, date filter validation, and hides Print action', async ({
    page,
  }) => {
    let filteredUrl = '';

    await page.route('**/api/v1/intern/me/correction-requests**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(paginated([])),
      });
    });

    await page.route('**/api/v1/intern/me/dtr**', async (route) => {
      filteredUrl = route.request().url();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: INTERN_DTR_DATA }),
      });
    });

    await page.goto('/intern/dtr');

    await expect(
      page.getByRole('heading', { name: 'Daily Time Record' }),
    ).toBeVisible();
    await expect(page.getByText('Present: 1')).toBeVisible();
    await expect(page.getByText('Holiday: 1')).toBeVisible();
    await expect(page.getByRole('table')).toContainText('7:58 AM');
    await expect(page.getByRole('table')).toContainText('5:01 PM');

    /* Verify intern print action is removed per §5.1 */
    await expect(
      page.getByRole('button', { name: /print/i }),
    ).toHaveCount(0);

    /* Filter valid date range */
    await page.getByLabel('From date').fill('2026-12-01');
    await page.getByLabel('To date').fill('2026-12-10');
    await expect
      .poll(() => filteredUrl)
      .toContain('/intern/me/dtr?from=2026-12-01&to=2026-12-10');

    /* Block invalid reversed date range */
    await page.getByLabel('From date').fill('2026-12-20');
    await expect(page.getByRole('alert')).toContainText(
      'End date must be on or after the start date.',
    );
  });

  test('TC-181 / TC-182 / TC-185 / TC-187 / TC-204: submits correction request with reason validation, keeps DTR unchanged, and cancels pending request', async ({
    page,
  }) => {
    let submittedPayload: Record<string, unknown> | null = null;
    let cancelledId = 0;
    let requests: Array<Record<string, unknown>> = [];

    await page.route('**/api/v1/intern/me/dtr**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: INTERN_DTR_DATA }),
      });
    });

    /* Register broad /correction-requests route FIRST (LIFO) */
    await page.route('**/api/v1/intern/me/correction-requests**', async (route) => {
      if (route.request().method() === 'POST') {
        submittedPayload = route.request().postDataJSON() as Record<
          string,
          unknown
        >;
        const created = {
          id: 701,
          reference_code: 'CR-2026-0701',
          intern_profile_id: 202,
          work_date: submittedPayload.work_date,
          scan_type: submittedPayload.scan_type,
          scan_type_label: 'Afternoon Time-Out',
          request_type: submittedPayload.request_type,
          current_time: '17:01',
          current_time_display: '5:01 PM',
          requested_time: submittedPayload.requested_time,
          requested_time_display: '5:00 PM',
          reason: submittedPayload.reason,
          status: 'pending',
          admin_notes: null,
          reviewed_by: null,
          reviewer: null,
          reviewed_at: null,
          applied_attendance_day_id: null,
          created_at: '2026-12-16T18:00:00+08:00',
        };
        requests = [created];
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ data: created }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(paginated(requests)),
      });
    });

    await page.route('**/api/v1/intern/me/correction-requests/701', async (route) => {
      if (route.request().method() === 'DELETE') {
        cancelledId = 701;
        requests = requests.map((item) => ({ ...item, status: 'cancelled' }));
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Cancelled' }),
        });
        return;
      }
      await route.fallback();
    });

    await page.goto('/intern/dtr');
    await expect(page.getByText('Present: 1')).toBeVisible();

    await page
      .getByRole('button', { name: 'Request Correction', exact: true })
      .click();
    const dialog = page.getByRole('dialog', {
      name: /Request Attendance Correction/i,
    });

    /* Short reason must be rejected client-side (TC-185) */
    await dialog.getByLabel(/Reason \/ Explanation/i).fill('abc');
    await dialog.getByRole('button', { name: /Submit Request/i }).click();
    await expect(dialog.getByRole('alert')).toContainText(
      /at least 5 characters/i,
    );
    expect(submittedPayload).toBeNull();

    /* Submit valid correction request */
    await dialog.getByLabel(/Attendance Date/i).fill('2026-12-14');
    await dialog.getByLabel(/Requested Time/i).fill('17:00');
    await dialog
      .getByLabel(/Reason \/ Explanation/i)
      .fill('Scanner queued my tap slightly late.');
    await dialog.getByRole('button', { name: /Submit Request/i }).click();

    await expect.poll(() => submittedPayload).not.toBeNull();
    await expect(
      page.getByText(/Pending – For In-Person Verification/i),
    ).toBeVisible();

    /* Official DTR remains unchanged while request is pending (TC-187) */
    await expect(page.getByRole('table')).toContainText('5:01 PM');

    /* Cancel pending request (TC-204) */
    await page.getByRole('button', { name: /^Cancel$/i }).click();
    await expect.poll(() => cancelledId).toBe(701);
    await expect(
      page.getByText('Pending correction request cancelled.'),
    ).toBeVisible();
  });

  test('TC-195: duplicate pending correction request displays backend conflict alert', async ({
    page,
  }) => {
    await page.route('**/api/v1/intern/me/dtr**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: INTERN_DTR_DATA }),
      });
    });

    await page.route('**/api/v1/intern/me/correction-requests**', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 422,
          contentType: 'application/json',
          body: JSON.stringify({
            message:
              'A pending correction request already exists for this date and session.',
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(paginated([])),
      });
    });

    await page.goto('/intern/dtr');
    await page
      .getByRole('button', { name: 'Request Correction', exact: true })
      .click();
    const dialog = page.getByRole('dialog', {
      name: /Request Attendance Correction/i,
    });

    await dialog.getByLabel(/Attendance Date/i).fill('2026-12-14');
    await dialog
      .getByLabel(/Reason \/ Explanation/i)
      .fill('Duplicate request test.');
    await dialog.getByRole('button', { name: /Submit Request/i }).click();

    await expect(dialog.getByRole('alert')).toContainText(
      /already exists for this date and session/i,
    );
  });
});
