import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { InternDetailPage } from '@/features/admin/interns/InternDetailPage'
import { RegisterPage } from '@/features/auth/pages/RegisterPage'
import { internsApi } from '@/lib/api/endpoints/interns'
import { officesApi } from '@/lib/api/endpoints/offices'
import type { User } from '@/types/auth'
import type { Office } from '@/types/office'

vi.mock('@/lib/api/endpoints/offices', () => ({
  officesApi: {
    listPublic: vi.fn(),
    listAdmin: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
}))

vi.mock('@/lib/api/endpoints/interns', () => ({
  internsApi: {
    list: vi.fn(),
    get: vi.fn(),
    update: vi.fn(),
    updateStatus: vi.fn(),
    updateOffice: vi.fn(),
  },
}))

const mockOffices: Office[] = [
  {
    id: 1,
    name: 'Policy and Plans Division (PPD)',
    is_active: true,
    interns_count: 2,
    created_at: null,
    updated_at: null,
  },
  {
    id: 2,
    name: 'Innovations Division',
    is_active: true,
    interns_count: 1,
    created_at: null,
    updated_at: null,
  },
]

const mockIntern: User = {
  id: 42,
  name: 'Juan Dela Cruz',
  email: 'juan@example.com',
  role: 'intern',
  account_status: 'active',
  created_at: '2026-06-01T08:00:00+08:00',
  intern_profile: {
    id: 10,
    intern_code: 'INT-2026-0001',
    last_name: 'Dela Cruz',
    first_name: 'Juan',
    middle_name: null,
    school: 'USTP',
    course: 'BSIT',
    office_id: 1,
    office: {
      id: 1,
      name: 'Policy and Plans Division (PPD)',
      is_active: true,
    },
    section_unit: null,
    contact_number: null,
    required_minutes: 30000,
    required_hours: 500,
    start_date: '2026-06-01',
    expected_end_date: null,
    ojt_status: 'ongoing',
    completed_at: null,
    approved_at: '2026-06-01T09:00:00+08:00',
    rejection_reason: null,
  },
}

function renderWithQuery(ui: React.ReactNode, initialEntries = ['/']) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Office assignment flows', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(officesApi.listPublic).mockResolvedValue(mockOffices)
    vi.mocked(officesApi.listAdmin).mockResolvedValue(mockOffices)
    vi.mocked(internsApi.get).mockResolvedValue(mockIntern)
  })

  it('renders active offices in the registration dropdown', async () => {
    renderWithQuery(<RegisterPage />, ['/register'])

    const select = await screen.findByLabelText(/Assigned Office \/ Division/i)
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Policy and Plans Division (PPD)' })).toBeInTheDocument()
      expect(screen.getByRole('option', { name: 'Innovations Division' })).toBeInTheDocument()
    })
    expect(select).toHaveAttribute('aria-required', 'true')
  })

  it('displays Unassigned section/unit on InternDetailPage and submits admin office edit with reason', async () => {
    const user = userEvent.setup()
    vi.mocked(internsApi.updateOffice).mockResolvedValue({
      ...mockIntern,
      intern_profile: {
        ...mockIntern.intern_profile!,
        office_id: 2,
        office: { id: 2, name: 'Innovations Division', is_active: true },
        section_unit: 'RICT Unit',
      },
    })

    renderWithQuery(
      <Routes>
        <Route path="/admin/interns/:id" element={<InternDetailPage />} />
      </Routes>,
      ['/admin/interns/42'],
    )

    expect(await screen.findByText('Policy and Plans Division (PPD)')).toBeInTheDocument()
    expect(screen.getByText('Unassigned')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Edit$/i }))

    await user.selectOptions(screen.getByLabelText(/Assigned Office \/ Division/i), '2')
    await user.type(screen.getByLabelText(/Section \/ Unit/i), 'RICT Unit')
    await user.type(screen.getByLabelText(/Reason for change/i), 'Transferred per memo')
    await user.click(screen.getByRole('button', { name: /Save Assignment/i }))

    await waitFor(() => {
      expect(internsApi.updateOffice).toHaveBeenCalledWith(42, {
        office_id: 2,
        section_unit: 'RICT Unit',
        reason: 'Transferred per memo',
      })
    })
  })
})
