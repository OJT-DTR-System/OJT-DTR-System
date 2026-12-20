import type { WorkSchedule } from '@/types/schedule'

export type AttendanceSession =
  | 'morning_in'
  | 'morning_out'
  | 'afternoon_in'
  | 'afternoon_out'

export type ScanResultState =
  | 'success'
  | 'invalid_qr'
  | 'not_approved'
  | 'duplicate'
  | 'invalid_time'
  | 'completed'

export interface ScanResult {
  state: ScanResultState
  message: string
  intern_name: string | null
  intern_email?: string | null
  intern_code: string | null
  photo_url?: string | null
  session: AttendanceSession | null
  session_label: string | null
  action: 'Time In' | 'Time Out' | null
  is_late: boolean | null
  recorded_at: string | null
  recorded_time: string | null
  credited_at?: string | null
  credited_time?: string | null
  is_late_out_scan?: boolean
  work_date: string | null
  scan_id: number | null
  retry_after_seconds?: number | null
  warning?: string | null
  flagged_for_review?: boolean
}

export interface ScannerBootstrap {
  active_schedule: WorkSchedule | null
  recent_scans: ScanResult[]
  session_expires_at?: string | null
  timezone?: string
  server_time?: string
  server_timestamp_ms?: number
}

export interface FailedScanLogItem {
  id: number
  recorded_at: string
  recorded_time: string
  work_date: string
  reason: string
  token_preview: string | null
  intern_code: string | null
  intern_name: string | null
  ip_address: string | null
  recorded_by_name: string | null
}

export type ScannerSessionStatus = 'inactive' | 'pending' | 'active'

export interface ScannerSession {
  status: ScannerSessionStatus
  kiosk_code?: string
  created_at: string | null
  expires_at: string | null
  last_used_at: string | null
  created_by_name: string | null
}
