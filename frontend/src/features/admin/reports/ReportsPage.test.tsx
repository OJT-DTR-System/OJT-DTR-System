import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReportsPage } from '@/features/admin/reports/ReportsPage'
import { parseFilenameFromContentDisposition } from '@/lib/api/client'
import { internsApi } from '@/lib/api/endpoints/interns'
import * as reportsModule from '@/lib/api/endpoints/reports'
import type { User } from '@/types/auth'

const mockInterns: User[] = [
  {
    id: 10,
    name: 'Juan Dela Cruz',
    email: 'juan@example.com',
    role: 'intern',
    account_status: 'active',
    intern_profile: {
      id: 101,
      intern_code: 'INT-2026-0001',
      first_name: 'Juan',
      last_name: 'Dela Cruz',
      middle_name: 'M',
      school: 'USTP',
      course: 'BSIT',
      required_minutes: 24000,
      ojt_status: 'ongoing',
    },
  } as User,
  {
    id: 11,
    name: 'Maria Clara',
    email: 'maria@example.com',
    role: 'intern',
    account_status: 'active',
    intern_profile: {
      id: 102,
      intern_code: 'INT-2026-0002',
      first_name: 'Maria',
      last_name: 'Clara',
      middle_name: null,
      school: 'Xavier University',
      course: 'BSCS',
      required_minutes: 24000,
      ojt_status: 'ongoing',
    },
  } as User,
]

function renderReportsPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <ReportsPage />
    </QueryClientProvider>,
  )
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('parseFilenameFromContentDisposition', () => {
  it('parses quoted, unquoted, and UTF-8 filenames', () => {
    expect(
      parseFilenameFromContentDisposition('attachment; filename="DTR-INT-0001.pdf"'),
    ).toBe('DTR-INT-0001.pdf')
    expect(
      parseFilenameFromContentDisposition('attachment; filename=DTR-Batch.xlsx'),
    ).toBe('DTR-Batch.xlsx')
    expect(
      parseFilenameFromContentDisposition("attachment; filename*=UTF-8''DTR%20Report.pdf"),
    ).toBe('DTR Report.pdf')
    expect(parseFilenameFromContentDisposition(null)).toBeNull()
  })
})

describe('ReportsPage', () => {
  it('selects multiple interns, switches format to Excel, and downloads blob with header filename', async () => {
    vi.spyOn(internsApi, 'list').mockResolvedValue({
      data: mockInterns,
      meta: { current_page: 1, last_page: 1, per_page: 100, total: 2 },
    } as never)

    const blob = new Blob(['xlsx-bytes'], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    const exportSpy = vi.spyOn(reportsModule.reportsApi, 'exportDtr').mockResolvedValue({
      blob,
      filename: 'DTR-Batch-2-Interns-2026-04-01_to_2026-04-15.xlsx',
      contentType: blob.type,
    })
    const downloadSpy = vi
      .spyOn(reportsModule, 'triggerBlobDownload')
      .mockImplementation(() => {})

    renderReportsPage()

    // Wait for interns to load
    await screen.findByText('Juan Dela Cruz')
    expect(screen.getByText('Maria Clara')).toBeInTheDocument()

    // Export button disabled until at least one intern is selected
    const downloadBtn = screen.getByRole('button', { name: /Download PDF Report/i })
    expect(downloadBtn).toBeDisabled()

    // Select both interns via Select All
    fireEvent.click(screen.getByRole('button', { name: 'Select All' }))
    expect(screen.getByText('2 selected')).toBeInTheDocument()

    // Set date range and switch to Excel
    fireEvent.change(screen.getByLabelText('From Date'), { target: { value: '2026-04-01' } })
    fireEvent.change(screen.getByLabelText('To Date'), { target: { value: '2026-04-15' } })
    fireEvent.click(screen.getByRole('button', { name: /Excel \(\.xlsx\)/i }))

    // Trigger export
    const excelBtn = screen.getByRole('button', { name: /Download XLSX Report/i })
    expect(excelBtn).not.toBeDisabled()
    fireEvent.click(excelBtn)

    await waitFor(() => {
      expect(exportSpy).toHaveBeenCalledWith({
        internIds: [101, 102],
        from: '2026-04-01',
        to: '2026-04-15',
        format: 'xlsx',
      })
    })

    expect(downloadSpy).toHaveBeenCalledWith(
      blob,
      'DTR-Batch-2-Interns-2026-04-01_to_2026-04-15.xlsx',
    )
    expect(
      await screen.findByText(/DTR-Batch-2-Interns-2026-04-01_to_2026-04-15\.xlsx/i),
    ).toBeInTheDocument()
  })

  it('disables export when end date is before start date', async () => {
    vi.spyOn(internsApi, 'list').mockResolvedValue({
      data: mockInterns,
      meta: { current_page: 1, last_page: 1, per_page: 100, total: 2 },
    } as never)

    renderReportsPage()
    await screen.findByText('Juan Dela Cruz')

    fireEvent.click(screen.getByLabelText(/Juan Dela Cruz/i))
    fireEvent.change(screen.getByLabelText('From Date'), { target: { value: '2026-04-15' } })
    fireEvent.change(screen.getByLabelText('To Date'), { target: { value: '2026-04-01' } })

    expect(screen.getByText(/End date must be on or after the start date/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Download PDF Report/i })).toBeDisabled()
  })

  it('previews PDF in modal and downloads directly from preview without re-fetching', async () => {
    vi.spyOn(internsApi, 'list').mockResolvedValue({
      data: mockInterns,
      meta: { current_page: 1, last_page: 1, per_page: 100, total: 2 },
    } as never)

    const blob = new Blob(['%PDF-1.4'], { type: 'application/pdf' })
    const exportSpy = vi.spyOn(reportsModule.reportsApi, 'exportDtr').mockResolvedValue({
      blob,
      filename: 'DTR-INT-2026-0001-2026-04-01_to_2026-04-15.pdf',
      contentType: 'application/pdf',
    })
    const downloadSpy = vi
      .spyOn(reportsModule, 'triggerBlobDownload')
      .mockImplementation(() => {})
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-pdf-url')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})

    renderReportsPage()
    await screen.findByText('Juan Dela Cruz')

    fireEvent.click(screen.getByLabelText(/Juan Dela Cruz/i))
    fireEvent.click(screen.getByRole('button', { name: /Preview PDF/i }))

    const dialog = await screen.findByRole('dialog', { name: /PDF Report Preview/i })
    expect(dialog).toBeInTheDocument()
    expect(screen.getByTitle('DTR PDF Preview')).toHaveAttribute('src', 'blob:mock-pdf-url')

    fireEvent.click(screen.getByRole('button', { name: /^Download PDF$/i }))
    expect(downloadSpy).toHaveBeenCalledWith(
      blob,
      'DTR-INT-2026-0001-2026-04-01_to_2026-04-15.pdf',
    )
    expect(exportSpy).toHaveBeenCalledTimes(1)
  })
})
