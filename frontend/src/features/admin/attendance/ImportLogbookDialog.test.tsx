import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { QueryProvider } from '@/app/providers/QueryProvider'
import { ImportLogbookDialog } from '@/features/admin/attendance/ImportLogbookDialog'
import { attendanceApi } from '@/lib/api/endpoints/attendance'
import * as reportsModule from '@/lib/api/endpoints/reports'

describe('ImportLogbookDialog', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('downloads the Excel (.xlsx) template via backend endpoint', async () => {
    const user = userEvent.setup()
    const blob = new Blob(['xlsx-bytes'], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    const downloadSpy = vi
      .spyOn(attendanceApi, 'downloadLogbookTemplate')
      .mockResolvedValue({
        blob,
        filename: 'dswd-logbook-import-template.xlsx',
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
    const triggerSpy = vi
      .spyOn(reportsModule, 'triggerBlobDownload')
      .mockImplementation(() => undefined)

    render(
      <QueryProvider>
        <ImportLogbookDialog open onClose={() => undefined} onImported={() => undefined} />
      </QueryProvider>,
    )

    await user.click(screen.getByRole('button', { name: /Download Excel template/i }))

    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledTimes(1)
    })
    expect(triggerSpy).toHaveBeenCalledWith(blob, 'dswd-logbook-import-template.xlsx')
  })

  it('auto-previews on file upload, filters errors, and imports scans', async () => {
    const user = userEvent.setup()
    const onImported = vi.fn()
    const onClose = vi.fn()

    const importSpy = vi
      .spyOn(attendanceApi, 'importLogbook')
      .mockImplementation(async ({ dry_run }) => ({
        dry_run: Boolean(dry_run),
        total_rows: 2,
        valid_rows: 1,
        imported_scans: 4,
        skipped_slots: 0,
        error_rows: 1,
        rows: [
          {
            row_number: 2,
            intern_code: 'OJT-2026-0001',
            intern_name: 'Juan Dela Cruz',
            work_date: '2026-12-07',
            status: 'valid',
            slots_to_import: ['morning_in', 'morning_out', 'afternoon_in', 'afternoon_out'],
            skipped_slots: [],
            errors: [],
          },
          {
            row_number: 3,
            intern_code: 'OJT-9999-9999',
            intern_name: null,
            work_date: '2026-12-07',
            status: 'error',
            slots_to_import: [],
            skipped_slots: [],
            errors: ['Intern code "OJT-9999-9999" was not found.'],
          },
        ],
      }))

    render(
      <QueryProvider>
        <ImportLogbookDialog open onClose={onClose} onImported={onImported} />
      </QueryProvider>,
    )

    const fileInput = screen.getByLabelText(/Logbook File/i) as HTMLInputElement
    const xlsxFile = new File(['mock-xlsx'], 'dec7-18.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    await user.upload(fileInput, xlsxFile)

    // Auto-validates immediately without requiring a separate Preview click
    expect(await screen.findByText('OJT-2026-0001')).toBeInTheDocument()
    expect(screen.getByText('AM In, AM Out, PM In, PM Out')).toBeInTheDocument()
    expect(importSpy).toHaveBeenCalledWith(
      expect.objectContaining({ file: xlsxFile, dry_run: true }),
    )

    // Filter down to error rows
    await user.click(screen.getByRole('button', { name: /Errors \(1\)/i }))
    expect(screen.queryByText('OJT-2026-0001')).not.toBeInTheDocument()
    expect(screen.getByText('OJT-9999-9999')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Import 4 Scans/i }))

    await waitFor(() => {
      expect(onImported).toHaveBeenCalledTimes(1)
    })
    expect(importSpy).toHaveBeenCalledWith(
      expect.objectContaining({ file: xlsxFile, dry_run: false }),
    )
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('supports editing audit note, removing file, and closing on Escape', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()

    vi.spyOn(attendanceApi, 'importLogbook').mockResolvedValue({
      dry_run: true,
      total_rows: 1,
      valid_rows: 1,
      imported_scans: 2,
      skipped_slots: 0,
      error_rows: 0,
      rows: [
        {
          row_number: 2,
          intern_code: 'OJT-2026-0001',
          intern_name: 'Juan Dela Cruz',
          work_date: '2026-12-07',
          status: 'valid',
          slots_to_import: ['morning_in', 'morning_out'],
          skipped_slots: [],
          errors: [],
        },
      ],
    })

    render(
      <QueryProvider>
        <ImportLogbookDialog open onClose={onClose} onImported={() => undefined} />
      </QueryProvider>,
    )

    const fileInput = screen.getByLabelText(/Logbook File/i) as HTMLInputElement
    const xlsxFile = new File(['mock-xlsx'], 'dec7-18.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    await user.upload(fileInput, xlsxFile)
    expect(await screen.findByText('dec7-18.xlsx')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Edit$/i }))
    const noteInput = screen.getByLabelText(/Audit note/i)
    await user.clear(noteInput)
    await user.type(noteInput, 'Dec 7-18 logbook')
    await user.click(screen.getByRole('button', { name: /^Done$/i }))
    expect(screen.getByText('Dec 7-18 logbook')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Remove selected file/i }))
    expect(screen.queryByText('dec7-18.xlsx')).not.toBeInTheDocument()
    expect(fileInput.value).toBe('')

    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
