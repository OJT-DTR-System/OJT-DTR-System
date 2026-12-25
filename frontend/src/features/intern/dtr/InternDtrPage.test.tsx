import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '@/app/providers/AuthProvider'
import { QueryProvider } from '@/app/providers/QueryProvider'
import { appRoutes } from '@/app/router'
import { clearAuthToken, setAuthToken } from '@/lib/api/client'
import type { InternDtrData } from '@/types/attendance'
import type { User } from '@/types/auth'

const activeIntern: User = {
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
  },
}

const dtrPayload: InternDtrData = {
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
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function renderDtrPage() {
  setAuthToken('intern-token')
  const memoryRouter = createMemoryRouter(appRoutes, {
    initialEntries: ['/intern/dtr'],
  })
  return render(
    <QueryProvider>
      <AuthProvider>
        <RouterProvider router={memoryRouter} />
      </AuthProvider>
    </QueryProvider>,
  )
}

describe('InternDtrPage', () => {
  beforeEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  afterEach(() => {
    clearAuthToken()
  })

  it('renders DTR columns, summary totals, mobile cards container, and filters by date range', async () => {
    const requestedUrls: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      requestedUrls.push(url)
      if (url.endsWith('/auth/me')) return jsonResponse({ data: activeIntern })
      if (url.includes('/intern/me/dtr')) {
        return jsonResponse({ data: dtrPayload })
      }
      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderDtrPage()

    expect(
      await screen.findByRole('heading', { name: 'Daily Time Record' }),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('columnheader', { name: 'Date' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'Morning Time-In' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'Morning Time-Out' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'Afternoon Time-In' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'Afternoon Time-Out' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'Hours' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'Status' }),
    ).toBeInTheDocument()

    expect(await screen.findByText('Present: 1')).toBeInTheDocument()
    expect(screen.getAllByText('8h').length).toBeGreaterThan(0)
    expect(screen.getByText('Holiday: 1')).toBeInTheDocument()
    expect(screen.getByTestId('dtr-mobile-cards')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('From date'), {
      target: { value: '2026-12-01' },
    })
    fireEvent.change(screen.getByLabelText('To date'), {
      target: { value: '2026-12-10' },
    })

    await waitFor(() => {
      expect(
        requestedUrls.some((url) =>
          url.includes('/intern/me/dtr?from=2026-12-01&to=2026-12-10'),
        ),
      ).toBe(true)
    })
  })

  it('shows validation error and avoids API call when from date is after to date', async () => {
    const requestedUrls: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      requestedUrls.push(url)
      if (url.endsWith('/auth/me')) return jsonResponse({ data: activeIntern })
      if (url.includes('/intern/me/dtr')) {
        return jsonResponse({ data: dtrPayload })
      }
      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderDtrPage()
    expect(
      await screen.findByRole('heading', { name: 'Daily Time Record' }),
    ).toBeInTheDocument()
    expect(await screen.findByText('Present: 1')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('To date'), {
      target: { value: '2026-12-10' },
    })

    const countBefore = requestedUrls.filter((u) =>
      u.includes('/intern/me/dtr'),
    ).length

    fireEvent.change(screen.getByLabelText('From date'), {
      target: { value: '2026-12-20' },
    })

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'End date must be on or after the start date.',
    )

    const countAfter = requestedUrls.filter((u) =>
      u.includes('/intern/me/dtr'),
    ).length
    expect(countAfter).toBe(countBefore)
    expect(
      requestedUrls.some((u) =>
        u.includes('from=2026-12-20&to=2026-12-10'),
      ),
    ).toBe(false)
  })

  it('does not render a Print DTR button for interns', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.endsWith('/auth/me')) return jsonResponse({ data: activeIntern })
      if (url.includes('/intern/me/dtr')) {
        return jsonResponse({ data: dtrPayload })
      }
      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderDtrPage()

    expect(await screen.findByText('Present: 1')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /print dtr/i }),
    ).not.toBeInTheDocument()
  })

  it('allows an intern to submit an attendance correction request and displays it', async () => {
    const submittedRequests: Array<Record<string, unknown>> = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString()
      const method = init?.method ?? 'GET'
      if (url.endsWith('/auth/me')) return jsonResponse({ data: activeIntern })
      if (url.includes('/intern/me/dtr')) return jsonResponse({ data: dtrPayload })
      if (url.includes('/intern/me/correction-requests') && method === 'GET') {
        return jsonResponse({
          data: submittedRequests,
          meta: {
            current_page: 1,
            from: submittedRequests.length ? 1 : null,
            last_page: 1,
            per_page: 15,
            to: submittedRequests.length || null,
            total: submittedRequests.length,
          },
        })
      }
      if (url.includes('/intern/me/correction-requests') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}'))
        const created = {
          id: 101,
          intern_profile_id: 1,
          work_date: body.work_date,
          scan_type: body.scan_type,
          scan_type_label: 'Afternoon Time Out',
          request_type: body.request_type ?? 'change',
          current_time: '13:05',
          current_time_display: '1:05 PM',
          requested_time: body.requested_time ?? null,
          requested_time_display: body.requested_time ? '6:00 PM' : null,
          reason: body.reason,
          status: 'pending',
          admin_notes: null,
          reviewed_by: null,
          reviewer: null,
          reviewed_at: null,
          applied_attendance_day_id: null,
          created_at: '2026-12-19T18:05:00+08:00',
        }
        submittedRequests.push(created)
        return jsonResponse({ data: created }, 201)
      }
      if (url.includes('/intern/me/correction-requests/101') && method === 'DELETE') {
        submittedRequests.length = 0
        return new Response(null, { status: 204 })
      }
      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderDtrPage()

    fireEvent.click(
      await screen.findByRole('button', { name: /Request Correction/i }),
    )

    const dialog = await screen.findByRole('dialog', {
      name: /Request Attendance Correction/i,
    })

    fireEvent.click(screen.getByRole('button', { name: /Remove \/ Void/i }))
    fireEvent.click(screen.getByRole('button', { name: /Accidental double scan/i }))
    fireEvent.submit(dialog.querySelector('form') as HTMLFormElement)

    expect(
      await screen.findByText('Correction request submitted for Admin review.'),
    ).toBeInTheDocument()
    expect(
      await screen.findByText('Accidental double scan'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Pending Admin Review'),
    ).toBeInTheDocument()

    // Intern can cancel their own pending request
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }))
    expect(
      await screen.findByText('Pending correction request cancelled.'),
    ).toBeInTheDocument()
  })

  it('opens row-locked correction dialog with 4-slot picker from the DTR row Request Change button', async () => {
    const submittedPayloads: Array<Record<string, unknown>> = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString()
      const method = init?.method ?? 'GET'
      if (url.endsWith('/auth/me')) return jsonResponse({ data: activeIntern })
      if (url.includes('/intern/me/dtr')) return jsonResponse({ data: dtrPayload })
      if (url.includes('/intern/me/correction-requests') && method === 'GET') {
        return jsonResponse({
          data: [],
          meta: { current_page: 1, from: null, last_page: 1, per_page: 15, to: null, total: 0 },
        })
      }
      if (url.includes('/intern/me/correction-requests') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}'))
        submittedPayloads.push(body)
        return jsonResponse(
          {
            data: {
              id: 202,
              reference_number: 'CR-2026-0202',
              intern_profile_id: 1,
              work_date: body.work_date,
              scan_type: body.scan_type,
              scan_type_label: 'Morning Time-In',
              request_type: body.request_type,
              current_time: '07:55',
              current_time_display: '7:55 AM',
              requested_time: body.requested_time ?? null,
              requested_time_display: '8:00 AM',
              reason: body.reason,
              status: 'pending',
              admin_notes: null,
              reviewed_by: null,
              reviewer: null,
              reviewed_at: null,
              applied_attendance_day_id: null,
              created_at: '2026-12-19T18:05:00+08:00',
            },
          },
          201,
        )
      }
      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderDtrPage()

    // Click row-level Request Change button on desktop table
    const rowButtons = await screen.findAllByRole('button', {
      name: /Request change for/i,
    })
    fireEvent.click(rowButtons[0])

    const dialog = await screen.findByRole('dialog', {
      name: /Request Attendance Correction/i,
    })

    // Date input is locked (not rendered as editable date field) and 4-slot picker is shown
    expect(dialog.querySelector('input[type="date"]')).toBeNull()
    expect(dialog).toHaveTextContent('Select Session to Correct')

    fireEvent.click(screen.getByRole('button', { name: /Scanner error/i }))
    fireEvent.submit(dialog.querySelector('form') as HTMLFormElement)

    await waitFor(() => {
      expect(submittedPayloads).toHaveLength(1)
    })
    expect(submittedPayloads[0].work_date).toBe(dtrPayload.records[0].work_date)
    expect(submittedPayloads[0].reason).toBe('Scanner error')
  })

  it('displays Intern ID, supports Show Entries (5/10/25/50/100) pagination, and sorts dates chronologically across months', async () => {
    const multiMonthRecords = [
      '2026-12-01',
      '2026-01-15',
      '2026-02-02',
      '2026-03-10',
      '2026-04-20',
      '2026-11-05',
    ].map((workDate) => ({
      work_date: workDate,
      arrangement: 'full_day' as const,
      status: 'present' as const,
      rendered_minutes: 480,
      rendered_hours: 8,
      credited_minutes: 480,
      credited_hours: 8,
      is_holiday: false,
      holiday_name: null,
      holiday_type: null,
      counts_toward_hours: true,
      morning_in: null,
      morning_out: null,
      afternoon_in: null,
      afternoon_out: null,
    }))

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.endsWith('/auth/me')) {
        return jsonResponse({ data: activeIntern })
      }
      if (url.includes('/intern/me/dtr')) {
        return jsonResponse({
          data: {
            intern: {
              id: 202,
              intern_code: 'OJT-2026-0022',
              full_name: 'Juan Dela Cruz',
            },
            records: multiMonthRecords,
            summary: {
              ...dtrPayload.summary,
              from: '2026-01-01',
              to: '2026-12-31',
            },
          },
        })
      }
      if (url.includes('/intern/me/correction-requests')) {
        return jsonResponse({
          data: [],
          meta: { current_page: 1, from: null, last_page: 1, per_page: 10, to: null, total: 0 },
        })
      }
      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderDtrPage()

    // Intern ID number displays on the DTR page (§5.1)
    expect(await screen.findByText('OJT-2026-0022')).toBeInTheDocument()

    // Show entries dropdown offers 5, 10, 25, 50, 100 and updates page controls (§7.1)
    const perPageSelect = await screen.findByLabelText('Show entries')
    const optionValues = Array.from(perPageSelect.querySelectorAll('option')).map(
      (opt) => opt.getAttribute('value'),
    )
    expect(optionValues).toEqual(['5', '10', '25', '50', '100'])

    fireEvent.change(perPageSelect, { target: { value: '5' } })
    expect(screen.getByText('1 / 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /next/i })).toBeEnabled()

    // Click Date header to sort chronologically ascending across months (Jan 15 first, Dec 1 on page 2)
    fireEvent.click(screen.getByRole('button', { name: /^Date$/i }))
    const rowsPage1 = screen.getAllByRole('row').slice(1)
    expect(rowsPage1[0]).toHaveTextContent('15 January 2026')
    expect(rowsPage1[1]).toHaveTextContent('2 February 2026')

    fireEvent.click(screen.getByRole('button', { name: /next/i }))
    expect(screen.getByText('2 / 2')).toBeInTheDocument()
    const rowsPage2 = screen.getAllByRole('row').slice(1)
    expect(rowsPage2[0]).toHaveTextContent('1 December 2026')
  })
})
