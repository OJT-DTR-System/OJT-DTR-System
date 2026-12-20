import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ScanPhotoModal } from '@/features/admin/attendance/ScanPhotoModal'
import { scanPhotosApi } from '@/lib/api/endpoints/scanPhotos'
import type { AdminScanPhotoItem } from '@/types/attendance'

vi.mock('@/lib/api/endpoints/scanPhotos', () => ({
  scanPhotosApi: {
    fetchImageBlob: vi.fn(),
    verify: vi.fn(),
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
  verified_at: null,
  verified_by_name: null,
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

  it('loads private photo blob and allows marking as visually verified without changing attendance', async () => {
    const user = userEvent.setup()
    vi.mocked(scanPhotosApi.fetchImageBlob).mockResolvedValue(
      new Blob(['fake-jpeg'], { type: 'image/jpeg' }),
    )
    const verifiedItem: AdminScanPhotoItem = {
      ...mockCapturedItem,
      verified_at: '2026-12-20T08:05:00+08:00',
      verified_by_name: 'Admin Reviewer',
    }
    vi.mocked(scanPhotosApi.verify).mockResolvedValue(verifiedItem)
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

    await user.click(screen.getByRole('button', { name: /Mark as Visually Verified/i }))

    await waitFor(() => {
      expect(scanPhotosApi.verify).toHaveBeenCalledWith(42)
      expect(onUpdated).toHaveBeenCalledWith(verifiedItem)
    })

    expect(screen.getByText(/Verified Visually by Admin Reviewer/i)).toBeInTheDocument()

    unmount()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-scan-photo')
  })

  it('shows Photo Missing state and disables visual verification when no photo exists', () => {
    const missingItem: AdminScanPhotoItem = {
      ...mockCapturedItem,
      photo_status: 'missing',
      has_photo: false,
    }

    render(<ScanPhotoModal open item={missingItem} onClose={vi.fn()} />)

    expect(screen.getAllByText(/Photo Missing/i).length).toBeGreaterThan(0)
    expect(
      screen.getByRole('button', { name: /Mark as Visually Verified/i }),
    ).toBeDisabled()
    expect(scanPhotosApi.fetchImageBlob).not.toHaveBeenCalled()
  })
})
