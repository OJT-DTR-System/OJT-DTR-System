import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BackupsPage } from '@/features/admin/backups/BackupsPage'
import { backupsApi } from '@/lib/api/endpoints/backups'
import * as reportsModule from '@/lib/api/endpoints/reports'
import type { BackupsListResponse } from '@/types/backup'

const MOCK_LIST_RESPONSE: BackupsListResponse = {
  data: [
    {
      filename: 'ojt-dtr-db-20261225-171500-scheduled.zip',
      trigger: 'scheduled',
      trigger_label: 'Daily Scheduled',
      size_bytes: 51200,
      created_at: '2026-12-25T09:15:00+00:00',
      created_at_manila: '2026-12-25T17:15:00+08:00',
    },
    {
      filename: 'ojt-dtr-db-20261224-171500-manual.zip',
      trigger: 'manual',
      trigger_label: 'Manual',
      size_bytes: 49152,
      created_at: '2026-12-24T09:15:00+00:00',
      created_at_manila: '2026-12-24T17:15:00+08:00',
    },
  ],
  meta: {
    total_count: 2,
    max_backups: 5,
    total_size_bytes: 100352,
    schedule_time: '17:15',
    schedule_timezone: 'Asia/Manila',
    last_backup_at: '2026-12-25T17:15:00+08:00',
  },
}

function renderBackupsPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <BackupsPage />
    </QueryClientProvider>,
  )
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('BackupsPage', () => {
  it('renders stored backups list, retention counter, and daily 5:15 PM schedule', async () => {
    vi.spyOn(backupsApi, 'list').mockResolvedValue(MOCK_LIST_RESPONSE)

    renderBackupsPage()

    expect(
      await screen.findByText('ojt-dtr-db-20261225-171500-scheduled.zip'),
    ).toBeInTheDocument()
    expect(screen.getByText('2 / 5')).toBeInTheDocument()
    expect(screen.getByText('5:15 PM (Mon–Fri)')).toBeInTheDocument()
    expect(screen.getByText('Daily Scheduled')).toBeInTheDocument()
    expect(screen.getByText('Manual')).toBeInTheDocument()
    expect(screen.getByText('50.0 KB')).toBeInTheDocument()
  })

  it('renders empty state when no backups exist', async () => {
    vi.spyOn(backupsApi, 'list').mockResolvedValue({
      data: [],
      meta: {
        total_count: 0,
        max_backups: 5,
        total_size_bytes: 0,
        schedule_time: '17:15',
        schedule_timezone: 'Asia/Manila',
        last_backup_at: null,
      },
    })

    renderBackupsPage()

    expect(await screen.findByText('No database backups yet')).toBeInTheDocument()
    expect(screen.getByText('0 / 5')).toBeInTheDocument()
  })

  it('triggers a manual backup when Backup Now is clicked', async () => {
    vi.spyOn(backupsApi, 'list').mockResolvedValue(MOCK_LIST_RESPONSE)
    const createSpy = vi.spyOn(backupsApi, 'create').mockResolvedValue({
      data: {
        filename: 'ojt-dtr-db-20261225-180000-manual.zip',
        trigger: 'manual',
        trigger_label: 'Manual',
        size_bytes: 52000,
        created_at: '2026-12-25T10:00:00+00:00',
        created_at_manila: '2026-12-25T18:00:00+08:00',
      },
    })

    renderBackupsPage()

    await screen.findByText('ojt-dtr-db-20261225-171500-scheduled.zip')
    fireEvent.click(screen.getByRole('button', { name: /backup now/i }))

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(1)
    })
  })

  it('downloads the selected backup ZIP file when Download ZIP is clicked', async () => {
    vi.spyOn(backupsApi, 'list').mockResolvedValue(MOCK_LIST_RESPONSE)
    const zipBlob = new Blob(['PK\x03\x04'], { type: 'application/zip' })
    const downloadApiSpy = vi.spyOn(backupsApi, 'download').mockResolvedValue({
      blob: zipBlob,
      filename: 'ojt-dtr-db-20261225-171500-scheduled.zip',
      contentType: 'application/zip',
    })
    const triggerSpy = vi
      .spyOn(reportsModule, 'triggerBlobDownload')
      .mockImplementation(() => {})

    renderBackupsPage()

    await screen.findByText('ojt-dtr-db-20261225-171500-scheduled.zip')
    const downloadButtons = screen.getAllByRole('button', { name: /download zip/i })
    fireEvent.click(downloadButtons[0])

    await waitFor(() => {
      expect(downloadApiSpy).toHaveBeenCalledWith(
        'ojt-dtr-db-20261225-171500-scheduled.zip',
      )
      expect(triggerSpy).toHaveBeenCalledWith(
        zipBlob,
        'ojt-dtr-db-20261225-171500-scheduled.zip',
      )
    })
  })
})
