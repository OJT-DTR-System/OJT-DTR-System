import type { Page } from '@playwright/test';

export const ADMIN_USER = {
  id: 1,
  name: 'DSWD Admin',
  email: 'admin@dswd.gov.ph',
  role: 'admin',
  account_status: 'active',
  created_at: '2026-12-01T08:00:00+08:00',
};

export const PENDING_APPLICANT = {
  id: 10,
  name: 'Maria Clara',
  email: 'maria@example.com',
  role: 'intern',
  account_status: 'pending',
  created_at: '2026-12-09T09:00:00+08:00',
  intern_profile: {
    id: 100,
    intern_code: null,
    last_name: 'Clara',
    first_name: 'Maria',
    middle_name: null,
    school: 'University of Cebu',
    course: 'BS Information Technology',
    contact_number: '09171234567',
    required_minutes: 28800,
    required_hours: 480,
    start_date: '2026-12-15',
    expected_end_date: '2027-03-30',
    ojt_status: 'ongoing',
    completed_at: null,
    approved_at: null,
    rejection_reason: null,
  },
};

export const ACTIVE_INTERN = {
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
    middle_name: null,
    school: 'UP Diliman',
    course: 'BSCS',
    contact_number: '09170001122',
    required_minutes: 30000,
    required_hours: 500,
    rendered_minutes: 6000,
    rendered_hours: 100,
    remaining_minutes: 24000,
    remaining_hours: 400,
    progress_percent: 20,
    start_date: '2026-12-05',
    expected_end_date: null,
    ojt_status: 'ongoing',
    completed_at: null,
    approved_at: '2026-12-03T10:15:00+08:00',
    rejection_reason: null,
    office: { id: 1, name: 'Policy and Plans Division (PPD)', is_active: true },
  },
};

/* Minimal valid 1x1 JPEG/PNG bytes for scan photo blob streaming tests */
export const TINY_IMAGE_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=',
  'base64',
);

/* Build a standard Laravel paginated JSON envelope */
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

/* Authenticate browser context as an active DSWD Admin and stub shared sidebar endpoints */
export async function installAdminSession(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.localStorage.setItem('dswd_ojt_auth_token', 'e2e-admin-token');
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
      body: JSON.stringify({ data: ADMIN_USER }),
    });
  });

  /* Safe default stubs for sidebar notification counts & session prefetch */
  await page.route('**/api/v1/admin/scanner/session', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: { is_active: true, kiosk_code: 'e2e-kiosk-code' },
      }),
    });
  });
}
