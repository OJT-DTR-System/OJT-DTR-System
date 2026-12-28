import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '@/app/providers/AuthProvider'
import { QueryProvider } from '@/app/providers/QueryProvider'
import { appRoutes } from '@/app/router'
import { clearAuthToken, setAuthToken } from '@/lib/api/client'
import type { AdminAttendanceDay, MissingAttendanceResponse } from '@/types/attendance'
import type { User } from '@/types/auth'

const adminUser: User = {
  id: 1,
  name: 'DSWD Admin',
  email: 'admin@dswd.gov.ph',
  role: 'admin',
  account_status: 'active',
  created_at: '2026-12-01T08:00:00+08:00',
}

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
    middle_name: null,
    school: 'UP Diliman',
    course: 'BSCS',
    contact_number: null,
    required_minutes: 30000,
    required_hours: 500,
    start_date: '2026-12-05',
    expected_end_date: null,
    ojt_status: 'ongoing',
    completed_at: null,
    approved_at: '2026-12-03T10:15:00+08:00',
    rejection_reason: null,
  },
}

const sampleIncompleteDay: AdminAttendanceDay = {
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
}

const sampleMissingResponse: MissingAttendanceResponse = {
  date: '2026-06-08',
  is_holiday: false,
  holiday_name: null,
  is_working_day: true,
  records: [
    {
      type: 'incomplete',
      attendance_day_id: 501,
      intern: sampleIncompleteDay.intern,
      arrangement: 'full_day',
      status: 'incomplete',
      missing_sessions: ['morning_out', 'afternoon_in', 'afternoon_out'],
      existing_slots: {
        morning_in: sampleIncompleteDay.morning_in,
        morning_out: null,
        afternoon_in: null,
        afternoon_out: null,
      },
    },
  ],
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function renderAttendancePage(initialEntry = '/admin/attendance') {
  setAuthToken('admin-token')
  const memoryRouter = createMemoryRouter(appRoutes, {
    initialEntries: [initialEntry],
  })
  const view = render(
    <QueryProvider>
      <AuthProvider>
        <RouterProvider router={memoryRouter} />
      </AuthProvider>
    </QueryProvider>,
  )
  return { ...view, router: memoryRouter }
}

describe('AttendancePage', () => {
  beforeEach(() => {
    clearAuthToken()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    clearAuthToken()
  })

  it('renders attendance records, supports filtering, daily view, and audited scan correction', async () => {
    const user = userEvent.setup()
    const fetchedUrls: string[] = []
    const correctionPayloads: Array<{ url: string; body: Record<string, unknown> }> = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString()
      const method = init?.method ?? 'GET'
      fetchedUrls.push(`${method} ${url}`)

      if (url.endsWith('/auth/me')) {
        return jsonResponse({ data: adminUser })
      }

      if (url.includes('/admin/attendance/9001/correct') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
        correctionPayloads.push({ url, body })
        return jsonResponse({
          data: {
            ...sampleIncompleteDay,
            morning_in: {
              ...sampleIncompleteDay.morning_in!,
              id: 9002,
              recorded_time: '8:00 AM',
              recorded_time_24: '08:00',
              is_late: false,
              method: 'correction',
              reason: String(body.reason),
            },
            scans: [
              ...sampleIncompleteDay.scans,
              {
                id: 9002,
                scan_type: 'morning_in',
                recorded_at: '2026-06-08T08:00:00+08:00',
                recorded_time: '8:00 AM',
                recorded_time_24: '08:00',
                method: 'correction',
                is_late: false,
                is_voided: false,
                corrects_scan_id: 9001,
                reason: String(body.reason),
                recorded_by_name: 'DSWD Admin',
                created_at: '2026-06-08T09:00:00+08:00',
              },
            ],
          },
        })
      }

      if (url.includes('/admin/attendance') && method === 'GET') {
        return jsonResponse({
          data: [sampleIncompleteDay],
          meta: { current_page: 1, from: 1, last_page: 1, per_page: 15, to: 1, total: 1 },
        })
      }

      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderAttendancePage()

    // Attendance records table renders 6 clean columns (merged Morning/Afternoon shifts), intern, time, and status
    expect(await screen.findByText('Juan Dela Cruz')).toBeInTheDocument()
    const recordsTable = screen.getByRole('table')
    expect(within(recordsTable).getByText('Morning')).toBeInTheDocument()
    expect(within(recordsTable).getByText('Afternoon')).toBeInTheDocument()
    expect(within(recordsTable).getByText('8:25 AM')).toBeInTheDocument()
    expect(within(recordsTable).getByText('Incomplete')).toBeInTheDocument()

    // Redundant "Incomplete only" checkbox is removed; filtering via Status dropdown sends status=incomplete
    expect(screen.queryByLabelText(/Incomplete only/i)).toBeNull()
    await user.selectOptions(screen.getByLabelText(/Filter by status/i), 'incomplete')
    await waitFor(() => {
      expect(fetchedUrls.some((entry) => entry.includes('status=incomplete'))).toBe(true)
    })

    // Clicking a table row opens Per-Intern Daily View directly
    await user.click(within(recordsTable).getByText('Juan Dela Cruz'))
    const dailyDialog = await screen.findByRole('dialog', { name: /Juan Dela Cruz/i })
    expect(within(dailyDialog).getByText(/Effective Session Slots/i)).toBeInTheDocument()
    expect(within(dailyDialog).getByText(/Audit \/ Scan History \(1\)/i)).toBeInTheDocument()

    // Open Correction dialog from Morning Time In slot
    await user.click(within(dailyDialog).getByRole('button', { name: /^Correct$/i }))
    const correctDialog = await screen.findByRole('dialog', { name: /Correct Attendance Scan/i })
    expect(within(correctDialog).getByText(/Current \(Old\) Values/i)).toBeInTheDocument()
    expect(within(correctDialog).getByText(/^New Values$/i)).toBeInTheDocument()
    expect(within(correctDialog).getByText('8:25 AM')).toBeInTheDocument()

    // Reject submit without a reason
    await user.click(within(correctDialog).getByRole('button', { name: /Save Correction/i }))
    expect(
      await within(correctDialog).findByText(/Reason is required and must be at least 5 characters/i),
    ).toBeInTheDocument()
    expect(correctionPayloads).toHaveLength(0)

    // Submit valid correction with new time and reason
    const timeInput = within(correctDialog).getByLabelText(/New Time/i)
    await user.clear(timeInput)
    await user.type(timeInput, '08:00')
    await user.type(
      within(correctDialog).getByLabelText(/Reason for Correction/i),
      'Verified arrival on office logbook',
    )
    await user.click(within(correctDialog).getByRole('button', { name: /Save Correction/i }))

    await waitFor(() => {
      expect(correctionPayloads).toHaveLength(1)
    })
    expect(correctionPayloads[0].body).toEqual({
      is_voided: false,
      recorded_time: '08:00',
      reason: 'Verified arrival on office logbook',
    })
    expect(await screen.findByRole('status')).toHaveTextContent(
      /Saved attendance correction for Juan Dela Cruz/i,
    )
  })

  it('validates and submits manual attendance and prefills from Missing / Incomplete tab', async () => {
    const user = userEvent.setup()
    const manualPayloads: Array<Record<string, unknown>> = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString()
      const method = init?.method ?? 'GET'

      if (url.endsWith('/auth/me')) {
        return jsonResponse({ data: adminUser })
      }

      if (url.includes('/admin/interns')) {
        return jsonResponse({
          data: [activeIntern],
          meta: { current_page: 1, from: 1, last_page: 1, per_page: 100, to: 1, total: 1 },
        })
      }

      if (url.includes('/admin/attendance/missing') && method === 'GET') {
        return jsonResponse({ data: sampleMissingResponse })
      }

      if (url.includes('/admin/attendance/manual') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
        manualPayloads.push(body)
        return jsonResponse({ data: sampleIncompleteDay }, 201)
      }

      if (url.includes('/admin/attendance') && method === 'GET') {
        return jsonResponse({
          data: [],
          meta: { current_page: 1, from: null, last_page: 1, per_page: 15, to: null, total: 0 },
        })
      }

      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderAttendancePage()

    // Switch to Missing / Incomplete view via view switcher dropdown
    await user.selectOptions(await screen.findByLabelText(/Attendance view/i), 'missing')
    expect(await screen.findByText('Juan Dela Cruz')).toBeInTheDocument()
    expect(screen.getByText('Morning Time-Out')).toBeInTheDocument()
    expect(screen.getByText('Afternoon Time-In')).toBeInTheDocument()
    expect(screen.getByText('Afternoon Time-Out')).toBeInTheDocument()

    // Click quick Add Manual on the missing intern row (prefills intern, date, and morning_out)
    await user.click(screen.getByRole('button', { name: /^Add Manual$/i }))
    const manualDialog = await screen.findByRole('dialog', { name: /Add Manual Attendance Entry/i })

    await waitFor(() => {
      expect(within(manualDialog).getByLabelText(/^Intern$/i)).toHaveValue('202')
    })
    expect(within(manualDialog).getByLabelText(/Session/i)).toHaveValue('morning_out')

    // Reject submit when reason is too short
    await user.type(within(manualDialog).getByLabelText(/Reason/i), 'abc')
    await user.click(within(manualDialog).getByRole('button', { name: /Save Manual Entry/i }))
    expect(
      await within(manualDialog).findByText(/Reason is required and must be at least 5 characters/i),
    ).toBeInTheDocument()
    expect(manualPayloads).toHaveLength(0)

    // Submit valid manual entry
    const reasonField = within(manualDialog).getByLabelText(/Reason/i)
    await user.clear(reasonField)
    await user.type(reasonField, 'Scanner offline during lunch out')
    await user.click(within(manualDialog).getByRole('button', { name: /Save Manual Entry/i }))

    await waitFor(() => {
      expect(manualPayloads).toHaveLength(1)
    })
    expect(manualPayloads[0]).toMatchObject({
      intern_profile_id: 202,
      work_date: '2026-06-08',
      scan_type: 'morning_out',
      reason: 'Scanner offline during lunch out',
    })
    expect(await screen.findByRole('status')).toHaveTextContent(
      /Recorded manual attendance for Juan Dela Cruz/i,
    )
  })

  it('switches to Half-Day & Special Duty tab and saves an arrangement', async () => {
    const user = userEvent.setup()
    const postedBodies: Array<Record<string, unknown>> = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString()
      const method = init?.method ?? 'GET'

      if (url.endsWith('/auth/me')) {
        return jsonResponse({ data: adminUser })
      }

      if (url.includes('/admin/interns')) {
        return jsonResponse({
          data: [activeIntern],
          meta: { current_page: 1, from: 1, last_page: 1, per_page: 100, to: 1, total: 1 },
        })
      }

      if (url.includes('/admin/attendance') && method === 'GET') {
        return jsonResponse({
          data: [],
          meta: { current_page: 1, from: null, last_page: 1, per_page: 15, to: null, total: 0 },
        })
      }

      if (url.includes('/admin/arrangements') && method === 'GET') {
        return jsonResponse({
          data: [],
          meta: { current_page: 1, from: null, last_page: 1, per_page: 15, to: null, total: 0 },
        })
      }

      if (url.includes('/admin/arrangements') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
        postedBodies.push(body)
        return jsonResponse(
          {
            data: [
              {
                id: 10,
                intern_profile_id: 202,
                work_date: body.start_date,
                arrangement: body.arrangement,
                reason: body.reason,
                set_by: 1,
              },
            ],
          },
          201,
        )
      }

      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderAttendancePage()

    // Switch to Half-Day & Special Duty view via view switcher dropdown
    await user.selectOptions(await screen.findByLabelText(/Attendance view/i), 'arrangements')
    expect(await screen.findByText(/No special duty schedules yet/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Set Half-Day \/ Special Duty/i }))

    const internSelect = await screen.findByLabelText(/^Intern$/i)
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Juan Dela Cruz/i })).toBeInTheDocument()
    })

    await user.selectOptions(internSelect, '202')
    await user.click(screen.getByLabelText(/Afternoon Only/i))
    await user.type(screen.getByLabelText(/Reason/i), 'Morning exam')
    await user.click(screen.getByRole('button', { name: /Save Duty Schedule/i }))

    await waitFor(() => {
      expect(postedBodies).toHaveLength(1)
    })

    expect(postedBodies[0].intern_profile_id).toBe(202)
    expect(postedBodies[0].arrangement).toBe('afternoon_only')
    expect(postedBodies[0].reason).toBe('Morning exam')
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Saved duty schedule for 1 entry.',
    )

    // Verify By School target mode submits school instead of intern_profile_id
    await user.click(screen.getByRole('button', { name: /Set Half-Day \/ Special Duty/i }))
    await user.click(screen.getByRole('button', { name: /By School/i }))
    const schoolSelect = await screen.findByLabelText(/^School$/i)
    await user.selectOptions(schoolSelect, 'UP Diliman')
    await user.click(screen.getByRole('button', { name: /Save Duty Schedule/i }))

    await waitFor(() => {
      expect(postedBodies).toHaveLength(2)
    })
    expect(postedBodies[1].school).toBe('UP Diliman')
    expect(postedBodies[1].intern_profile_id).toBeUndefined()
  })

  it('displays an error alert when attendance records fail to load and recovers on Retry', async () => {
    const user = userEvent.setup()
    let attendanceCalls = 0

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString()
      const method = init?.method ?? 'GET'

      if (url.endsWith('/auth/me')) {
        return jsonResponse({ data: adminUser })
      }

      if (url.includes('/admin/attendance/correction-requests') && method === 'GET') {
        return jsonResponse({
          data: [],
          pending_count: 0,
          meta: { current_page: 1, from: null, last_page: 1, per_page: 1, to: null, total: 0 },
        })
      }

      if (url.includes('/admin/attendance') && method === 'GET') {
        attendanceCalls += 1
        if (attendanceCalls === 1) {
          return jsonResponse({ message: 'Unable to reach attendance service' }, 500)
        }
        return jsonResponse({
          data: [sampleIncompleteDay],
          meta: { current_page: 1, from: 1, last_page: 1, per_page: 15, to: 1, total: 1 },
        })
      }

      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderAttendancePage()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/Unable to reach attendance service/i)

    await user.click(within(alert).getByRole('button', { name: /Try again/i }))

    expect(await screen.findByText('Juan Dela Cruz')).toBeInTheDocument()
    expect(attendanceCalls).toBe(2)
  })

  it('switches to Correction Requests tab and allows admin to approve and reject requests', async () => {
    const user = userEvent.setup()
    let requests = [
      {
        id: 501,
        intern_profile_id: 202,
        intern: {
          id: 202,
          intern_code: 'OJT-2026-0002',
          full_name: 'Juan Dela Cruz',
        },
        work_date: '2026-12-18',
        scan_type: 'afternoon_out',
        scan_type_label: 'Afternoon Time Out',
        request_type: 'change',
        current_time: '13:05',
        current_time_display: '1:05 PM',
        requested_time: '18:00',
        requested_time_display: '6:00 PM',
        reason: 'Accidental early scan after lunch.',
        status: 'pending',
        admin_notes: null,
        reviewed_by: null,
        reviewer: null,
        reviewed_at: null,
        applied_attendance_day_id: null,
        day_summary: {
          morning_in: '7:55 AM',
          morning_out: '12:00 PM',
          afternoon_in: '1:00 PM',
          afternoon_out: '1:05 PM',
        },
        created_at: '2026-12-18T18:10:00+08:00',
      },
    ]
    const approvedPayloads: Array<{ recorded_time?: string; admin_notes?: string }> = []
    const bulkApprovedPayloads: Array<{ ids: number[] }> = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString()
      const method = init?.method ?? 'GET'

      if (url.endsWith('/auth/me')) {
        return jsonResponse({ data: adminUser })
      }
      if (url.includes('/admin/attendance/correction-requests/bulk-approve') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { ids: number[] }
        bulkApprovedPayloads.push(body)
        requests = []
        return jsonResponse({
          data: { approved_count: body.ids.length, skipped_ids: [], items: [] },
        })
      }
      if (url.includes('/admin/attendance/correction-requests/501/approve') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          recorded_time?: string
          admin_notes?: string
        }
        approvedPayloads.push(body)
        requests = []
        return jsonResponse({
          data: { id: 501, status: 'approved', admin_notes: body.admin_notes ?? null },
        })
      }
      if (url.includes('/admin/attendance/correction-requests') && method === 'GET') {
        return jsonResponse({
          data: requests,
          meta: {
            current_page: 1,
            from: requests.length ? 1 : null,
            last_page: 1,
            per_page: 15,
            to: requests.length || null,
            total: requests.length,
          },
        })
      }
      if (url.includes('/admin/attendance') && method === 'GET') {
        return jsonResponse({
          data: [],
          meta: { current_page: 1, from: null, last_page: 1, per_page: 15, to: null, total: 0 },
        })
      }

      return jsonResponse({ message: 'Not found' }, 404)
    })

    const { router } = renderAttendancePage()

    // Correction Requests is a standalone toggle button, not an option in the Attendance view dropdown,
    // and the search bar sits on the left before the view switcher controls
    const searchInput = await screen.findByLabelText(/Search attendance records/i)
    const viewSelect = screen.getByLabelText(/Attendance view/i)
    expect(
      Boolean(
        searchInput.compareDocumentPosition(viewSelect) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true)
    expect(within(viewSelect).queryByRole('option', { name: /Correction Requests/i })).toBeNull()

    const correctionsButton = screen.getByRole('button', { name: /Correction Requests/i })
    expect(correctionsButton).toHaveAttribute('aria-pressed', 'false')

    await user.click(correctionsButton)
    expect(correctionsButton).toHaveAttribute('aria-pressed', 'true')
    expect(router.state.location.search).toBe('?view=corrections')
    expect(await screen.findByText('Accidental early scan after lunch.')).toBeInTheDocument()

    // Changing correction status reveals Clear button and resets filters back to pending
    const correctionStatusSelect = screen.getByLabelText(/Filter correction requests by status/i)
    await user.selectOptions(correctionStatusSelect, 'approved')
    const clearButton = screen.getByRole('button', { name: /^Clear$/i })
    await user.click(clearButton)
    expect(correctionStatusSelect).toHaveValue('pending')

    // Inline 4-slot day summary is rendered without switching tabs
    expect(screen.getByText('AM In: 7:55 AM')).toBeInTheDocument()

    // Edit time and approve opens modal with custom time & notes
    await user.click(screen.getByRole('button', { name: /Edit time and approve/i }))
    const dialog = await screen.findByRole('dialog', { name: /Approve Correction Request/i })
    await user.type(
      within(dialog).getByLabelText(/Admin Notes/i),
      'Verified with logbook.',
    )
    await user.click(within(dialog).getByRole('button', { name: /Approve & Apply/i }))

    await waitFor(() => {
      expect(approvedPayloads).toHaveLength(1)
    })
    expect(approvedPayloads[0].recorded_time).toBe('18:00')
    expect(approvedPayloads[0].admin_notes).toBe('Verified with logbook.')

    // Selecting Attendance Records from the dropdown switches back out of Correction Requests and clears ?view
    await user.selectOptions(viewSelect, 'records')
    expect(correctionsButton).toHaveAttribute('aria-pressed', 'false')
    expect(viewSelect).toHaveValue('records')
    expect(router.state.location.search).toBe('')
  })

  it('supports 1-click quick approve and checkbox bulk approve on Correction Requests', async () => {
    const user = userEvent.setup()
    let requests = [
      {
        id: 601,
        reference_number: 'CR-2026-0601',
        intern_profile_id: 202,
        intern: {
          id: 202,
          intern_code: 'OJT-2026-0002',
          full_name: 'Juan Dela Cruz',
        },
        work_date: '2026-12-18',
        scan_type: 'morning_out',
        scan_type_label: 'Morning Time Out',
        request_type: 'add',
        current_time: null,
        current_time_display: null,
        requested_time: '12:00',
        requested_time_display: '12:00 PM',
        reason: 'Missed morning out scan.',
        status: 'pending',
        admin_notes: null,
        reviewed_by: null,
        reviewer: null,
        reviewed_at: null,
        applied_attendance_day_id: null,
        day_summary: {
          morning_in: '7:55 AM',
          morning_out: null,
          afternoon_in: '1:00 PM',
          afternoon_out: '6:00 PM',
        },
        created_at: '2026-12-18T18:10:00+08:00',
      },
      {
        id: 602,
        reference_number: 'CR-2026-0602',
        intern_profile_id: 203,
        intern: {
          id: 203,
          intern_code: 'OJT-2026-0003',
          full_name: 'Maria Santos',
        },
        work_date: '2026-12-18',
        scan_type: 'afternoon_out',
        scan_type_label: 'Afternoon Time Out',
        request_type: 'add',
        current_time: null,
        current_time_display: null,
        requested_time: '18:00',
        requested_time_display: '6:00 PM',
        reason: 'Scanner offline at 6 PM.',
        status: 'pending',
        admin_notes: null,
        reviewed_by: null,
        reviewer: null,
        reviewed_at: null,
        applied_attendance_day_id: null,
        day_summary: null,
        created_at: '2026-12-18T18:15:00+08:00',
      },
    ]
    const quickApprovedIds: number[] = []
    const bulkApprovedIds: number[][] = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString()
      const method = init?.method ?? 'GET'
      if (url.endsWith('/auth/me')) return jsonResponse({ data: adminUser })
      if (url.includes('/admin/attendance/correction-requests/601/approve') && method === 'POST') {
        quickApprovedIds.push(601)
        requests = requests.filter((r) => r.id !== 601)
        return jsonResponse({ data: { id: 601, status: 'approved' } })
      }
      if (url.includes('/admin/attendance/correction-requests/bulk-approve') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { ids: number[] }
        bulkApprovedIds.push(body.ids)
        requests = requests.filter((r) => !body.ids.includes(r.id))
        return jsonResponse({
          data: { approved_count: body.ids.length, skipped_ids: [], items: [] },
        })
      }
      if (url.includes('/admin/attendance/correction-requests') && method === 'GET') {
        return jsonResponse({
          data: requests,
          meta: {
            current_page: 1,
            from: requests.length ? 1 : null,
            last_page: 1,
            per_page: 15,
            to: requests.length || null,
            total: requests.length,
          },
        })
      }
      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderAttendancePage('/admin/attendance?view=corrections')
    expect(await screen.findByText('Missed morning out scan.')).toBeInTheDocument()

    // 1-click quick approve fires immediately without opening a dialog
    const approveButtons = screen.getAllByRole('button', { name: /^Approve$/i })
    await user.click(approveButtons[0])
    await waitFor(() => {
      expect(quickApprovedIds).toEqual([601])
    })
    expect(screen.queryByRole('dialog')).toBeNull()

    // Select remaining pending request and bulk approve
    await user.click(screen.getByLabelText(/Select correction request CR-2026-0602/i))
    await user.click(screen.getByRole('button', { name: /Approve Selected \(1\)/i }))
    await waitFor(() => {
      expect(bulkApprovedIds).toEqual([[602]])
    })
  })

  it('deep-links directly to ?view=corrections and opens secondary actions via More menu', async () => {
    const user = userEvent.setup()

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString()
      const method = init?.method ?? 'GET'

      if (url.endsWith('/auth/me')) {
        return jsonResponse({ data: adminUser })
      }
      if (url.includes('/admin/attendance/correction-requests') && method === 'GET') {
        return jsonResponse({
          data: [],
          pending_count: 0,
          meta: { current_page: 1, from: null, last_page: 1, per_page: 10, to: null, total: 0 },
        })
      }
      if (url.includes('/admin/interns')) {
        return jsonResponse({
          data: [activeIntern],
          meta: { current_page: 1, from: 1, last_page: 1, per_page: 100, to: 1, total: 1 },
        })
      }
      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderAttendancePage('/admin/attendance?view=corrections')

    const correctionsButton = await screen.findByRole('button', { name: /Correction Requests/i })
    expect(correctionsButton).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('heading', { name: /Correction Requests/i })).toBeInTheDocument()

    // Open More dropdown and launch Half-Day / Special Duty dialog
    await user.click(screen.getByRole('button', { name: /More attendance actions/i }))
    await user.click(await screen.findByRole('menuitem', { name: /Half-Day \/ Special Duty/i }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })
})
