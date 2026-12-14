import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '@/app/providers/AuthProvider'
import { QueryProvider } from '@/app/providers/QueryProvider'
import { appRoutes } from '@/app/router'
import { clearAuthToken, setAuthToken } from '@/lib/api/client'
import type { User } from '@/types/auth'
import {
  DEFAULT_ID_TEMPLATE_SETTINGS,
  type IdTemplate,
} from '@/types/idTemplate'
import type { IdCardData } from '@/types/qr'

const adminUser: User = {
  id: 1,
  name: 'DSWD Admin',
  email: 'admin@dswd.gov.ph',
  role: 'admin',
  account_status: 'active',
  created_at: '2026-12-01T08:00:00+08:00',
}

const sampleCard: IdCardData = {
  user_id: 0,
  intern_code: 'DSWD-2026-0001',
  full_name: 'Juan Dela Cruz',
  first_name: 'Juan',
  middle_name: null,
  last_name: 'Dela Cruz',
  school: 'Polytechnic University of the Philippines',
  course: 'BS Information Technology',
  account_status: 'active',
  qr_code: {
    id: 0,
    token: 'PREVIEW-TOKEN-0001',
    is_active: true,
    issued_at: null,
    revoked_at: null,
    revoke_reason: null,
  },
}

const activeInternList: User[] = [
  {
    id: 10,
    name: 'Maria Santos',
    email: 'maria@example.com',
    role: 'intern',
    account_status: 'active',
    created_at: '2026-12-01T08:00:00+08:00',
    intern_profile: {
      id: 10,
      intern_code: 'OJT-2026-0010',
      first_name: 'Maria',
      middle_name: null,
      last_name: 'Santos',
      school: 'PUP Manila',
      course: 'BSIT',
      required_hours: 486,
      required_minutes: 29160,
      contact_number: null,
      start_date: '2026-12-01',
      expected_end_date: null,
      ojt_status: 'ongoing',
      approved_at: '2026-12-01T08:00:00+08:00',
      completed_at: null,
      rejection_reason: null,
    },
  },
]

const mariaCard: IdCardData = {
  user_id: 10,
  intern_code: 'OJT-2026-0010',
  full_name: 'Maria Santos',
  first_name: 'Maria',
  middle_name: null,
  last_name: 'Santos',
  school: 'PUP Manila',
  course: 'BSIT',
  account_status: 'active',
  qr_code: {
    id: 5,
    token: 'm'.repeat(64),
    is_active: true,
    issued_at: '2026-12-01T08:00:00+08:00',
    revoked_at: null,
    revoke_reason: null,
  },
}

