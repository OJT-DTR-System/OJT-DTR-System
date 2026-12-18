import { render, screen, waitFor } from '@testing-library/react'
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

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function renderAuditLogsPage() {
  setAuthToken('admin-token')
  const memoryRouter = createMemoryRouter(appRoutes, {
    initialEntries: ['/admin/audit-logs'],
  })
  return render(
    <QueryProvider>
      <AuthProvider>
        <RouterProvider router={memoryRouter} />
      </AuthProvider>
    </QueryProvider>,
  )
}

describe('AuditLogsPage', () => {
  beforeEach(() => {
    clearAuthToken()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    clearAuthToken()
  })

  it('renders read-only audit logs and applies action filter', async () => {
    const user = userEvent.setup()
    const requestedUrls: string[] = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      requestedUrls.push(url)

      if (url.endsWith('/auth/me')) {
        return jsonResponse({ data: adminUser })
      }

      if (url.includes('/admin/audit-logs')) {
        return jsonResponse({
          data: [
            {
              id: 1,
              user_id: 1,
              actor: { id: 1, name: 'DSWD Admin', email: 'admin@dswd.gov.ph' },
              action: 'schedule.created',
              subject_type: 'App\\Models\\WorkSchedule',
              subject_id: 2,
              old_values: null,
              new_values: { name: 'Compressed Week' },
              reason: 'Initial setup',
              ip_address: '127.0.0.1',
              created_at: '2026-12-10T10:00:00+08:00',
            },
          ],
          filters: {
            actions: ['intern.approved', 'schedule.created'],
            admins: [{ id: 1, name: 'DSWD Admin' }],
          },
          meta: { current_page: 1, from: 1, last_page: 1, per_page: 10, to: 1, total: 1 },
        })
      }

      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderAuditLogsPage()

    expect(await screen.findByText('Initial setup')).toBeInTheDocument()
    expect(screen.getAllByText('Schedule Created').length).toBeGreaterThan(0)
    expect(screen.queryByRole('columnheader', { name: /subject/i })).not.toBeInTheDocument()
    expect(requestedUrls.some((u) => u.includes('per_page=10'))).toBe(true)
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /edit/i })).not.toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText(/^Action$/i), 'intern.approved')

    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes('action=intern.approved'))).toBe(true)
    })
  })

  it('opens the read-only detail dialog with structured before/after changes', async () => {
    const user = userEvent.setup()

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.endsWith('/auth/me')) {
        return jsonResponse({ data: adminUser })
      }
      if (url.includes('/admin/audit-logs')) {
        return jsonResponse({
          data: [
            {
              id: 42,
              user_id: 1,
              actor: { id: 1, name: 'DSWD Admin', email: 'admin@dswd.gov.ph' },
              action: 'attendance.corrected',
              subject_type: 'App\\Models\\AttendanceLog',
              subject_id: 9,
              old_values: { logged_at: '08:15 AM' },
              new_values: { logged_at: '08:00 AM' },
              reason: 'Biometric clock drift',
              ip_address: '127.0.0.1',
              created_at: '2026-12-10T10:00:00+08:00',
            },
          ],
          filters: {
            actions: ['attendance.corrected'],
            admins: [{ id: 1, name: 'DSWD Admin' }],
          },
          meta: { current_page: 1, from: 1, last_page: 1, per_page: 10, to: 1, total: 1 },
        })
      }
      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderAuditLogsPage()

    await user.click(await screen.findByRole('button', { name: /inspect audit entry #42/i }))

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Audit Entry #42')
    expect(dialog).toHaveTextContent('Attendance Log #9')
    expect(dialog).toHaveTextContent('Logged At')
    expect(dialog).toHaveTextContent('08:15 AM')
    expect(dialog).toHaveTextContent('08:00 AM')
    expect(dialog).toHaveTextContent('127.0.0.1')

    await user.click(screen.getByRole('button', { name: /^Close$/i }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('flattens nested settings diffs and hides unchanged fields until toggled', async () => {
    const user = userEvent.setup()

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.endsWith('/auth/me')) {
        return jsonResponse({ data: adminUser })
      }
      if (url.includes('/admin/audit-logs')) {
        return jsonResponse({
          data: [
            {
              id: 55,
              user_id: 1,
              actor: { id: 1, name: 'DSWD Admin', email: 'admin@dswd.gov.ph' },
              action: 'id_template.updated',
              subject_type: 'App\\Models\\IdTemplateSetting',
              subject_id: 1,
              old_values: {
                name: 'DSWD Standard OJT ID',
                settings: {
                  qr: { size_mm: 26 },
                  colors: { header_bg: '#172554' },
                },
              },
              new_values: {
                name: 'DSWD Standard OJT ID',
                settings: {
                  qr: { size_mm: 26 },
                  colors: { header_bg: '#003da5' },
                },
              },
              reason: 'Brand color refresh',
              ip_address: '127.0.0.1',
              created_at: '2026-12-10T10:00:00+08:00',
            },
          ],
          filters: {
            actions: ['id_template.updated'],
            admins: [{ id: 1, name: 'DSWD Admin' }],
          },
          meta: { current_page: 1, from: 1, last_page: 1, per_page: 10, to: 1, total: 1 },
        })
      }
      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderAuditLogsPage()

    expect(await screen.findByText('Brand color refresh')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /inspect audit entry #55/i }))

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Settings › Colors')
    expect(dialog).toHaveTextContent('Header Background')
    expect(dialog).toHaveTextContent('#172554')
    expect(dialog).toHaveTextContent('#003DA5')
    expect(dialog).not.toHaveTextContent('DSWD Standard OJT ID')

    await user.click(screen.getByRole('button', { name: /show 2 unchanged/i }))
    expect(dialog).toHaveTextContent('DSWD Standard OJT ID')
    expect(dialog).toHaveTextContent('Size (mm)')
  })

  it('shows an error alert with retry when loading audit logs fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.endsWith('/auth/me')) {
        return jsonResponse({ data: adminUser })
      }
      if (url.includes('/admin/audit-logs')) {
        return jsonResponse({ message: 'Server unavailable' }, 500)
      }
      return jsonResponse({ message: 'Not found' }, 404)
    })

    renderAuditLogsPage()

    expect(await screen.findByRole('alert')).toHaveTextContent('Server unavailable')
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
  })
})
