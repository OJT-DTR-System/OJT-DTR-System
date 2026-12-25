import { apiClient, apiRequestBlob, type BlobDownloadResult } from '@/lib/api/client'
import type { BackupItem, BackupsListResponse } from '@/types/backup'

export const backupsApi = {
  list: () => apiClient.get<BackupsListResponse>('/admin/backups'),

  create: () => apiClient.post<{ data: BackupItem }>('/admin/backups'),

  download: (filename: string): Promise<BlobDownloadResult> =>
    apiRequestBlob(`/admin/backups/${encodeURIComponent(filename)}/download`, {
      method: 'GET',
      headers: { Accept: 'application/zip, application/json' },
    }),
}
