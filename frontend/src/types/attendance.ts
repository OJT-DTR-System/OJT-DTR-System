import type { OjtStatus } from '@/types/auth'
import type { AttendanceArrangementType } from '@/types/schedule'

export type ScanMethod = 'qr' | 'manual' | 'correction'

export type AttendanceSessionType =
  | 'morning_in'
  | 'morning_out'
  | 'afternoon_in'
  | 'afternoon_out'

export type DtrDayStatus =
  | 'present'
  | 'late'
  | 'undertime'
  | 'half_day'
  | 'incomplete'
  | 'absent'
  | 'excused'
  | 'holiday'

export type TodayDisplayStatus =
  | DtrDayStatus
  | 'in_progress'
  | 'not_started'
  | 'non_working_day'

export interface DtrScanSlot {
  id: number
  recorded_at: string
  recorded_time: string
  credited_at?: string
  credited_time?: string
  is_late_out_scan?: boolean
  is_late: boolean
  method: ScanMethod
}

export interface DtrRecord {
  work_date: string
  arrangement: AttendanceArrangementType
  status: DtrDayStatus
  display_status?: TodayDisplayStatus
  remarks?: string[]
  remarks_text?: string
  rendered_minutes: number
  rendered_hours: number
  undertime_minutes?: number
  credited_minutes: number
  credited_hours: number
  is_holiday: boolean
  holiday_name: string | null
  holiday_type: string | null
  counts_toward_hours: boolean
  morning_in: DtrScanSlot | null
  morning_out: DtrScanSlot | null
  afternoon_in: DtrScanSlot | null
  afternoon_out: DtrScanSlot | null
}

export interface OjtProgressSummary {
  required_minutes: number
  completed_minutes: number
  remaining_minutes: number
  required_hours: number
  completed_hours: number
  remaining_hours: number
  progress_percent: number
  ojt_status: OjtStatus
  completed_at: string | null
}

export interface InternDashboardProfile {
  id: number
  intern_code: string | null
  full_name: string
  school: string
  course: string
  start_date: string | null
  expected_end_date: string | null
  ojt_status: OjtStatus
  completed_at: string | null
}

export interface RecentActivityItem {
  id: number
  work_date: string
  session: AttendanceSessionType
  session_label: string
  action: string
  recorded_at: string
  recorded_time: string
  credited_at?: string
  credited_time?: string
  is_late_out_scan?: boolean
  is_late: boolean
  method: ScanMethod
}

export interface InternDashboardData {
  intern: InternDashboardProfile
  progress: OjtProgressSummary
  today: DtrRecord
  recent_records: DtrRecord[]
  recent_activity: RecentActivityItem[]
}

export interface InternDtrCounts {
  present: number
  late: number
  undertime?: number
  half_day?: number
  incomplete: number
  absent: number
  excused?: number
  holiday: number
}

export interface InternDtrSummary {
  from: string
  to: string
  total_rendered_minutes: number
  total_rendered_hours: number
  total_credited_minutes: number
  total_credited_hours: number
  total_undertime_minutes?: number
  counts: InternDtrCounts
}

export interface InternDtrIdentity {
  id: number
  intern_code: string | null
  full_name: string
}

export interface InternDtrData {
  intern?: InternDtrIdentity | null
  records: DtrRecord[]
  summary: InternDtrSummary
}

export interface InternDtrParams {
  from?: string
  to?: string
}

/* Admin Attendance Management types matching AdminAttendanceDayResource & missing endpoint */
export interface AdminAttendanceIntern {
  id: number
  intern_code: string | null
  full_name: string
  school: string
  course: string
}

export type ScanPhotoStatus = 'captured' | 'missing'

export interface AdminScanPhotoSummary {
  status: ScanPhotoStatus
  has_photo: boolean
  flagged_for_review: boolean
  review_note: string | null
}

export interface AdminScanPhotoItem {
  scan_id: number
  work_date: string
  scan_type: AttendanceSessionType
  scan_type_label: string
  recorded_at: string
  recorded_time: string
  is_late?: boolean
  attendance_status: AdminAttendanceStatus | null
  intern: AdminAttendanceIntern | null
  photo_status: ScanPhotoStatus
  has_photo: boolean
  captured_at: string | null
  captured_time: string | null
  flagged_for_review: boolean
  review_note: string | null
}

export interface AdminScanPhotoListParams {
  search?: string
  date?: string
  from?: string
  to?: string
  scan_type?: string
  photo_status?: string
  page?: number
  per_page?: number
}

export interface AdminScanSlot {
  id: number
  recorded_at: string
  recorded_time: string
  recorded_time_24: string
  credited_at?: string
  credited_time?: string
  is_late_out_scan?: boolean
  is_flagged_early_out?: boolean
  is_late: boolean
  method: ScanMethod
  reason: string | null
  photo?: AdminScanPhotoSummary | null
}

