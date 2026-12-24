import { expect, test } from '@playwright/test';
import {
  ACTIVE_INTERN,
  installAdminSession,
  paginated,
  TINY_IMAGE_BUFFER,
} from './adminTestHelpers';

const SAMPLE_INCOMPLETE_DAY = {
  id: 501,
  work_date: '2026-06-08',
  arrangement: 'full_day',
  status: 'incomplete',
  rendered_minutes: 0,
  rendered_hours: 0,
  intern: {
    id: 202,
    intern_code: 'OJT-2026-0022',
    full_name: 'Juan Dela Cruz',
    school: 'UP Diliman',
    course: 'BSCS',
  },
  morning_in: {
    id: 9001,
    recorded_at: '2026-06-08T08:25:00+08:00',
    recorded_time: '8:25 AM',
    recorded_time_24: '08:25',
    is_late: true,
    method: 'qr',
    reason: null,
  },
  morning_out: null,
  afternoon_in: null,
  afternoon_out: null,
  scans: [
    {
      id: 9001,
      scan_type: 'morning_in',
      recorded_at: '2026-06-08T08:25:00+08:00',
      recorded_time: '8:25 AM',
      recorded_time_24: '08:25',
      method: 'qr',
      is_late: true,
      is_voided: false,
      corrects_scan_id: null,
      reason: null,
      recorded_by_name: 'DSWD Admin',
      created_at: '2026-06-08T08:25:00+08:00',
    },
  ],
};

