import type { AdminAttendanceDay } from '@/types/attendance'
import type { AuditLog } from '@/types/audit'
import type { OjtStatus, User } from '@/types/auth'
import type { Holiday } from '@/types/holiday'
import type { ScannerSession } from '@/types/scanner'

export interface AdminDashboardSummary {
  total_interns: number
  pending_approvals: number
  approved_interns: number
  ongoing_interns: number
  completed_interns: number
}

export interface AdminDashboardToday {
  date: string
  is_working_day: boolean
  is_holiday: boolean
  holiday_name: string | null
  present: number
  late: number
  undertime?: number
  half_day?: number
  incomplete: number
  absent: number
}

export interface AdminInternProgressItem {
  id: number
  user_id: number
  intern_code: string | null
  full_name: string
  school: string
  ojt_status: OjtStatus
  completed_minutes: number
  completed_hours: number
  required_minutes: number
  required_hours: number
  progress_percent: number
}

export interface AdminDashboardHours {
  total_rendered_minutes: number
  total_rendered_hours: number
  total_required_minutes: number
  total_required_hours: number
  overall_progress_percent: number
  ojt_progress: AdminInternProgressItem[]
}

export interface AdminDashboardCalendarDay {
  date: string
  present: number
  late: number
  undertime?: number
  half_day?: number
  incomplete: number
  absent: number
}

export interface AdminDashboardCalendar {
  month: string
  days: AdminDashboardCalendarDay[]
  holidays: Holiday[]
}

export interface AdminDashboardData {
  summary: AdminDashboardSummary
  today: AdminDashboardToday
  hours: AdminDashboardHours
  calendar: AdminDashboardCalendar
  upcoming_holidays: Holiday[]
  recent_activity: AuditLog[]
  recent_records: AdminAttendanceDay[]
  pending_registrations: User[]
  scanner_status: ScannerSession
}
