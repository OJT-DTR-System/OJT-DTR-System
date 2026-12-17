import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { scannerApi } from '@/lib/api/endpoints/scanner'
import { AdminScannerPage } from './AdminScannerPage'

function renderAdminScannerPage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  })

  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <AdminScannerPage />
      </QueryClientProvider>
    </MemoryRouter>,
  )
}

describe('AdminScannerPage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('loads inactive session, generates a one-time scanner URL, and revokes it', async () => {
    const user = userEvent.setup()

    vi.spyOn(scannerApi, 'getSession').mockResolvedValueOnce({
      status: 'inactive',
      created_at: null,
      expires_at: null,
      last_used_at: null,
      created_by_name: null,
    })
    vi.spyOn(scannerApi, 'adminRecent').mockResolvedValue([])
    const createSpy = vi
      .spyOn(scannerApi, 'createSession')
      .mockResolvedValueOnce({
        status: 'pending',
        created_at: '2026-12-14T08:00:00+08:00',
        expires_at: '2026-12-14T23:59:59+08:00',
        last_used_at: null,
        created_by_name: 'Admin User',
        claim_token: '15|claim-token-secret',
      })
    const revokeSpy = vi
      .spyOn(scannerApi, 'revokeSession')
      .mockResolvedValueOnce({
        status: 'inactive',
        created_at: null,
        expires_at: null,
        last_used_at: null,
        created_by_name: null,
      })

    renderAdminScannerPage()

    await screen.findByText('Inactive')

    // Choose 1 Day preset and generate URL
    await user.click(await screen.findByRole('radio', { name: /1 Day/i }))
    await user.click(
      screen.getByRole('button', { name: /Generate Scanner URL/i }),
    )

    expect(createSpy).toHaveBeenCalledWith(1)
    const urlInput = (await screen.findByLabelText(
      'Generated scanner URL',
    )) as HTMLInputElement
    expect(urlInput.value).toContain('/scanner/15%7Cclaim-token-secret')

    // Toggle kiosk setup QR code
    await user.click(screen.getByRole('button', { name: /Show QR/i }))
    expect(
      screen.getByText(/Scan with kiosk tablet or phone camera to claim/i),
    ).toBeInTheDocument()

    // End scanning requires inline confirmation before revoking the session
    await user.click(screen.getByRole('button', { name: /End Scanning/i }))
    expect(revokeSpy).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: /Confirm End/i }))
    expect(revokeSpy).toHaveBeenCalledTimes(1)
    await waitFor(() => {
      expect(screen.queryByLabelText('Generated scanner URL')).toBeNull()
    })
  })

  it('displays recent scans feed, All/Issues toggle, and attendance link when session is active', async () => {
    vi.spyOn(scannerApi, 'getSession').mockResolvedValueOnce({
      status: 'active',
      created_at: '2026-12-14T07:30:00+08:00',
      expires_at: '2026-12-17T23:59:59+08:00',
      last_used_at: '2026-12-14T08:15:00+08:00',
      created_by_name: 'Admin User',
    })
    vi.spyOn(scannerApi, 'adminRecent').mockResolvedValueOnce([
      {
        state: 'duplicate',
        message: 'Attendance Already Recorded',
        intern_name: 'Ana Reyes',
        intern_email: 'ana.reyes@example.com',
        intern_code: 'OJT-2026-0003',
        session: 'morning_in',
        session_label: 'Morning Time In',
        action: 'Time In',
        is_late: false,
        recorded_at: '2026-12-14T08:16:00+08:00',
        recorded_time: '8:16:00 AM',
        credited_time: null,
        work_date: '2026-12-14',
        scan_id: 22,
      },
      {
        state: 'success',
        message: 'Attendance Successfully Recorded',
        intern_name: 'Maria Santos',
        intern_email: 'maria.santos@example.com',
        intern_code: 'OJT-2026-0002',
        session: 'morning_in',
        session_label: 'Morning Time In',
        action: 'Time In',
        is_late: true,
        recorded_at: '2026-12-14T08:15:00+08:00',
        recorded_time: '8:15:00 AM',
        credited_time: '8:15:00 AM',
        work_date: '2026-12-14',
        scan_id: 21,
      },
      {
        state: 'success',
        message: 'Attendance Successfully Recorded',
        intern_name: 'Juan Dela Cruz',
        intern_email: 'juan.delacruz@example.com',
        intern_code: 'OJT-2026-0001',
        session: 'morning_in',
        session_label: 'Morning Time In',
        action: 'Time In',
        is_late: false,
        recorded_at: '2026-12-14T07:55:00+08:00',
        recorded_time: '7:55:00 AM',
        credited_time: '8:00:00 AM',
        work_date: '2026-12-14',
        scan_id: 20,
      },
    ])

    renderAdminScannerPage()

    expect(await screen.findByText('Ana Reyes')).toBeInTheDocument()
    expect(screen.getByText('Recent Scans')).toBeInTheDocument()
    expect(screen.getByText('Maria Santos')).toBeInTheDocument()
    expect(screen.getByText('maria.santos@example.com')).toBeInTheDocument()
    expect(screen.getByText('Juan Dela Cruz')).toBeInTheDocument()
    expect(screen.queryByText('OJT-2026-0002')).toBeNull()
    expect(screen.getByText('8:15:00 AM')).toBeInTheDocument()
    expect(screen.getByText('8:00:00 AM')).toBeInTheDocument()
    expect(screen.getByText('Active')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: /View full attendance/i }),
    ).toHaveAttribute('href', '/admin/attendance')

    // Filter recent scans to Issues only
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /^Issues$/i }))
    expect(screen.getByText('Ana Reyes')).toBeInTheDocument()
    expect(screen.queryByText('Maria Santos')).toBeNull()
    expect(screen.queryByText('Juan Dela Cruz')).toBeNull()

    // Switch back to All scans
    await user.click(screen.getByRole('button', { name: /^All$/i }))
    expect(screen.getByText('Maria Santos')).toBeInTheDocument()
  })
})
