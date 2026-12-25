export type BackupTrigger = 'scheduled' | 'manual'

export interface BackupItem {
  filename: string
  trigger: BackupTrigger
  trigger_label: string
  size_bytes: number
  created_at: string
  created_at_manila: string
}

export interface BackupsMeta {
  total_count: number
  max_backups: number
  total_size_bytes: number
  schedule_time: string
  schedule_timezone: string
  last_backup_at: string | null
}

export interface BackupsListResponse {
  data: BackupItem[]
  meta: BackupsMeta
}
