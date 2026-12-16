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

const pendingApplicant: User = {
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

describe('Admin RegistrationsPage', () => {
  beforeEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  afterEach(() => {
    clearAuthToken()
  })

  it('lists pending registrations and approves via confirm dialog', async () => {
    const user = userEvent.setup()

    let approved = false
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.endsWith('/auth/me')) {
        return jsonResponse({ data: adminUser })
      }
      if (url.includes('/admin/registrations/10/approve') && init?.method === 'POST') {
        approved = true
        return jsonResponse({
          data: {
            ...pendingApplicant,
            account_status: 'active',
            intern_profile: {
              ...pendingApplicant.intern_profile!,
              intern_code: 'OJT-2026-0001',
              approved_at: '2026-12-10T10:00:00+08:00',
            },
          },
        })
      }
      if (url.includes('/admin/registrations')) {
        return jsonResponse({
          data: approved ? [] : [pendingApplicant],
          meta: {
            current_page: 1,
            from: approved ? null : 1,
            last_page: 1,
            per_page: 15,
            to: approved ? null : 1,
            total: approved ? 0 : 1,
          },
        })
      }
      return jsonResponse({}, 404)
    })

    renderAdminAt('/admin/registrations')

    expect(await screen.findByText('Clara, Maria')).toBeInTheDocument()
    expect(screen.getByText('480 hrs')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /actions for clara, maria/i }))
    await user.click(await screen.findByRole('menuitem', { name: /approve applicant/i }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /approve intern/i }))

    expect(await screen.findByText(/Approved Maria Clara \(OJT-2026-0001\)/)).toBeInTheDocument()
    expect(await screen.findByText('No pending registrations')).toBeInTheDocument()
  })

  it('requires a reason before rejecting a registration', async () => {
    const user = userEvent.setup()
    let capturedReason = ''

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.endsWith('/auth/me')) return jsonResponse({ data: adminUser })
      if (url.includes('/admin/registrations/10/reject') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as { reason: string }
        capturedReason = body.reason
        return jsonResponse({
          data: {
            ...pendingApplicant,
            account_status: 'rejected',
            intern_profile: {
              ...pendingApplicant.intern_profile!,
              rejection_reason: body.reason,
            },
          },
        })
      }
      if (url.includes('/admin/registrations')) {
        return jsonResponse({
          data: capturedReason ? [] : [pendingApplicant],
          meta: {
            current_page: 1,
            from: capturedReason ? null : 1,
            last_page: 1,
            per_page: 15,
            to: capturedReason ? null : 1,
            total: capturedReason ? 0 : 1,
          },
        })
      }
      return jsonResponse({}, 404)
    })

    renderAdminAt('/admin/registrations')
    expect(await screen.findByText('Clara, Maria')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /actions for clara, maria/i }))
    await user.click(await screen.findByRole('menuitem', { name: /^reject$/i }))
    const dialog = await screen.findByRole('dialog')
    const confirmBtn = within(dialog).getByRole('button', { name: /reject application/i })
    expect(confirmBtn).toBeDisabled()

    await user.type(within(dialog).getByLabelText(/reason for rejection/i), 'Incomplete endorsement')
    expect(confirmBtn).toBeEnabled()
    await user.click(confirmBtn)

    await waitFor(() => {
      expect(capturedReason).toBe('Incomplete endorsement')
    })
    expect(await screen.findByText(/Rejected registration for Maria Clara/)).toBeInTheDocument()
  })

  it('shows error state with retry button when loading fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.endsWith('/auth/me')) return jsonResponse({ data: adminUser })
      return jsonResponse({ message: 'Server unavailable' }, 500)
    })

    renderAdminAt('/admin/registrations')

    expect(await screen.findByText('Unable to load records')).toBeInTheDocument()
    expect(screen.getByText('Server unavailable')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
  })
})
