import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { ApiError } from '@/lib/api/errors'
import { clearKioskToken, getKioskToken, scannerApi, setKioskToken } from '@/lib/api/endpoints/scanner'
import type { ScanResult } from '@/types/scanner'
import { ScannerPage, type ScannerPageProps } from './ScannerPage'

let latestCameraOnScan: ((token: string) => void) | null = null

vi.mock('./components/QrCameraScanner', () => ({
  QrCameraScanner: ({ onScan }: { onScan: (token: string) => void }) => {
    latestCameraOnScan = onScan
    return <div data-testid="mock-qr-camera" />
  },
}))

function renderScanner(props: ScannerPageProps = {}, initialEntry = '/scanner') {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/scanner/:kioskKey" element={<ScannerPage {...props} />} />
          <Route path="/scanner" element={<ScannerPage {...props} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

async function waitForCameraReady() {
  await screen.findByTestId('mock-qr-camera')
}

async function emitCameraScan(token: string) {
  await act(async () => {
    latestCameraOnScan?.(token)
  })
}

describe('ScannerPage', () => {
  let mockedBootstrap: MockInstance<typeof scannerApi.bootstrap>
  let mockedScan: MockInstance<typeof scannerApi.scan>

  beforeEach(() => {
    latestCameraOnScan = null
    mockedBootstrap = vi.spyOn(scannerApi, 'bootstrap').mockResolvedValue({
      active_schedule: null,
      recent_scans: [],
    })
    mockedScan = vi.spyOn(scannerApi, 'scan')
  })

  afterEach(() => {
    clearKioskToken()
    window.history.replaceState(null, '', '/')
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('shows idle Ready to Scan card and updates Intern Greeting panel after a scan without exposing attendance logs', async () => {
    mockedBootstrap.mockResolvedValueOnce({
      active_schedule: null,
      recent_scans: [
        {
          state: 'success',
          message: 'Attendance Successfully Recorded',
          intern_name: 'Ana Reyes',
          intern_code: 'OJT-2026-0005',
          session: 'morning_in',
          session_label: 'Morning Time In',
          action: 'Time In',
          is_late: false,
          recorded_at: '2026-12-14T07:55:00+08:00',
          recorded_time: '7:55:00 AM',
          work_date: '2026-12-14',
          scan_id: 42,
        },
      ],
    })

    renderScanner({ autoResetMs: 4000 })
    await waitForCameraReady()

    // Kiosk side panel does not expose other interns' attendance logs
    expect(screen.getByText('Attendance Status')).toBeInTheDocument()
    expect(screen.getByText('Ready to Scan')).toBeInTheDocument()
    expect(screen.queryByText('Attendance Logs')).not.toBeInTheDocument()
    expect(screen.queryByText('Ana Reyes')).not.toBeInTheDocument()
  })

  it('renders Ready state without manual USB input and shows Success details after a valid camera scan', async () => {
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

    renderScanner({ autoResetMs: 4000 })
    await waitForCameraReady()

    expect(screen.queryByRole('link', { name: /Back/i })).not.toBeInTheDocument()
    expect(screen.queryByPlaceholderText(/USB scanner/i)).not.toBeInTheDocument()
    expect(screen.getByText('DSWD OJT Scanner')).toBeInTheDocument()
    expect(screen.getByText('Waiting for Scan')).toBeInTheDocument()
    expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute('data-state', 'ready')

    await emitCameraScan('valid-token-64')

    await waitFor(() => {
      expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute('data-state', 'success')
    })

    expect(screen.getByText('Attendance Successfully Recorded')).toBeInTheDocument()
    expect(screen.queryByTestId('late-out-modal')).not.toBeInTheDocument()
    expect(screen.queryByTestId('scanner-modal-backdrop')).not.toBeInTheDocument()
    expect(screen.getAllByText('Maria Santos').length).toBeGreaterThan(0)
    expect(screen.getByLabelText('Maria Santos avatar')).toHaveTextContent('MS')
    expect(screen.getByText('Time In')).toBeInTheDocument()
    expect(screen.getAllByText('Morning Time In').length).toBeGreaterThan(0)
    expect(screen.getAllByText('8:20:00 AM').length).toBeGreaterThan(0)
    expect(screen.getByText('Marked Late')).toBeInTheDocument()

    // Resetting returns the side greeting panel back to Ready to Scan
    fireEvent.click(screen.getByRole('button', { name: /Scan Next Now/i }))
    expect(screen.getByText('Ready to Scan')).toBeInTheDocument()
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

    renderScanner({ autoResetMs: 5000 })
    await waitForCameraReady()

    const submitToken = async (token: string, expectedState: string) => {
      await emitCameraScan(token)
      await waitFor(() => {
        expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute(
          'data-state',
          expectedState,
        )
      })
    }

    await submitToken('dup-token', 'duplicate')
    expect(screen.getAllByText('Attendance Already Recorded').length).toBeGreaterThan(0)
    expect(screen.getByLabelText('Juan Dela Cruz avatar')).toHaveTextContent('JC')
    fireEvent.click(screen.getByRole('button', { name: /Scan Next Now/i }))

    await submitToken('bad-token', 'invalid_qr')
    expect(screen.getAllByText('QR Code Not Recognized').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: /Scan Next Now/i }))

    await submitToken('pending-token', 'not_approved')
    expect(screen.getAllByText('Account Not Approved').length).toBeGreaterThan(0)
  })

  it('shows cooldown wait guidance when duplicate scan includes retry_after_seconds', async () => {
    mockedScan.mockResolvedValueOnce({
      state: 'duplicate',
      message: 'Attendance Already Recorded',
      intern_name: 'Juan Dela Cruz',
      intern_code: 'OJT-2026-0001',
      session: 'morning_in',
      session_label: 'Morning Time In',
      action: 'Time In',
      is_late: null,
      recorded_at: '2026-12-14T11:55:12+08:00',
      recorded_time: '11:55:12 AM',
      work_date: '2026-12-14',
      scan_id: null,
      retry_after_seconds: 480,
    })

    renderScanner({ autoResetMs: 4000 })
    await waitForCameraReady()

    await emitCameraScan('cooldown-token')

    await waitFor(() => {
      expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute(
        'data-state',
        'duplicate',
      )
    })

    expect(
      screen.getByText(
        'Morning Time In already recorded. Please wait 8 min before scanning again.',
      ),
    ).toBeInTheDocument()
  })

  it('displays Server Unreachable state when backend request fails due to network error', async () => {
    mockedScan.mockRejectedValueOnce(new TypeError('Failed to fetch'))

    renderScanner({ autoResetMs: 4000 })
    await waitForCameraReady()

    await emitCameraScan('any-token')

    await waitFor(() => {
      expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute(
        'data-state',
        'network_error',
      )
    })

    expect(screen.getByText('Server Unreachable')).toBeInTheDocument()
  })

  it('auto-returns to Ready state after the configured timeout', async () => {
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

    renderScanner({ autoResetMs: 3000 })
    await waitForCameraReady()

    vi.useFakeTimers()

    await emitCameraScan('completed-token')

    expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute('data-state', 'completed')

    await act(async () => {
      vi.advanceTimersByTime(3000)
    })

    expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute('data-state', 'ready')
    expect(screen.getByText('Waiting for Scan')).toBeInTheDocument()
  })

  it('dismisses immediately on Escape without pausing auto-reset on hover', async () => {
    const successResult: ScanResult = {
      state: 'success',
      message: 'Attendance Successfully Recorded',
      intern_name: 'Maria Santos',
      intern_code: 'OJT-2026-0002',
      session: 'morning_in',
      session_label: 'Morning Time In',
      action: 'Time In',
      is_late: false,
      recorded_at: '2026-12-14T07:55:00+08:00',
      recorded_time: '7:55:00 AM',
      work_date: '2026-12-14',
      scan_id: 99,
    }
    mockedScan.mockResolvedValueOnce(successResult).mockResolvedValueOnce(successResult)

    renderScanner({ autoResetMs: 3000 })
    await waitForCameraReady()

    vi.useFakeTimers()

    // 1. Hovering does not pause the auto-reset countdown.
    await emitCameraScan('tok-1')

    const panel = screen.getByTestId('scanner-status-panel')
    const bar = screen.getByTestId('scanner-countdown-bar')
    expect(panel).toHaveAttribute('data-state', 'success')
    expect(bar.style.animationDuration).toBe('3000ms')

    fireEvent.mouseEnter(panel)
    expect(screen.queryByText('Auto-reset paused')).not.toBeInTheDocument()

    await act(async () => {
      vi.advanceTimersByTime(3000)
    })
    expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute('data-state', 'ready')

    // 2. Escape key dismisses immediately.
    await emitCameraScan('tok-2')
    expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute('data-state', 'success')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute('data-state', 'ready')
  })

  it('shows the 5s Late Morning Time-Out modal and auto-closes when cooldown completes', async () => {
    mockedScan.mockResolvedValueOnce({
      state: 'success',
      message: 'Attendance Successfully Recorded',
      intern_name: 'Maria Santos',
      intern_code: 'OJT-2026-0002',
      session: 'morning_out',
      session_label: 'Morning Time Out',
      action: 'Time Out',
      is_late: false,
      is_late_out_scan: true,
      recorded_at: '2026-12-14T13:02:00+08:00',
      recorded_time: '1:02:00 PM',
      credited_at: '2026-12-14T12:00:00+08:00',
      credited_time: '12:00 PM',
      work_date: '2026-12-14',
      scan_id: 101,
    })

    renderScanner({ autoResetMs: 3000, lateOutCooldownMs: 5000 })
    await waitForCameraReady()

    vi.useFakeTimers()

    await emitCameraScan('late-out-token')

    expect(screen.getByTestId('late-out-modal')).toBeInTheDocument()
    expect(screen.getByText('Morning Time-Out Recorded (12:00 PM)')).toBeInTheDocument()
    expect(
      screen.getByText('Hold on — scan again in 5s for Afternoon Time-In.'),
    ).toBeInTheDocument()

    // Escape does not dismiss early while backend 5s cooldown is active
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getByTestId('late-out-modal')).toBeInTheDocument()

    await act(async () => {
      vi.advanceTimersByTime(2000)
    })
    expect(
      screen.getByText('Hold on — scan again in 3s for Afternoon Time-In.'),
    ).toBeInTheDocument()

    await act(async () => {
      vi.advanceTimersByTime(3000)
    })
    expect(screen.queryByTestId('late-out-modal')).not.toBeInTheDocument()
    expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute('data-state', 'ready')
  })

  it('claims a one-time #k= activation URL, stores isolated kiosk token, and strips URL hash', async () => {
    const claimSpy = vi.spyOn(scannerApi, 'claim').mockResolvedValueOnce({
      token: 'kiosk-device-token-99',
      expires_at: '2026-12-18T23:59:59+08:00',
    })
    window.history.replaceState(null, '', '/scanner#k=claim-once-secret')

    renderScanner({ disableCamera: true }, '/scanner#k=claim-once-secret')

    expect(screen.getByText('Activate Attendance Scanner')).toBeInTheDocument()
    expect(mockedBootstrap).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Activate on This Device' }))

    await waitFor(() => {
      expect(screen.getByText('Waiting for Scan')).toBeInTheDocument()
    })

    expect(claimSpy).toHaveBeenCalledWith('claim-once-secret')
    expect(getKioskToken()).toBe('kiosk-device-token-99')
    expect(window.location.hash).toBe('')
    expect(mockedBootstrap).toHaveBeenCalledTimes(1)
  })

  it('locks the scanner screen and clears kiosk token when session is revoked or unauthorized', async () => {
    setKioskToken('revoked-kiosk-token')
    const statusSpy = vi
      .spyOn(scannerApi, 'status')
      .mockRejectedValueOnce(new ApiError(401, 'Unauthenticated.'))

    renderScanner({ disableCamera: true, heartbeatIntervalMs: 50 })

    await waitFor(() => {
      expect(screen.getByTestId('scanner-locked-screen')).toBeInTheDocument()
    })

    expect(statusSpy).toHaveBeenCalled()
    expect(getKioskToken()).toBeNull()
    expect(screen.getByText('Scanner Session Inactive')).toBeInTheDocument()
  })

  it('locks instantly across tabs when dswd_ojt_kiosk_token is cleared via End Scanning', async () => {
    setKioskToken('same-browser-kiosk-token')
    renderScanner({ disableCamera: true })

    expect(screen.getByText('Waiting for Scan')).toBeInTheDocument()

    act(() => {
      clearKioskToken()
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'dswd_ojt_kiosk_token',
          oldValue: 'same-browser-kiosk-token',
          newValue: null,
        }),
      )
    })

    await waitFor(() => {
      expect(screen.getByTestId('scanner-locked-screen')).toBeInTheDocument()
    })
  })

  it('displays intern profile for 15s by default and replaces it immediately when another QR is scanned', async () => {
    let resolveSecondScan: ((value: ScanResult) => void) | null = null
    const secondScanPromise = new Promise<ScanResult>((resolve) => {
      resolveSecondScan = resolve
    })

    mockedScan
      .mockResolvedValueOnce({
        state: 'success',
        message: 'Attendance Successfully Recorded',
        intern_name: 'Maria Santos',
        intern_code: 'OJT-2026-0002',
        session: 'morning_in',
        session_label: 'Morning Time In',
        action: 'Time In',
        is_late: false,
        recorded_at: '2026-12-14T07:55:00+08:00',
        recorded_time: '7:55:00 AM',
        work_date: '2026-12-14',
        scan_id: 201,
      })
      .mockReturnValueOnce(secondScanPromise)

    renderScanner()
    await waitForCameraReady()

    vi.useFakeTimers()

    // First intern scans: profile stays visible with 15s countdown bar
    await emitCameraScan('intern-a-token')
    expect(screen.getByText('Maria Santos')).toBeInTheDocument()
    expect(screen.getByTestId('scanner-countdown-bar').style.animationDuration).toBe('15000ms')
    expect(screen.getByText('Ready for Next Scan')).toBeInTheDocument()

    // Still visible after 10s
    await act(async () => {
      vi.advanceTimersByTime(10_000)
    })
    expect(screen.getByText('Maria Santos')).toBeInTheDocument()

    // Second intern scans while first is still displayed: shows animated verifying state, then replaces profile
    await emitCameraScan('intern-b-token')
    expect(screen.getByTestId('scanner-verifying-state')).toBeInTheDocument()
    expect(screen.getByText('Verifying QR Code...')).toBeInTheDocument()

    await act(async () => {
      resolveSecondScan?.({
        state: 'success',
        message: 'Attendance Successfully Recorded',
        intern_name: 'Carlos Mendoza',
        intern_code: 'OJT-2026-0009',
        session: 'morning_in',
        session_label: 'Morning Time In',
        action: 'Time In',
        is_late: false,
        recorded_at: '2026-12-14T07:56:00+08:00',
        recorded_time: '7:56:00 AM',
        work_date: '2026-12-14',
        scan_id: 202,
      })
      await Promise.resolve()
    })

    expect(screen.queryByText('Maria Santos')).not.toBeInTheDocument()
    expect(screen.getByText('Carlos Mendoza')).toBeInTheDocument()
    expect(screen.getByLabelText('Carlos Mendoza avatar')).toHaveTextContent('CM')

    // Auto-resets to Ready after full 15s for the new intern
    await act(async () => {
      vi.advanceTimersByTime(15_000)
    })
    expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute('data-state', 'ready')
  })

  it('does not hijack Space or Enter when focus is on a header button while still allowing Escape', async () => {
    mockedScan.mockResolvedValueOnce({
      state: 'success',
      message: 'Attendance Successfully Recorded',
      intern_name: 'Maria Santos',
      intern_code: 'OJT-2026-0002',
      session: 'morning_in',
      session_label: 'Morning Time In',
      action: 'Time In',
      is_late: false,
      recorded_at: '2026-12-14T07:55:00+08:00',
      recorded_time: '7:55:00 AM',
      work_date: '2026-12-14',
      scan_id: 301,
    })

    renderScanner({ autoResetMs: 5000 })
    await waitForCameraReady()

    expect(screen.getByRole('heading', { level: 1, name: 'DSWD OJT Scanner' })).toBeInTheDocument()

    await emitCameraScan('focus-token')
    await waitFor(() => {
      expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute('data-state', 'success')
    })

    const fullscreenButton = screen.getByRole('button', { name: 'Enter fullscreen' })
    fullscreenButton.focus()

    fireEvent.keyDown(fullscreenButton, { key: 'Enter' })
    fireEvent.keyDown(fullscreenButton, { key: ' ' })
    expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute('data-state', 'success')

    fireEvent.keyDown(fullscreenButton, { key: 'Escape' })
    expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute('data-state', 'ready')
  })

  it('shows retryable connection error UI on non-401 bootstrap failure and recovers on Retry Connection', async () => {
    mockedBootstrap
      .mockRejectedValueOnce(new ApiError(500, 'Server error'))
      .mockResolvedValueOnce({
        active_schedule: null,
        recent_scans: [],
      })

    renderScanner()

    await waitFor(() => {
      expect(screen.getByTestId('scanner-bootstrap-error')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /Retry Connection/i }))

    await waitForCameraReady()
    expect(screen.queryByTestId('scanner-bootstrap-error')).not.toBeInTheDocument()
  })

  it('announces offline status accessibly and pauses scanning while offline', async () => {
    renderScanner()
    await waitForCameraReady()

    act(() => {
      window.dispatchEvent(new Event('offline'))
    })

    expect(screen.getByRole('status', { name: /Offline/i })).toBeInTheDocument()
    expect(screen.getByText('Offline — Scanning Paused')).toBeInTheDocument()

    act(() => {
      window.dispatchEvent(new Event('online'))
    })

    expect(screen.queryByText('Offline — Scanning Paused')).not.toBeInTheDocument()
    expect(screen.getByText('Waiting for Scan')).toBeInTheDocument()
  })
})
