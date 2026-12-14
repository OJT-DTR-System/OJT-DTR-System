import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { scannerApi } from '@/lib/api/endpoints/scanner'
import type { ScanResult } from '@/types/scanner'
import { ScannerPage, type ScannerPageProps } from './ScannerPage'

function renderScanner(props: ScannerPageProps = {}) {
  return render(
    <MemoryRouter initialEntries={['/admin/scanner']}>
      <ScannerPage {...props} />
    </MemoryRouter>,
  )
}

vi.mock('@/lib/api/endpoints/scanner', () => ({
  scannerApi: {
    scan: vi.fn(),
  },
}))

const mockedScan = vi.mocked(scannerApi.scan)

describe('ScannerPage', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.useRealTimers()
  })

  it('renders Ready state initially and shows Success details after a valid scan', async () => {
    const successResult: ScanResult = {
      state: 'success',
      message: 'Attendance Successfully Recorded',
      intern_name: 'Maria Santos',
      intern_code: 'OJT-2026-0002',
      session: 'morning_in',
      session_label: 'Morning Time In',
      action: 'Time In',
      is_late: true,
      recorded_at: '2026-12-14T08:20:00+08:00',
      recorded_time: '8:20:00 AM',
      work_date: '2026-12-14',
      scan_id: 10,
    }
    mockedScan.mockResolvedValueOnce(successResult)

    renderScanner({ disableCamera: true, autoResetMs: 4000 })

    expect(screen.getByRole('link', { name: /Back/i })).toHaveAttribute('href', '/admin')
    expect(screen.getByText('Waiting for Scan')).toBeInTheDocument()
    expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute('data-state', 'ready')

    fireEvent.change(screen.getByLabelText(/USB Scanner/i), {
      target: { value: 'valid-token-64' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Submit Scan/i }))

    await waitFor(() => {
      expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute('data-state', 'success')
    })

    expect(screen.getByText('Attendance Successfully Recorded')).toBeInTheDocument()
    expect(screen.getAllByText('Maria Santos').length).toBeGreaterThan(0)
    expect(screen.getByText('Time In')).toBeInTheDocument()
    expect(screen.getAllByText('Morning Time In').length).toBeGreaterThan(0)
    expect(screen.getAllByText('8:20:00 AM').length).toBeGreaterThan(0)
    expect(screen.getByText('Marked Late')).toBeInTheDocument()
  })

  it('shows Duplicate, Invalid QR, and Not Approved states with appropriate styling', async () => {
    mockedScan
      .mockResolvedValueOnce({
        state: 'duplicate',
        message: 'Attendance Already Recorded',
        intern_name: 'Juan Dela Cruz',
        intern_code: 'OJT-2026-0001',
        session: 'morning_in',
        session_label: 'Morning Time In',
        action: 'Time In',
        is_late: null,
        recorded_at: '2026-12-14T07:50:00+08:00',
        recorded_time: '7:50:00 AM',
        work_date: '2026-12-14',
        scan_id: null,
      })
      .mockResolvedValueOnce({
        state: 'invalid_qr',
        message: 'QR Code Not Recognized',
        intern_name: null,
        intern_code: null,
        session: null,
        session_label: null,
        action: null,
        is_late: null,
        recorded_at: '2026-12-14T07:51:00+08:00',
        recorded_time: '7:51:00 AM',
        work_date: '2026-12-14',
        scan_id: null,
      })
      .mockResolvedValueOnce({
        state: 'not_approved',
        message: 'Account Not Approved',
        intern_name: 'Pending Intern',
        intern_code: null,
        session: null,
        session_label: null,
        action: null,
        is_late: null,
        recorded_at: '2026-12-14T07:52:00+08:00',
        recorded_time: '7:52:00 AM',
        work_date: '2026-12-14',
        scan_id: null,
      })

    renderScanner({ disableCamera: true, autoResetMs: 5000 })

    const submitToken = async (token: string, expectedState: string) => {
      fireEvent.change(screen.getByLabelText(/USB Scanner/i), { target: { value: token } })
      fireEvent.click(screen.getByRole('button', { name: /Submit Scan/i }))
      await waitFor(() => {
        expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute(
          'data-state',
          expectedState,
        )
      })
    }

    await submitToken('dup-token', 'duplicate')
    expect(screen.getAllByText('Attendance Already Recorded').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: /Scan Next Now/i }))

    await submitToken('bad-token', 'invalid_qr')
    expect(screen.getAllByText('QR Code Not Recognized').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: /Scan Next Now/i }))

    await submitToken('pending-token', 'not_approved')
    expect(screen.getAllByText('Account Not Approved').length).toBeGreaterThan(0)
  })

  it('displays Server Unreachable state when backend request fails due to network error', async () => {
    mockedScan.mockRejectedValueOnce(new TypeError('Failed to fetch'))

    renderScanner({ disableCamera: true, autoResetMs: 4000 })

    fireEvent.change(screen.getByLabelText(/USB Scanner/i), {
      target: { value: 'any-token' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Submit Scan/i }))

    await waitFor(() => {
      expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute(
        'data-state',
        'network_error',
      )
    })

    expect(screen.getByText('Server Unreachable')).toBeInTheDocument()
  })

  it('auto-returns to Ready state after the configured timeout', async () => {
    vi.useFakeTimers()
    mockedScan.mockResolvedValueOnce({
      state: 'completed',
      message: "Today's Attendance Completed",
      intern_name: 'Juan Dela Cruz',
      intern_code: 'OJT-2026-0001',
      session: null,
      session_label: null,
      action: null,
      is_late: null,
      recorded_at: '2026-12-14T18:10:00+08:00',
      recorded_time: '6:10:00 PM',
      work_date: '2026-12-14',
      scan_id: null,
    })

    renderScanner({ disableCamera: true, autoResetMs: 3000 })

    fireEvent.change(screen.getByLabelText(/USB Scanner/i), {
      target: { value: 'completed-token' },
    })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Submit Scan/i }))
    })

    expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute('data-state', 'completed')

    await act(async () => {
      vi.advanceTimersByTime(3000)
    })

    expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute('data-state', 'ready')
    expect(screen.getByText('Waiting for Scan')).toBeInTheDocument()
  })
})
