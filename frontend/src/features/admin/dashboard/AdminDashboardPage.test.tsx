import { render, screen, waitFor } from '@testing-library/react'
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
  id: 14,
  name: 'Maria Clara',
  email: 'maria@example.com',
  role: 'intern',
  account_status: 'pending',
  created_at: '2026-12-09T09:00:00+08:00',
  intern_profile: {
    id: 104,
    intern_code: null,
    last_name: 'Clara',
    first_name: 'Maria',
    middle_name: null,
    school: 'University of San Carlos',
    course: 'BS Information Technology',
    contact_number: null,
    required_minutes: 30000,
    required_hours: 500,
    start_date: '2026-12-15',
    expected_end_date: null,
    ojt_status: 'ongoing',
    completed_at: null,
    approved_at: null,
    rejection_reason: null,
  },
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

describe('AdminDashboardPage', () => {
  beforeEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  afterEach(() => {
    clearAuthToken()
  })

  it('renders live summary counts, pending queue, and recent interns', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)

      if (url.endsWith('/api/v1/auth/me')) {
        return jsonResponse({ data: adminUser })
      }
      if (url.includes('/api/v1/admin/registrations')) {
        return jsonResponse({
          data: [pendingApplicant],
          meta: { current_page: 1, last_page: 1, per_page: 5, total: 3 },
        })
      }
      if (url.includes('/api/v1/admin/interns')) {
        return jsonResponse({
          data: [activeIntern],
          meta: { current_page: 1, last_page: 1, per_page: 5, total: 12 },
        })
      }
      return jsonResponse({ message: 'Not found' }, 404)
    })

    setAuthToken('admin-token')
    const router = createMemoryRouter(appRoutes, { initialEntries: ['/admin'] })

    render(
      <QueryProvider>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryProvider>,
    )

    expect(await screen.findByRole('heading', { name: 'Hi DSWD Admin' })).toBeInTheDocument()

    await waitFor(() => {
      expect(screen.getByText('Clara, Maria')).toBeInTheDocument()
      const internName = screen.getByText('Dela Cruz, Juan')
      expect(internName).toBeInTheDocument()
      expect(internName).toHaveAttribute('title', 'Dela Cruz, Juan Santos')
      expect(screen.getByText('OJT-2026-0022')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /Pending Approvals.*3/ })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'View all intern records' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Review pending registrations' })).toBeInTheDocument()
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
    })
  })
})
