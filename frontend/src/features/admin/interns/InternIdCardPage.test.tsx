import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '@/app/providers/AuthProvider'
import { QueryProvider } from '@/app/providers/QueryProvider'
import { appRoutes } from '@/app/router'
import { clearAuthToken, setAuthToken } from '@/lib/api/client'
import type { User } from '@/types/auth'
import type { IdCardData } from '@/types/qr'

const adminUser: User = {
  id: 1,
  name: 'DSWD Admin',
  email: 'admin@dswd.gov.ph',
  role: 'admin',
  account_status: 'active',
  created_at: '2026-12-01T08:00:00+08:00',
}

const initialCard: IdCardData = {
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
    token: 'a'.repeat(64),
    is_active: true,
    issued_at: '2026-12-10T08:00:00+08:00',
    revoked_at: null,
    revoke_reason: null,
    issued_by: { id: 1, name: 'DSWD Admin' },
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

describe('Admin InternIdCardPage', () => {
  beforeEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  afterEach(() => {
    clearAuthToken()
  })

  it('previews the intern ID card and replaces the QR code with confirmation reason', async () => {
    const user = userEvent.setup()
    let currentCard = initialCard
    let replaceBody: Record<string, unknown> | null = null

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.endsWith('/auth/me')) return jsonResponse({ data: adminUser })
      if (url.endsWith('/admin/interns/22/id-card')) {
        return jsonResponse({ data: currentCard })
      }
      if (url.endsWith('/admin/interns/22/qr/replace') && init?.method === 'POST') {
        replaceBody = JSON.parse(String(init.body)) as Record<string, unknown>
        const newQr = {
          ...initialCard.qr_code!,
          id: 11,
          token: 'b'.repeat(64),
          issued_at: '2026-12-10T09:30:00+08:00',
        }
        currentCard = { ...currentCard, qr_code: newQr }
        return jsonResponse({ data: newQr }, 201)
      }
      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderAdminAt('/admin/interns/22/id-card')

    expect(await screen.findByText('Intern ID Card & QR')).toBeInTheDocument()
    expect(screen.getAllByText('OJT-2026-0022').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Cebu Technological University').length).toBeGreaterThan(0)
    expect(screen.getByRole('img', { name: /Attendance QR code for Juan Santos Dela Cruz/i })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Replace QR/i }))

    const dialog = await screen.findByRole('dialog')
    const textarea = within(dialog).getByRole('textbox')
    await user.type(textarea, 'Lost ID card at office')
    await user.click(within(dialog).getByRole('button', { name: /^Replace QR$/i }))

    await waitFor(() => {
      expect(replaceBody).toEqual({ reason: 'Lost ID card at office' })
    })
    expect(await screen.findByText(/replacement QR code has been issued/i)).toBeInTheDocument()
  })

  it('revokes an active QR code and switches to the Generate QR state', async () => {
    const user = userEvent.setup()
    let currentCard = initialCard
    let revokeBody: Record<string, unknown> | null = null

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.endsWith('/auth/me')) return jsonResponse({ data: adminUser })
      if (url.endsWith('/admin/interns/22/id-card')) {
        return jsonResponse({ data: currentCard })
      }
      if (url.endsWith('/admin/interns/22/qr/revoke') && init?.method === 'POST') {
        revokeBody = JSON.parse(String(init.body)) as Record<string, unknown>
        currentCard = { ...currentCard, qr_code: null }
        return jsonResponse({
          data: {
            ...initialCard.qr_code!,
            is_active: false,
            revoked_at: '2026-12-10T10:00:00+08:00',
            revoke_reason: String(revokeBody.reason),
          },
        })
      }
      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderAdminAt('/admin/interns/22/id-card')

    expect(await screen.findByRole('button', { name: /Revoke QR/i })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Revoke QR/i }))

    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByRole('textbox'), 'ID reported stolen')
    await user.click(within(dialog).getByRole('button', { name: /^Revoke QR$/i }))

    await waitFor(() => {
      expect(revokeBody).toEqual({ reason: 'ID reported stolen' })
    })

    expect(await screen.findByRole('button', { name: /Generate QR/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Print ID Card/i })).toBeDisabled()
  })
})
