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
      screen.getByRole('columnheader', { name: 'AM In' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'AM Out' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'PM In' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'PM Out' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'Hours' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'Status' }),
    ).toBeInTheDocument()

    expect(await screen.findByText('Present: 1')).toBeInTheDocument()
    expect(screen.getAllByText('8.00 hrs').length).toBeGreaterThan(0)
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

  it('fetches printable OJT-DTR HTML for the active month and opens print preview in the same tab', async () => {
    const requestedUrls: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      requestedUrls.push(url)
      if (url.endsWith('/auth/me')) return jsonResponse({ data: activeIntern })
      if (url.includes('/intern/me/dtr/print')) {
        return new Response('<html><body>Civil Service Form No. 48</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        })
      }
      if (url.includes('/intern/me/dtr')) {
        return jsonResponse({ data: dtrPayload })
      }
      return jsonResponse({ message: 'Not found' }, 404)
    })

    const openSpy = vi.spyOn(window, 'open')
    const printMock = vi.fn()
    const focusMock = vi.fn()
    const originalCreateElement = document.createElement.bind(document)

    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = originalCreateElement(tagName)
      if (tagName.toLowerCase() === 'iframe') {
        const frame = el as HTMLIFrameElement
        const originalAppendChild = document.body.appendChild.bind(document.body)
        vi.spyOn(document.body, 'appendChild').mockImplementationOnce((node) => {
          const appended = originalAppendChild(node)
          if (frame.contentWindow) {
            frame.contentWindow.print = printMock
            frame.contentWindow.focus = focusMock
          }
          return appended
        })
      }
      return el
    })

    renderDtrPage()

    expect(await screen.findByText('Present: 1')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Print DTR' }))

    await waitFor(() => {
      expect(printMock).toHaveBeenCalledTimes(1)
    })

    expect(openSpy).not.toHaveBeenCalled()
    expect(
      requestedUrls.some((u) => u.includes('/intern/me/dtr/print?month=2026-12')),
    ).toBe(true)

    const iframe = document.getElementById('dtr-print-frame') as HTMLIFrameElement | null
    expect(iframe).not.toBeNull()
    expect(iframe?.contentDocument?.body.textContent).toContain(
      'Civil Service Form No. 48',
    )
    expect(focusMock).toHaveBeenCalledTimes(1)

    iframe?.contentWindow?.dispatchEvent(new Event('afterprint'))
    expect(document.getElementById('dtr-print-frame')).toBeNull()
  })
})
