import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ScanPhotoModal } from '@/features/admin/attendance/ScanPhotoModal'
import { scanPhotosApi } from '@/lib/api/endpoints/scanPhotos'
import type { AdminScanPhotoItem } from '@/types/attendance'

vi.mock('@/lib/api/endpoints/scanPhotos', () => ({
  scanPhotosApi: {
    fetchImageBlob: vi.fn(),
    flag: vi.fn(),
    list: vi.fn(),
  },
}))

const mockCapturedItem: AdminScanPhotoItem = {
  scan_id: 42,
  work_date: '2026-12-20',
  scan_type: 'morning_in',
  scan_type_label: 'Morning Time-In',
  recorded_at: '2026-12-20T08:00:00+08:00',
  recorded_time: '8:00 AM',
  attendance_status: 'present',
  intern: {
    id: 7,
    intern_code: 'OJT-2026-0007',
    full_name: 'Maria Santos',
    school: 'DSWD State University',
    course: 'BSIT',
  },
  photo_status: 'captured',
  has_photo: true,
  captured_at: '2026-12-20T08:00:03+08:00',
  captured_time: '8:00 AM',
  flagged_for_review: false,
  review_note: null,
}

describe('ScanPhotoModal', () => {
  const createObjectURL = vi.fn(() => 'blob:mock-scan-photo')
  const revokeObjectURL = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL,
      revokeObjectURL,
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('loads private photo blob and allows flagging for identity review without verify clutter', async () => {
    const user = userEvent.setup()
    vi.mocked(scanPhotosApi.fetchImageBlob).mockResolvedValue(
      new Blob(['fake-jpeg'], { type: 'image/jpeg' }),
    )
    const flaggedItem: AdminScanPhotoItem = {
      ...mockCapturedItem,
      flagged_for_review: true,
      review_note: 'Possible mismatch',
    }
    vi.mocked(scanPhotosApi.flag).mockResolvedValue(flaggedItem)
    const onUpdated = vi.fn()

    const { unmount } = render(
      <ScanPhotoModal
        open
        item={mockCapturedItem}
        onClose={vi.fn()}
        onUpdated={onUpdated}
      />,
    )

    expect(await screen.findByAltText(/Captured scan photo for Maria Santos/i)).toHaveAttribute(
      'src',
      'blob:mock-scan-photo',
    )
    expect(screen.queryByRole('button', { name: /Mark as Visually Verified/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Flag for Identity Review/i }))
    await user.type(screen.getByLabelText(/Identity Review Note/i), 'Possible mismatch')
    await user.click(screen.getByRole('button', { name: /Confirm Flag for Review/i }))

    await waitFor(() => {
      expect(scanPhotosApi.flag).toHaveBeenCalledWith(42, {
        flagged: true,
        review_note: 'Possible mismatch',
      })
      expect(onUpdated).toHaveBeenCalledWith(flaggedItem)
    })

    expect(screen.getByText(/Flagged for Identity Review/i)).toBeInTheDocument()

    unmount()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-scan-photo')
  })

  it('shows Photo Missing state and skips fetching blob when no photo exists', () => {
    const missingItem: AdminScanPhotoItem = {
      ...mockCapturedItem,
      photo_status: 'missing',
      has_photo: false,
    }

    render(<ScanPhotoModal open item={missingItem} onClose={vi.fn()} />)

    expect(screen.getAllByText(/Photo Missing/i).length).toBeGreaterThan(0)
    expect(scanPhotosApi.fetchImageBlob).not.toHaveBeenCalled()
  })
})
