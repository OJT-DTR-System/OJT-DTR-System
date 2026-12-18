import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '@/app/providers/AuthProvider'
import { QueryProvider } from '@/app/providers/QueryProvider'
import { appRoutes } from '@/app/router'
import { clearAuthToken, setAuthToken } from '@/lib/api/client'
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
    middle_name: 'Santos',
    school: 'Cebu Technological University',
    course: 'BS Computer Science',
    contact_number: '09181234567',
    required_minutes: 28800,
    required_hours: 480,
    completed_minutes: 6032,
    completed_hours: 100.53,
    remaining_minutes: 22768,
    remaining_hours: 379.47,
    progress_percent: 20.94,
    start_date: '2026-12-05',
    expected_end_date: '2027-03-20',
    ojt_status: 'ongoing',
    completed_at: null,
    approved_at: '2026-12-03T10:15:00+08:00',
    rejection_reason: null,
  },
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function renderAdminAt(path: string) {
  setAuthToken('admin-token')
  const memoryRouter = createMemoryRouter(appRoutes, { initialEntries: [path] })
  return render(
    <QueryProvider>
      <AuthProvider>
        <RouterProvider router={memoryRouter} />
      </AuthProvider>
    </QueryProvider>,
  )
}

describe('Admin Interns pages', () => {
  beforeEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  afterEach(() => {
    clearAuthToken()
  })

  it('lists interns, navigates to detail, and updates required hours', async () => {
    const user = userEvent.setup()
    let currentIntern = activeIntern
    let patchPayload: Record<string, unknown> | null = null

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.endsWith('/auth/me')) return jsonResponse({ data: adminUser })
      if (url.includes('/admin/offices')) return jsonResponse({ data: [] })
      if (url.endsWith('/admin/interns/22') && init?.method === 'PATCH') {
        patchPayload = JSON.parse(String(init.body)) as Record<string, unknown>
        currentIntern = {
          ...currentIntern,
          intern_profile: {
            ...currentIntern.intern_profile!,
            required_hours: Number(patchPayload.required_hours),
            required_minutes: Number(patchPayload.required_hours) * 60,
          },
        }
        return jsonResponse({ data: currentIntern })
      }
      if (url.endsWith('/admin/interns/22')) {
        return jsonResponse({ data: currentIntern })
      }
      if (url.includes('/admin/interns')) {
        return jsonResponse({
          data: [currentIntern],
          meta: {
            current_page: 1,
            from: 1,
            last_page: 1,
            per_page: 15,
            to: 1,
            total: 1,
          },
        })
      }
      return jsonResponse({}, 404)
    })

    renderAdminAt('/admin/interns')

    expect(await screen.findByRole('link', { name: 'Dela Cruz, Juan Santos' })).toBeInTheDocument()
    expect(screen.getByText('100h 32m / 480h')).toBeInTheDocument()
    expect(screen.getByText('379h 28m left · 21%')).toBeInTheDocument()
    expect(screen.getByText('Ongoing')).toBeInTheDocument()
    expect(screen.queryByText('Active')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /actions for dela cruz, juan santos/i }))
    expect(screen.queryByRole('menuitem', { name: /view details/i })).not.toBeInTheDocument()
    await user.click(await screen.findByRole('menuitem', { name: /manage intern/i }))

    const hoursInput = await screen.findByLabelText(/required ojt hours/i)
    expect(hoursInput).toHaveValue(480)
    expect(screen.getByRole('progressbar', { name: /ojt completion progress/i })).toHaveAttribute('aria-valuenow', '21')
    expect(screen.getByText('100.53/480 hrs')).toBeInTheDocument()
    expect(screen.getByText('379.47 hrs left')).toBeInTheDocument()

    await user.clear(hoursInput)
    await user.type(hoursInput, '500')
    await user.click(screen.getByRole('button', { name: /save changes/i }))

    await waitFor(() => {
      expect(patchPayload?.required_hours).toBe(500)
    })
    expect(await screen.findByText('Intern profile updated.')).toBeInTheDocument()
  })

  it('deactivates an intern account with required audit reason', async () => {
    const user = userEvent.setup()
    let currentIntern = activeIntern

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.endsWith('/auth/me')) return jsonResponse({ data: adminUser })
      if (url.endsWith('/admin/interns/22/status') && init?.method === 'PATCH') {
        currentIntern = { ...currentIntern, account_status: 'disabled' }
        return jsonResponse({ data: currentIntern })
      }
      if (url.endsWith('/admin/interns/22')) {
        return jsonResponse({ data: currentIntern })
      }
      return jsonResponse({}, 404)
    })

    renderAdminAt('/admin/interns/22')

    const deactivateBtn = await screen.findByRole('button', { name: /deactivate account/i })
    await user.click(deactivateBtn)

    const dialog = await screen.findByRole('dialog')
    const confirmBtn = within(dialog).getByRole('button', { name: /deactivate account/i })
    expect(confirmBtn).toBeDisabled()

    await user.type(
      within(dialog).getByLabelText(/reason for deactivation/i),
      'Withdrawn from internship',
    )
    await user.click(confirmBtn)

    expect(await screen.findByText('Intern account has been deactivated.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /reactivate account/i })).toBeInTheDocument()
  })
})