/* Admin Attendance Management, Scan Photos, Manual Entry, Arrangements & Correction Requests */
test.describe('Admin — Attendance, Photos & Correction Requests', () => {
  test.beforeEach(async ({ page }) => {
    await installAdminSession(page);
  });

  test('TC-108 / TC-142: filters incomplete records, inspects daily view, and saves audited correction with required reason', async ({
    page,
  }) => {
    let correctionBody: Record<string, unknown> | null = null;
    let incompleteFilterRequested = false;

    /* Register broad /admin/attendance route FIRST (Playwright matches routes LIFO) */
    await page.route('**/api/v1/admin/attendance**', async (route) => {
      if (route.request().url().includes('incomplete_only=true')) {
        incompleteFilterRequested = true;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(paginated([SAMPLE_INCOMPLETE_DAY])),
      });
    });

    await page.route('**/api/v1/admin/attendance/correction-requests**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...paginated([]), pending_count: 0 }),
      });
    });

    await page.route('**/api/v1/admin/attendance/9001/correct', async (route) => {
      correctionBody = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            ...SAMPLE_INCOMPLETE_DAY,
            morning_in: {
              ...SAMPLE_INCOMPLETE_DAY.morning_in,
              id: 9002,
              recorded_time: '8:00 AM',
              recorded_time_24: '08:00',
              is_late: false,
              method: 'correction',
              reason: String(correctionBody.reason),
            },
          },
        }),
      });
    });

    await page.goto('/admin/attendance');

    await expect(page.getByText('Juan Dela Cruz')).toBeVisible();
    await expect(page.getByRole('table')).toContainText('8:25 AM');

    await page.getByLabel(/Incomplete only/i).click();
    await expect.poll(() => incompleteFilterRequested).toBe(true);

    await page.getByRole('button', { name: /View Day/i }).click();
    const dailyDialog = page.getByRole('dialog', { name: /Juan Dela Cruz/i });
    await expect(dailyDialog).toContainText('Effective Session Slots');
    await expect(dailyDialog).toContainText('Audit / Scan History (1)');

    await dailyDialog.getByRole('button', { name: /^Correct$/i }).click();
    const correctDialog = page.getByRole('dialog', {
      name: /Correct Attendance Scan/i,
    });

    /* Verify reason validation blocks empty submission */
    await correctDialog
      .getByRole('button', { name: /Save Correction/i })
      .click();
    await expect(correctDialog).toContainText(
      /Reason is required and must be at least 5 characters/i,
    );
    expect(correctionBody).toBeNull();

    await correctDialog.getByLabel(/New Time/i).fill('08:00');
    await correctDialog
      .getByLabel(/Reason for Correction/i)
      .fill('Verified arrival on office logbook');
    await correctDialog
      .getByRole('button', { name: /Save Correction/i })
      .click();

    await expect(page.getByRole('status')).toContainText(
      /Saved attendance correction for Juan Dela Cruz/i,
    );
    expect(correctionBody).toEqual({
      is_voided: false,
      recorded_time: '08:00',
      reason: 'Verified arrival on office logbook',
    });
  });

  test('TC-106: Missing / Incomplete tab prefills Add Manual dialog and saves entry with reason', async ({
    page,
  }) => {
    let manualPayload: Record<string, unknown> | null = null;

    /* Register broad /admin/attendance route FIRST (Playwright matches routes LIFO) */
    await page.route('**/api/v1/admin/attendance**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(paginated([])),
      });
    });

    await page.route('**/api/v1/admin/attendance/correction-requests**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...paginated([]), pending_count: 0 }),
      });
    });

    await page.route('**/api/v1/admin/interns**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(paginated([ACTIVE_INTERN], 100)),
      });
    });

    await page.route('**/api/v1/admin/attendance/missing**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            date: '2026-06-08',
            is_holiday: false,
            holiday_name: null,
            is_working_day: true,
            records: [
              {
                type: 'incomplete',
                attendance_day_id: 501,
                intern: SAMPLE_INCOMPLETE_DAY.intern,
                arrangement: 'full_day',
                status: 'incomplete',
                missing_sessions: [
                  'morning_out',
                  'afternoon_in',
                  'afternoon_out',
                ],
                existing_slots: {
                  morning_in: SAMPLE_INCOMPLETE_DAY.morning_in,
                  morning_out: null,
                  afternoon_in: null,
                  afternoon_out: null,
                },
              },
            ],
          },
        }),
      });
    });

    await page.route('**/api/v1/admin/attendance/manual', async (route) => {
      manualPayload = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ data: SAMPLE_INCOMPLETE_DAY }),
      });
    });

    await page.goto('/admin/attendance');

    await page.getByRole('tab', { name: /Missing \/ Incomplete/i }).click();
    await expect(page.getByText('Juan Dela Cruz')).toBeVisible();
    await page.getByRole('button', { name: /^Add Manual$/i }).click();

    const dialog = page.getByRole('dialog', {
      name: /Add Manual Attendance Entry/i,
    });
    await expect(dialog.getByLabel(/^Intern$/i)).toHaveValue('202');
    await expect(dialog.getByLabel(/Session/i)).toHaveValue('morning_out');

    await dialog.getByLabel(/Reason/i).fill('Scanner offline during lunch out');
    await dialog.getByRole('button', { name: /Save Manual Entry/i }).click();

    await expect(page.getByRole('status')).toContainText(
      /Recorded manual attendance for Juan Dela Cruz/i,
    );
    expect(manualPayload).toMatchObject({
      intern_profile_id: 202,
      work_date: '2026-06-08',
      scan_type: 'morning_out',
      reason: 'Scanner offline during lunch out',
    });
  });

  test('TC-188 / TC-189 / TC-191 / TC-192: approves and rejects intern correction requests with required rejection reason', async ({
    page,
  }) => {
    let approvedPayload: Record<string, unknown> | null = null;
    let rejectedPayload: Record<string, unknown> | null = null;

    let requests = [
      {
        id: 501,
        reference_code: 'CR-2026-0501',
        intern_profile_id: 202,
        intern: {
          id: 202,
          intern_code: 'OJT-2026-0022',
          full_name: 'Juan Dela Cruz',
        },
        work_date: '2026-12-18',
        scan_type: 'afternoon_out',
        scan_type_label: 'Afternoon Time-Out',
        request_type: 'change',
        current_time: '13:05',
        current_time_display: '1:05 PM',
        requested_time: '17:00',
        requested_time_display: '5:00 PM',
        reason: 'Accidental early scan after lunch.',
        status: 'pending',
        admin_notes: null,
        reviewed_by: null,
        reviewer: null,
        reviewed_at: null,
        applied_attendance_day_id: null,
        created_at: '2026-12-18T18:10:00+08:00',
      },
      {
        id: 502,
        reference_code: 'CR-2026-0502',
        intern_profile_id: 202,
        intern: {
          id: 202,
          intern_code: 'OJT-2026-0022',
          full_name: 'Maria Clara',
        },
        work_date: '2026-12-17',
        scan_type: 'morning_in',
        scan_type_label: 'Morning Time-In',
        request_type: 'add',
        current_time: null,
        current_time_display: null,
        requested_time: '08:00',
        requested_time_display: '8:00 AM',
        reason: 'Forgot to scan in the morning.',
        status: 'pending',
        admin_notes: null,
        reviewed_by: null,
        reviewer: null,
        reviewed_at: null,
        applied_attendance_day_id: null,
        created_at: '2026-12-17T18:10:00+08:00',
      },
    ];

    /* Register broad /admin/attendance route FIRST (Playwright matches routes LIFO) */
    await page.route('**/api/v1/admin/attendance**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(paginated([])),
      });
    });

    await page.route(
      '**/api/v1/admin/attendance/correction-requests**',
      async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ...paginated(requests),
            pending_count: requests.length,
          }),
        });
      },
    );

    await page.route(
      '**/api/v1/admin/attendance/correction-requests/501/approve',
      async (route) => {
        approvedPayload = route.request().postDataJSON() as Record<
          string,
          unknown
        >;
        requests = requests.filter((r) => r.id !== 501);
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: { id: 501, status: 'approved' } }),
        });
      },
    );

    await page.route(
      '**/api/v1/admin/attendance/correction-requests/502/reject',
      async (route) => {
        rejectedPayload = route.request().postDataJSON() as Record<
          string,
          unknown
        >;
        requests = requests.filter((r) => r.id !== 502);
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: { id: 502, status: 'rejected' } }),
        });
      },
    );

    await page.goto('/admin/attendance');
    await page.getByRole('tab', { name: /Correction Requests/i }).click();

    await expect(
      page.getByText('Accidental early scan after lunch.'),
    ).toBeVisible();

    /* Approve first request with admin verification note */
    await page.getByRole('button', { name: /^Approve$/i }).first().click();
    const approveDialog = page.getByRole('dialog', {
      name: /Approve Correction Request/i,
    });
    await approveDialog
      .getByLabel(/Admin Notes/i)
      .fill('Verified in person with logbook.');
    await approveDialog
      .getByRole('button', { name: /Approve & Apply/i })
      .click();

    await expect.poll(() => approvedPayload).not.toBeNull();
    expect(approvedPayload?.recorded_time).toBe('17:00');

    /* Reject second request and verify rejection reason is required */
    await page.getByRole('button', { name: /^Reject$/i }).first().click();
    const rejectDialog = page.getByRole('dialog', {
      name: /Reject Correction Request/i,
    });
    const rejectSubmit = rejectDialog.getByRole('button', {
      name: /Reject Request/i,
    });
    await rejectSubmit.click();
    await expect(rejectDialog).toContainText(/reason|notes|required|characters/i);
    expect(rejectedPayload).toBeNull();

    await rejectDialog
      .getByRole('textbox')
      .fill('No matching physical logbook entry found.');
    await rejectSubmit.click();

    await expect.poll(() => rejectedPayload).not.toBeNull();
  });

  test('TC-133 / TC-140: Scan Photos tab streams private image and marks photo visually verified', async ({
    page,
  }) => {
    let photoItem = {
      scan_id: 42,
      work_date: '2026-12-20',
      scan_type: 'morning_in',
      scan_type_label: 'Morning Time-In',
      recorded_at: '2026-12-20T08:00:00+08:00',
      recorded_time: '8:00 AM',
      attendance_status: 'present',
      intern: {
        id: 7,
        intern_code: 'OJT-2026-0007',
        full_name: 'Maria Santos',
        school: 'DSWD State University',
        course: 'BSIT',
      },
      photo_status: 'captured',
      has_photo: true,
      captured_at: '2026-12-20T08:00:03+08:00',
      captured_time: '8:00 AM',
      verified_at: null as string | null,
      verified_by_name: null as string | null,
      flagged_for_review: false,
      review_note: null,
    };

    /* Register broad /admin/attendance route FIRST (Playwright matches routes LIFO) */
    await page.route('**/api/v1/admin/attendance**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(paginated([])),
      });
    });

    await page.route('**/api/v1/admin/attendance/correction-requests**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...paginated([]), pending_count: 0 }),
      });
    });

    await page.route('**/api/v1/admin/attendance/photos**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(paginated([photoItem])),
      });
    });

    await page.route('**/api/v1/admin/attendance/photos/42/image', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: TINY_IMAGE_BUFFER,
      });
    });

    await page.route('**/api/v1/admin/attendance/photos/42/verify', async (route) => {
      photoItem = {
        ...photoItem,
        verified_at: '2026-12-20T08:05:00+08:00',
        verified_by_name: 'DSWD Admin',
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: photoItem }),
      });
    });

    await page.goto('/admin/attendance');
    await page.getByRole('tab', { name: /Scan Photos/i }).click();

    await expect(page.getByText('Maria Santos')).toBeVisible();
    await page.getByRole('button', { name: /View Photo|Inspect|Review/i }).first().click();

    await expect(
      page.getByAltText(/Captured scan photo for Maria Santos/i),
    ).toBeVisible();
    await page.getByRole('button', { name: /Mark as Visually Verified/i }).click();
    await expect(
      page.getByText(/Verified Visually by DSWD Admin/i),
    ).toBeVisible();
  });
});
