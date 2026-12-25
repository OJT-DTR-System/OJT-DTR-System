import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, MemoryRouter, Route, RouterProvider, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { appRoutes } from '@/app/router'
import { ApiError } from '@/lib/api/errors'
import { clearKioskLock, isKioskLocked, scannerApi } from '@/lib/api/endpoints/scanner'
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
    clearKioskLock()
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

  it('does not show Late Out modal (TC-60) and renders advisory warning banner for flagged scans (TC-62 / TC-64)', async () => {
    mockedScan.mockResolvedValueOnce({
      state: 'success',
      message: 'Attendance Successfully Recorded',
      intern_name: 'Maria Santos',
      intern_code: 'OJT-2026-0002',
      session: 'morning_out',
      session_label: 'Morning Time Out',
      action: 'Time Out',
      is_late: false,
      is_late_out_scan: false,
      recorded_at: '2026-12-14T09:00:00+08:00',
      recorded_time: '9:00 AM',
      credited_at: '2026-12-14T09:00:00+08:00',
      credited_time: '9:00 AM',
      work_date: '2026-12-14',
      scan_id: 101,
      warning: 'Early Morning Time-Out recorded and flagged for Admin review.',
      flagged_for_review: true,
    })

    renderScanner({ autoResetMs: 3000 })
    await waitForCameraReady()

    await emitCameraScan('early-out-token')

    expect(screen.queryByTestId('late-out-modal')).not.toBeInTheDocument()
    expect(screen.getByTestId('scanner-warning-banner')).toHaveTextContent(
      'Early Morning Time-Out recorded and flagged for Admin review.',
    )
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

  it('locks browser to kiosk mode and returns 403 Forbidden with Return to Scanner when navigating to /admin', async () => {
    renderScanner({ disableCamera: true })
    await waitFor(() => {
      expect(isKioskLocked()).toBe(true)
    })

    const router = createMemoryRouter(appRoutes, {
      initialEntries: ['/admin'],
    })
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )

    expect(screen.getByText('403')).toBeInTheDocument()
    expect(screen.getByText('Access Forbidden')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Return to Scanner/i }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/scanner')
    })
  })

  it('displays server time anchored to monotonic clock even when the device clock is skewed', async () => {
    const serverIso = '2026-12-18T17:12:00+08:00'
    const serverMs = Date.parse(serverIso)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    // Simulate a laptop whose local OS clock was manually changed to 12:30 PM.
    vi.setSystemTime(new Date('2026-12-18T12:30:00+08:00'))

    mockedBootstrap.mockResolvedValueOnce({
      active_schedule: null,
      recent_scans: [],
      server_time: serverIso,
      server_timestamp_ms: serverMs,
    })

    renderScanner({ disableCamera: true })

    await waitFor(() => {
      expect(screen.getByText('5:12')).toBeInTheDocument()
    })
    expect(screen.queryByText('12:30')).not.toBeInTheDocument()

    // Changing the local OS clock again while the scanner is open must not alter the displayed time.
    vi.setSystemTime(new Date('2026-12-18T09:00:00+08:00'))
    await act(async () => {
      vi.advanceTimersByTime(1000)
    })

    expect(screen.getByText('5:12')).toBeInTheDocument()
    expect(screen.getByText(':01')).toBeInTheDocument()
    expect(screen.queryByText('9:00')).not.toBeInTheDocument()
  })

  it('renders StatusErrorPage 403 when the scanner URL code is modified or invalid', async () => {
    vi.spyOn(scannerApi, 'bootstrap').mockRejectedValue(
      new ApiError(403, 'Invalid or modified scanner access code.'),
    )

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    const router = createMemoryRouter(
      [{ path: '/scanner/:code', element: <ScannerPage disableCamera /> }],
      { initialEntries: ['/scanner/1e68aef1e3883eb7aaf8b7d'] },
    )

    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )

    expect(await screen.findByText('403')).toBeInTheDocument()
    expect(screen.getByText('Invalid Scanner Link')).toBeInTheDocument()
    expect(
      screen.getByText('/scanner/1e68aef1e3883eb7aaf8b7d'),
    ).toBeInTheDocument()
  })

  it('shows compact lunch-gap wait guidance when rescanning after Morning Out', async () => {
    mockedScan.mockResolvedValueOnce({
      state: 'duplicate',
      message: 'Attendance Already Recorded',
      intern_name: 'Juan Dela Cruz',
      intern_code: 'OJT-2026-0001',
      session: 'morning_out',
      session_label: 'Morning Time-Out',
      action: 'Time Out',
      is_late: null,
      recorded_at: '2026-12-14T12:00:30+08:00',
      recorded_time: '12:00 PM',
      work_date: '2026-12-14',
      scan_id: null,
      retry_after_seconds: 90,
    })

    renderScanner({ autoResetMs: 4000 })
    await waitForCameraReady()
    await emitCameraScan('lunch-gap-token')

    await waitFor(() => {
      expect(screen.getByTestId('scanner-status-panel')).toHaveAttribute(
        'data-state',
        'duplicate',
      )
    })

    expect(
      screen.getByText('AM Out just recorded. Wait 1m 30s before PM Time In.'),
    ).toBeInTheDocument()
  })

  it('displays Lunch Break - AM Out / PM In Open from 12:00 to 12:45 and PM Time In - Early from 12:45 to 1:00', async () => {
    const baseSchedule = {
      id: 1,
      name: 'Compressed Mon-Thu',
      effective_from: '2026-01-01',
      working_days: [1, 2, 3, 4],
      morning_in_opens: '07:00:00',
      morning_in_late_after: '08:00:00',
      morning_out_opens: '12:00:00',
      morning_out_closes: '12:20:00',
      afternoon_in_opens: '12:45:00',
      afternoon_start: '13:00:00',
      afternoon_in_late_after: '13:15:00',
      afternoon_out_opens: '18:00:00',
      day_closes: '19:00:00',
      grace_minutes: 0,
      required_minutes_per_day: 600,
      max_minutes_per_day: 600,
      created_by: 1,
      created_at: null,
    }

    const lunchIso = '2026-12-14T12:15:00+08:00'
    mockedBootstrap.mockResolvedValueOnce({
      active_schedule: baseSchedule,
      recent_scans: [],
      server_time: lunchIso,
      server_timestamp_ms: Date.parse(lunchIso),
    })

    const { unmount } = renderScanner({ disableCamera: true })
    expect(await screen.findByText('Lunch Break')).toBeInTheDocument()
    expect(screen.getByText('AM Out / PM In Open')).toBeInTheDocument()
    unmount()

    const earlyPmIso = '2026-12-14T12:50:00+08:00'
    mockedBootstrap.mockResolvedValueOnce({
      active_schedule: baseSchedule,
      recent_scans: [],
      server_time: earlyPmIso,
      server_timestamp_ms: Date.parse(earlyPmIso),
    })

    renderScanner({ disableCamera: true })
    expect(await screen.findByText('PM Time In')).toBeInTheDocument()
    expect(screen.getByText('Early')).toBeInTheDocument()
  })
})