function makeTemplate(overrides: Partial<IdTemplate> = {}): IdTemplate {
  return {
    id: 1,
    name: 'DSWD Standard OJT ID (CR80 Portrait)',
    is_active: true,
    settings: structuredClone(DEFAULT_ID_TEMPLATE_SETTINGS),
    custom_logo_url: null,
    updated_by: { id: 1, name: 'DSWD Admin', email: 'admin@dswd.gov.ph' },
    created_at: '2026-12-14T08:00:00+08:00',
    updated_at: '2026-12-14T08:00:00+08:00',
    ...overrides,
  }
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function renderEditor() {
  setAuthToken('admin-token')
  const memoryRouter = createMemoryRouter(appRoutes, {
    initialEntries: ['/admin/id-template'],
  })
  return render(
    <QueryProvider>
      <AuthProvider>
        <RouterProvider router={memoryRouter} />
      </AuthProvider>
    </QueryProvider>,
  )
}

describe('Admin IdTemplateEditorPage', () => {
  beforeEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  afterEach(() => {
    clearAuthToken()
  })

  it('loads active template in full-screen studio, updates live preview, and saves to API', async () => {
    const user = userEvent.setup()
    let currentTemplate = makeTemplate()
    let savedPayload: {
      name: string
      reason?: string | null
      settings: IdTemplate['settings']
    } | null = null

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString()
      const method = init?.method ?? 'GET'

      if (url.endsWith('/auth/me')) return jsonResponse({ data: adminUser })
      if (url.includes('/admin/interns?')) {
        return jsonResponse({
          data: activeInternList,
          meta: { current_page: 1, last_page: 1, per_page: 50, total: 1 },
        })
      }
      if (url.includes('/admin/id-template/preview')) {
        return jsonResponse({
          data: {
            template: currentTemplate,
            sample_card: sampleCard,
            cards: [],
          },
        })
      }
      if (url.endsWith('/admin/id-template') && method === 'GET') {
        return jsonResponse({ data: currentTemplate })
      }
      if (url.endsWith('/admin/id-template') && method === 'PUT') {
        const parsed = JSON.parse(String(init?.body)) as {
          name: string
          reason?: string | null
          settings: IdTemplate['settings']
        }
        savedPayload = parsed
        currentTemplate = makeTemplate({
          name: parsed.name,
          settings: parsed.settings,
        })
        return jsonResponse({ data: currentTemplate })
      }
      return jsonResponse({ message: `Unexpected ${method} ${url}` }, 404)
    })

    renderEditor()

    // Full-screen editor loads with Back button, 135% default zoom, and sample intern preview.
    expect(await screen.findByText('Juan Dela Cruz')).toBeInTheDocument()
    expect(screen.getByText('ID Template Editor')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Back/i })).toHaveAttribute('href', '/admin')
    expect(screen.getByRole('button', { name: '135%' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/54 mm × 86 mm \(portrait\)/)).toBeInTheDocument()

    // Switch to CR80 Landscape preset and confirm live preview dimensions update.
    await user.click(screen.getByRole('button', { name: /CR80 Landscape/i }))
    expect(screen.getByText(/86 mm × 54 mm \(landscape\)/)).toBeInTheDocument()

    // Edit header title inline directly on the ID card preview.
    await user.click(screen.getByRole('button', { name: 'Edit Header Title' }))
    const headerTitleInput = screen.getByLabelText('Header Title')
    await user.clear(headerTitleInput)
    await user.type(headerTitleInput, 'DSWD Region VII OJT ID{Enter}')
    expect(screen.getByText('DSWD Region VII OJT ID')).toBeInTheDocument()

    // Add optional audit note and save template.
    await user.type(
      screen.getByLabelText(/Change Note/i),
      'Landscape layout for Region VII',
    )
    await user.click(screen.getByRole('button', { name: /Save Template/i }))

    await waitFor(() => {
      expect(
        screen.getByText('ID template saved and recorded in the audit log.'),
      ).toBeInTheDocument()
    })

    expect(savedPayload).not.toBeNull()
    expect(savedPayload!.reason).toBe('Landscape layout for Region VII')
    expect(savedPayload!.settings.dimensions.orientation).toBe('landscape')
  })

  it('switches preview to a real active intern and triggers single-card printing', async () => {
    const user = userEvent.setup()
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {})
    const currentTemplate = makeTemplate()

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString()

      if (url.endsWith('/auth/me')) return jsonResponse({ data: adminUser })
      if (url.includes('/admin/interns?')) {
        return jsonResponse({
          data: activeInternList,
          meta: { current_page: 1, last_page: 1, per_page: 50, total: 1 },
        })
      }
      if (url.includes('/admin/id-template/preview')) {
        const hasMaria = url.includes('intern_ids%5B%5D=10') || url.includes('intern_ids[]=10')
        return jsonResponse({
          data: {
            template: currentTemplate,
            sample_card: sampleCard,
            cards: hasMaria ? [mariaCard] : [],
          },
        })
      }
      if (url.endsWith('/admin/id-template')) {
        return jsonResponse({ data: currentTemplate })
      }
      return jsonResponse({ message: `Unexpected ${url}` }, 404)
    })

    renderEditor()

    expect(await screen.findByRole('option', { name: /Maria Santos/i })).toBeInTheDocument()

    // Pick Maria Santos from the intern preview dropdown.
    await user.selectOptions(screen.getByLabelText('Preview intern'), '10')
    await waitFor(() => {
      expect(
        screen.getByRole('article', { name: 'DSWD OJT ID Card for Maria Santos' }),
      ).toBeInTheDocument()
    })

    // Trigger Print Card.
    await user.click(screen.getByRole('button', { name: /Print Card/i }))
    expect(printSpy).toHaveBeenCalledTimes(1)
  })
})
