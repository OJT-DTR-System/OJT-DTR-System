import { render, screen } from '@testing-library/react'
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
  attendance_status: 'late',
  is_late: true,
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

  it('loads private photo blob, displays Late stamp and timestamp, and revokes object URL on unmount', async () => {
    vi.mocked(scanPhotosApi.fetchImageBlob).mockResolvedValue(
      new Blob(['fake-jpeg'], { type: 'image/jpeg' }),
    )

    const { unmount } = render(
      <ScanPhotoModal open item={mockCapturedItem} onClose={vi.fn()} />,
    )

    expect(
      await screen.findByAltText(/Captured scan photo for Maria Santos/i),
    ).toHaveAttribute('src', 'blob:mock-scan-photo')
    expect(screen.getByText(/^Late$/i)).toBeInTheDocument()
    expect(screen.getByText(/Maria Santos/i)).toBeInTheDocument()

    unmount()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-scan-photo')
  })

  it('shows No photo captured state and skips fetching blob when no photo exists', () => {
    const missingItem: AdminScanPhotoItem = {
      ...mockCapturedItem,
      photo_status: 'missing',
      has_photo: false,
    }

    render(<ScanPhotoModal open item={missingItem} onClose={vi.fn()} />)

    expect(screen.getByText(/No photo captured/i)).toBeInTheDocument()
    expect(scanPhotosApi.fetchImageBlob).not.toHaveBeenCalled()
  })
})
