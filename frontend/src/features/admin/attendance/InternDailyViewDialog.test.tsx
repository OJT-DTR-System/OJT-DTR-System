import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InternDailyViewDialog } from '@/features/admin/attendance/InternDailyViewDialog'
import { scanPhotosApi } from '@/lib/api/endpoints/scanPhotos'
import type { AdminAttendanceDay } from '@/types/attendance'

const sampleDay: AdminAttendanceDay = {
  id: 501,
  work_date: '2026-12-28',
  intern: {
    id: 10,
    intern_code: 'OJT-2026-010',
    full_name: 'Maria Clara',
    school: 'University of Cebu',
    course: 'BS Information Technology',
  },
  arrangement: 'morning_only',
  status: 'present',
  rendered_minutes: 240,
  rendered_hours: 4,
  undertime_minutes: 0,
  morning_in: {
    id: 101,
    recorded_at: '2026-12-28T00:02:00Z',
    recorded_time: '8:02 AM',
    recorded_time_24: '08:02',
    credited_time: '8:00 AM',
    is_late: false,
    is_flagged_early_out: false,
    method: 'qr',
    reason: null,
    photo: {
      status: 'captured',
      has_photo: true,
      flagged_for_review: false,
      review_note: null,
    },
  },
  morning_out: {
    id: 102,
    recorded_at: '2026-12-28T04:01:00Z',
    recorded_time: '12:01 PM',
    recorded_time_24: '12:01',
    credited_time: '12:00 PM',
    is_late: false,
    is_flagged_early_out: false,
    method: 'qr',
    reason: null,
    photo: {
      status: 'missing',
      has_photo: false,
      flagged_for_review: true,
      review_note: 'Camera disconnected',
    },
  },
  afternoon_in: null,
  afternoon_out: null,
  scans: [
    {
      id: 101,
      scan_type: 'morning_in',
      recorded_at: '2026-12-28T00:02:00Z',
      recorded_time: '8:02 AM',
      recorded_time_24: '08:02',
      method: 'qr',
      is_late: false,
      is_voided: false,
      corrects_scan_id: null,
      reason: null,
      recorded_by_name: 'System',
      created_at: '2026-12-28T00:02:00Z',
    },
  ],
}

describe('InternDailyViewDialog', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders merged Morning and Afternoon session cards, inline photos, slot actions, and collapsible audit history', async () => {
    const user = userEvent.setup()
    const fetchSpy = vi
      .spyOn(scanPhotosApi, 'fetchImageBlob')
      .mockResolvedValue(new Blob(['img'], { type: 'image/jpeg' }))
    const createUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:mock-scan-101')
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})

    const onViewPhoto = vi.fn()
    const onCorrectSlot = vi.fn()
    const onAddManualSlot = vi.fn()

    const { unmount } = render(
      <InternDailyViewDialog
        open
        day={sampleDay}
        onClose={vi.fn()}
        onCorrectSlot={onCorrectSlot}
        onAddManualSlot={onAddManualSlot}
        onViewPhoto={onViewPhoto}
      />,
    )

    expect(screen.getByText('Morning Session')).toBeInTheDocument()
    expect(screen.getByText('Afternoon Session')).toBeInTheDocument()
    expect(screen.getByText(/8:02 AM\s*–\s*12:01 PM/)).toBeInTheDocument()
    expect(screen.getByText('Not Scheduled')).toBeInTheDocument()
    expect(screen.getByText('No photo')).toBeInTheDocument()
    expect(screen.getByText('Flagged')).toBeInTheDocument()

    // Raw-only audit history starts collapsed and expands on toggle
    const auditToggle = screen.getByRole('button', { name: /Audit \/ Scan History \(1\)/i })
    expect(auditToggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('System')).not.toBeInTheDocument()
    await user.click(auditToggle)
    expect(auditToggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('System')).toBeInTheDocument()

    // Inline photo blob fetched only for slots with has_photo=true
    const capturedImg = await screen.findByAltText('Maria Clara — Morning Time-In capture')
    expect(capturedImg).toHaveAttribute('src', 'blob:mock-scan-101')
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(fetchSpy).toHaveBeenCalledWith(101)
    expect(createUrlSpy).toHaveBeenCalledTimes(1)

    // Clicking captured and missing photo thumbnails both open the photo review lightbox
    await user.click(screen.getByRole('button', { name: 'View photo for Morning Time-In' }))
    expect(onViewPhoto).toHaveBeenCalledWith(
      expect.objectContaining({
        scan_id: 101,
        scan_type: 'morning_in',
        has_photo: true,
      }),
    )

    await user.click(
      screen.getByRole('button', { name: 'Review missing photo for Morning Time-Out' }),
    )
    expect(onViewPhoto).toHaveBeenCalledWith(
      expect.objectContaining({
        scan_id: 102,
        scan_type: 'morning_out',
        has_photo: false,
      }),
    )

    // Slot actions invoke onCorrectSlot and onAddManualSlot
    const correctButtons = screen.getAllByRole('button', { name: /^Correct$/i })
    await user.click(correctButtons[0])
    expect(onCorrectSlot).toHaveBeenCalledWith(sampleDay, sampleDay.morning_in, 'morning_in')

    const manualButtons = screen.getAllByRole('button', { name: /^Add Manual$/i })
    await user.click(manualButtons[0])
    expect(onAddManualSlot).toHaveBeenCalledWith(10, '2026-12-28', 'afternoon_in')

    // Unmounting revokes created object URL cleanly
    unmount()
    await waitFor(() => {
      expect(revokeUrlSpy).toHaveBeenCalledWith('blob:mock-scan-101')
    })
  })

  it('shows clean partial shift header, unavailable fallback on blob failure, auto-expands corrections, and ignores Escape when stacked', async () => {
    const user = userEvent.setup()
    vi.spyOn(scanPhotosApi, 'fetchImageBlob').mockRejectedValue(new Error('Network error'))

    const onClose = vi.fn()
    const partialDay: AdminAttendanceDay = {
      ...sampleDay,
      arrangement: 'full_day',
      morning_out: null,
      scans: [
        {
          id: 101,
          scan_type: 'morning_in',
          recorded_at: '2026-12-28T00:02:00Z',
          recorded_time: '8:02 AM',
          recorded_time_24: '08:02',
          method: 'qr',
          is_late: false,
          is_voided: true,
          corrects_scan_id: null,
          reason: 'Adjusted via logbook',
          recorded_by_name: 'Admin User',
          created_at: '2026-12-28T00:10:00Z',
        },
      ],
    }

    render(
      <InternDailyViewDialog
        open
        day={partialDay}
        disableEscape
        onClose={onClose}
        onCorrectSlot={vi.fn()}
        onAddManualSlot={vi.fn()}
        onViewPhoto={vi.fn()}
      />,
    )

    // Partial session header reads cleanly without double-dash
    expect(screen.getByText('In 8:02 AM')).toBeInTheDocument()
    expect(await screen.findByText('Unavailable')).toBeInTheDocument()

    // Audit history auto-expands when voided/corrected entries exist
    expect(screen.getByRole('button', { name: /Audit \/ Scan History \(1\)/i })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    expect(screen.getByText('Reason: Adjusted via logbook')).toBeInTheDocument()

    // Escape does not close dialog while a stacked overlay is active
    await user.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
  })
})
