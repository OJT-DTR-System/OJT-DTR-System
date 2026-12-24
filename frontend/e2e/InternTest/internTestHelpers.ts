import type { Page } from '@playwright/test';

export const INTERN_USER = {
  id: 22,
  name: 'Juan Dela Cruz',
  email: 'juan@example.com',
  role: 'intern',
  account_status: 'active',
  created_at: '2026-12-02T08:00:00+08:00',
  intern_profile: {
    id: 202,
    intern_code: 'OJT-2026-0022',
    last_name: 'Dela Cruz',
    first_name: 'Juan',
    middle_name: 'Santos',
    school: 'Cebu Technological University',
    course: 'BS Computer Science',
    contact_number: '09181234567',
    required_minutes: 28800,
    required_hours: 480,
    start_date: '2026-12-05',
    expected_end_date: '2027-03-20',
    ojt_status: 'ongoing',
    completed_at: null,
    approved_at: '2026-12-03T10:15:00+08:00',
    rejection_reason: null,
    office: { id: 1, name: 'Policy and Plans Division (PPD)', is_active: true },
  },
};

export const INTERN_DASHBOARD_DATA = {
  intern: {
    id: 202,
    intern_code: 'OJT-2026-0022',
    full_name: 'Juan Dela Cruz',
    school: 'Cebu Technological University',
    course: 'BS Computer Science',
    start_date: '2026-12-05',
    expected_end_date: '2027-03-20',
    ojt_status: 'ongoing',
    completed_at: null,
  },
  progress: {
    required_minutes: 28800,
    completed_minutes: 5760,
    remaining_minutes: 23040,
    required_hours: 480,
    completed_hours: 96,
    remaining_hours: 384,
    progress_percent: 20,
    ojt_status: 'ongoing',
    completed_at: null,
  },
  today: {
    work_date: '2026-12-16',
    arrangement: 'full_day',
    status: 'incomplete',
    display_status: 'in_progress',
    rendered_minutes: 240,
    rendered_hours: 4,
    credited_minutes: 240,
    credited_hours: 4,
    is_holiday: false,
    holiday_name: null,
    holiday_type: null,
    counts_toward_hours: true,
    morning_in: {
      id: 501,
      recorded_at: '2026-12-16T08:12:00+08:00',
      recorded_time: '8:12 AM',
      is_late: true,
      method: 'qr',
    },
    morning_out: {
      id: 502,
      recorded_at: '2026-12-16T12:05:00+08:00',
      recorded_time: '12:05 PM',
      is_late: false,
      method: 'qr',
    },
    afternoon_in: null,
    afternoon_out: null,
  },
  recent_records: [
    {
      work_date: '2026-12-15',
      arrangement: 'full_day',
      status: 'present',
      rendered_minutes: 480,
      rendered_hours: 8,
      credited_minutes: 480,
      credited_hours: 8,
      is_holiday: false,
      holiday_name: null,
      holiday_type: null,
      counts_toward_hours: true,
      morning_in: {
        id: 401,
        recorded_at: '2026-12-15T07:55:00+08:00',
        recorded_time: '7:55 AM',
        is_late: false,
        method: 'qr',
      },
      morning_out: {
        id: 402,
        recorded_at: '2026-12-15T12:00:00+08:00',
        recorded_time: '12:00 PM',
        is_late: false,
        method: 'qr',
      },
      afternoon_in: {
        id: 403,
        recorded_at: '2026-12-15T13:00:00+08:00',
        recorded_time: '1:00 PM',
        is_late: false,
        method: 'qr',
      },
      afternoon_out: {
        id: 404,
        recorded_at: '2026-12-15T17:00:00+08:00',
        recorded_time: '5:00 PM',
        is_late: false,
        method: 'manual',
      },
    },
  ],
  recent_activity: [
    {
      id: 502,
      work_date: '2026-12-16',
      session: 'morning_out',
      session_label: 'Morning Time-Out',
      action: 'Time Out',
      recorded_at: '2026-12-16T12:05:00+08:00',
      recorded_time: '12:05 PM',
      is_late: false,
      method: 'qr',
    },
    {
      id: 501,
      work_date: '2026-12-16',
      session: 'morning_in',
      session_label: 'Morning Time-In',
      action: 'Time In',
      recorded_at: '2026-12-16T08:12:00+08:00',
      recorded_time: '8:12 AM',
      is_late: true,
      method: 'qr',
    },
  ],
};

export const INTERN_DTR_DATA = {
  records: [
    {
      work_date: '2026-12-14',
      arrangement: 'full_day',
      status: 'present',
      rendered_minutes: 480,
      rendered_hours: 8,
      credited_minutes: 480,
      credited_hours: 8,
      is_holiday: false,
      holiday_name: null,
      holiday_type: null,
      counts_toward_hours: true,
      morning_in: {
        id: 1,
        recorded_at: '2026-12-14T07:58:00+08:00',
        recorded_time: '7:58 AM',
        is_late: false,
        method: 'qr',
      },
      morning_out: {
        id: 2,
        recorded_at: '2026-12-14T12:02:00+08:00',
        recorded_time: '12:02 PM',
        is_late: false,
        method: 'qr',
      },
      afternoon_in: {
        id: 3,
        recorded_at: '2026-12-14T13:00:00+08:00',
        recorded_time: '1:00 PM',
        is_late: false,
        method: 'qr',
      },
      afternoon_out: {
        id: 4,
        recorded_at: '2026-12-14T17:01:00+08:00',
        recorded_time: '5:01 PM',
        is_late: false,
        method: 'qr',
      },
    },
    {
      work_date: '2026-12-15',
      arrangement: 'full_day',
      status: 'holiday',
      rendered_minutes: 0,
      rendered_hours: 0,
      credited_minutes: 0,
      credited_hours: 0,
      is_holiday: true,
      holiday_name: 'Founding Day',
      holiday_type: 'local',
      counts_toward_hours: false,
      morning_in: null,
      morning_out: null,
      afternoon_in: null,
      afternoon_out: null,
    },
  ],
  summary: {
    from: '2026-12-01',
    to: '2026-12-15',
    total_rendered_minutes: 480,
    total_rendered_hours: 8,
    total_credited_minutes: 480,
    total_credited_hours: 8,
    counts: {
      present: 1,
      late: 0,
      incomplete: 0,
      absent: 0,
      holiday: 1,
    },
  },
};

export const INTERN_QR_CARD = {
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
    token: 'c'.repeat(64),
    is_active: true,
    issued_at: '2026-12-10T08:00:00+08:00',
    revoked_at: null,
    revoke_reason: null,
    issued_by: { id: 1, name: 'DSWD Admin' },
  },
};

export function paginated<T>(data: T[], perPage = 15) {
  return {
    data,
    meta: {
      current_page: 1,
      from: data.length ? 1 : null,
      last_page: 1,
      per_page: perPage,
      to: data.length || null,
      total: data.length,
    },
  };
}

/* Authenticate browser context as an active Intern */
export async function installInternSession(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.localStorage.setItem('dswd_ojt_auth_token', 'e2e-intern-token');
    window.sessionStorage.removeItem('dswd_ojt_kiosk_locked');
    window.localStorage.removeItem('dswd_ojt_kiosk_locked');
  });

  /* Catch-all FIRST (Playwright matches LIFO) so un-stubbed background queries never hit live Laravel with a fake token and trigger a 401 logout */
  await page.route('**/api/v1/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(paginated([])),
    });
  });

  await page.route('**/api/v1/auth/me', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: INTERN_USER }),
    });
  });
}