export interface AdminScanHistoryItem {
  id: number
  scan_type: AttendanceSessionType
  recorded_at: string
  recorded_time: string
  recorded_time_24: string
  method: ScanMethod
  is_late: boolean
  is_voided: boolean
  corrects_scan_id: number | null
  reason: string | null
  recorded_by_name: string | null
  created_at: string | null
}

export type AdminAttendanceStatus =
  | 'present'
  | 'late'
  | 'undertime'
  | 'half_day'
  | 'incomplete'
  | 'absent'
  | 'excused'

export interface AdminAttendanceDay {
  id: number
  work_date: string
  arrangement: AttendanceArrangementType
  status: AdminAttendanceStatus
  remarks?: string[]
  remarks_text?: string
  rendered_minutes: number
  rendered_hours: number
  undertime_minutes?: number
  intern: AdminAttendanceIntern
  morning_in: AdminScanSlot | null
  morning_out: AdminScanSlot | null
  afternoon_in: AdminScanSlot | null
  afternoon_out: AdminScanSlot | null
  scans: AdminScanHistoryItem[]
}

export interface AdminAttendanceListParams {
  search?: string
  date?: string
  from?: string
  to?: string
  status?: string
  incomplete_only?: boolean
  intern_id?: number
  sort_by?: 'work_date' | 'rendered_minutes' | 'status'
  sort_dir?: 'asc' | 'desc'
  page?: number
  per_page?: number
}

export interface MissingAttendanceRecord {
  type: 'incomplete' | 'absent'
  attendance_day_id: number | null
  intern: AdminAttendanceIntern
  arrangement: AttendanceArrangementType
  status: 'incomplete' | 'absent'
  missing_sessions: AttendanceSessionType[]
  existing_slots: Record<AttendanceSessionType, AdminScanSlot | null>
}

export interface MissingAttendanceResponse {
  date: string
  is_holiday: boolean
  holiday_name: string | null
  is_working_day: boolean
  records: MissingAttendanceRecord[]
}

export interface StoreManualAttendancePayload {
  intern_profile_id: number
  work_date: string
  scan_type: AttendanceSessionType
  recorded_time: string
  reason: string
}

export interface CorrectAttendancePayload {
  is_voided?: boolean
  recorded_time?: string | null
  reason: string
}

export interface LogbookImportRowResult {
  row_number: number
  intern_code: string
  intern_name: string | null
  work_date: string
  status: 'valid' | 'partial' | 'skipped' | 'error'
  slots_to_import: AttendanceSessionType[]
  skipped_slots: string[]
  errors: string[]
}

export interface LogbookImportResult {
  dry_run: boolean
  total_rows: number
  valid_rows: number
  imported_scans: number
  skipped_slots: number
  error_rows: number
  rows: LogbookImportRowResult[]
}

export type CorrectionRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled'
export type CorrectionRequestType = 'add' | 'change' | 'void'

export interface CorrectionRequestDaySummary {
  morning_in: string | null
  morning_out: string | null
  afternoon_in: string | null
  afternoon_out: string | null
}

export interface AttendanceCorrectionRequest {
  id: number
  reference_number?: string | null
  intern_profile_id: number
  intern?: {
    id: number
    intern_code: string | null
    full_name: string
  }
  work_date: string
  scan_type: AttendanceSessionType
  status_label?: string
  scan_type_label: string
  request_type: CorrectionRequestType
  current_time: string | null
  current_time_display: string | null
  requested_time: string | null
  requested_time_display: string | null
  reason: string
  status: CorrectionRequestStatus
  admin_notes: string | null
  reviewed_by: number | null
  reviewer?: {
    id: number
    name: string
  } | null
  reviewed_at: string | null
  applied_attendance_day_id: number | null
  day_summary?: CorrectionRequestDaySummary | null
  created_at: string | null
}

export interface BulkApproveCorrectionRequestsResult {
  approved_count: number
  skipped_ids: number[]
  items: AttendanceCorrectionRequest[]
}

export interface StoreCorrectionRequestPayload {
  work_date: string
  scan_type: AttendanceSessionType
  request_type: CorrectionRequestType
  requested_time?: string | null
  reason: string
}

export interface ApproveCorrectionRequestPayload {
  recorded_time?: string | null
  admin_notes?: string | null
}

export interface RejectCorrectionRequestPayload {
  admin_notes: string
}

export interface AdminCorrectionRequestListParams {
  status?: CorrectionRequestStatus | ''
  search?: string
  page?: number
  per_page?: number
}
