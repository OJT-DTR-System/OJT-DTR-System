import { fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '@/app/providers/AuthProvider'
import { QueryProvider } from '@/app/providers/QueryProvider'
import { appRoutes } from '@/app/router'
import { clearAuthToken, setAuthToken } from '@/lib/api/client'
import type { InternDashboardData } from '@/types/attendance'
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

const dashboardPayload: InternDashboardData = {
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
      session_label: 'Morning Out',
      action: 'Time Out',
      recorded_at: '2026-12-16T12:05:00+08:00',
      recorded_time: '12:05:00 PM',
      is_late: false,
      method: 'qr',
    },
    {
      id: 501,
      work_date: '2026-12-16',
      session: 'morning_in',
      session_label: 'Morning In',
      action: 'Time In',
      recorded_at: '2026-12-16T08:12:00+08:00',
      recorded_time: '8:12:00 AM',
      is_late: true,
      method: 'qr',
    },
  ],
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function renderDashboard() {
  setAuthToken('intern-token')
  const memoryRouter = createMemoryRouter(appRoutes, {
    initialEntries: ['/intern'],
  })
  return render(
    <QueryProvider>
      <AuthProvider>
        <RouterProvider router={memoryRouter} />
      </AuthProvider>
    </QueryProvider>,
  )
}

describe('InternDashboardPage', () => {
  beforeEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  afterEach(() => {
    clearAuthToken()
  })

  it('displays OJT progress, today status and sessions with Late indicator, and full-width latest records with method badges', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.endsWith('/auth/me')) return jsonResponse({ data: activeIntern })
      if (url.endsWith('/intern/me/dashboard')) {
        return jsonResponse({ data: dashboardPayload })
      }
      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderDashboard()

    expect(await screen.findByText('My OJT Dashboard')).toBeInTheDocument()
    expect(screen.getByText('96h')).toBeInTheDocument()
    expect(screen.getByText('384h')).toBeInTheDocument()
    expect(screen.getByText('480h')).toBeInTheDocument()
    expect(screen.getByText('20.0%')).toBeInTheDocument()
    expect(screen.getByText('Ongoing')).toBeInTheDocument()

    expect(screen.getByText('In Progress')).toBeInTheDocument()
    expect(screen.getByText('8:12 AM')).toBeInTheDocument()
    expect(screen.getByText('12:05 PM')).toBeInTheDocument()
    expect(screen.getAllByText('Late').length).toBeGreaterThan(0)

    expect(screen.queryByText('Recent Activity')).not.toBeInTheDocument()
    expect(screen.getByText('Latest Records')).toBeInTheDocument()
    expect(screen.getAllByText('8h').length).toBeGreaterThan(0)
    expect(screen.getAllByText('7:55 AM').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Manual').length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: '50%' }))
    expect(screen.getByText('50% target')).toBeInTheDocument()
    expect(screen.getByText('144h left')).toBeInTheDocument()
  })

  it('renders error state and retries loading when dashboard request fails', async () => {
    let attempts = 0
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.endsWith('/auth/me')) return jsonResponse({ data: activeIntern })
      if (url.endsWith('/intern/me/dashboard')) {
        attempts += 1
        if (attempts === 1) {
          return jsonResponse({ message: 'Service unavailable' }, 500)
        }
        return jsonResponse({ data: dashboardPayload })
      }
      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderDashboard()

    expect(
      await screen.findByText('Unable to load your dashboard'),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Try again/i }))

    expect(await screen.findByText('My OJT Dashboard')).toBeInTheDocument()
    expect(attempts).toBe(2)
  })

  it('formats fractional OJT minutes into compact hours and minutes with accessible labels', async () => {
    const fractionalPayload: InternDashboardData = {
      ...dashboardPayload,
      progress: {
        ...dashboardPayload.progress,
        required_minutes: 30000,
        completed_minutes: 96,
        remaining_minutes: 29904,
        required_hours: 500,
        completed_hours: 1.6,
        remaining_hours: 498.4,
        progress_percent: 0.32,
      },
    }

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.endsWith('/auth/me')) return jsonResponse({ data: activeIntern })
      if (url.endsWith('/intern/me/dashboard')) {
        return jsonResponse({ data: fractionalPayload })
      }
      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderDashboard()

    expect(await screen.findByText('500h')).toBeInTheDocument()
    expect(screen.getByText('498h 24m')).toHaveAttribute(
      'aria-label',
      '498 hours 24 minutes',
    )
    expect(screen.getByText('1h 36m')).toHaveAttribute(
      'aria-label',
      '1 hour 36 minutes',
    )
  })

  it("displays actual recorded scan time in Today's Attendance and Latest Records even when credited_time is capped", async () => {
    const cappedTodayPayload: InternDashboardData = {
      ...dashboardPayload,
      today: {
        ...dashboardPayload.today,
        morning_in: {
          id: 501,
          recorded_at: '2026-12-16T07:00:00+08:00',
          recorded_time: '7:00 AM',
          credited_at: '2026-12-16T07:00:00+08:00',
          credited_time: '7:00 AM',
          is_late: false,
          is_late_out_scan: false,
          method: 'qr',
        },
        morning_out: {
          id: 502,
          recorded_at: '2026-12-16T12:31:00+08:00',
          recorded_time: '12:31 PM',
          credited_at: '2026-12-16T12:00:00+08:00',
          credited_time: '12:00 PM',
          is_late: false,
          is_late_out_scan: true,
          method: 'qr',
        },
      },
      recent_records: [
        {
          ...dashboardPayload.recent_records[0],
          morning_out: {
            id: 402,
            recorded_at: '2026-12-15T12:42:00+08:00',
            recorded_time: '12:42 PM',
            credited_at: '2026-12-15T12:00:00+08:00',
            credited_time: '12:00 PM',
            is_late: false,
            is_late_out_scan: true,
            method: 'qr',
          },
        },
      ],
    }

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.endsWith('/auth/me')) return jsonResponse({ data: activeIntern })
      if (url.endsWith('/intern/me/dashboard')) {
        return jsonResponse({ data: cappedTodayPayload })
      }
      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderDashboard()

    expect(await screen.findByText('7:00 AM')).toBeInTheDocument()
    expect(screen.getByText('12:31 PM')).toBeInTheDocument()
    expect(screen.getAllByText('12:42 PM').length).toBeGreaterThan(0)
    expect(screen.queryByText('12:00 PM')).not.toBeInTheDocument()
    expect(screen.getAllByText('Late Out').length).toBeGreaterThan(0)
  })
})
