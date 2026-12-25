import type { PaginatedResponse } from '@/types/api'

export type AttendanceArrangementType = 'full_day' | 'morning_only' | 'afternoon_only'

export interface WorkSchedule {
  id: number
  name: string
  effective_from: string
  working_days: number[]
  morning_in_opens: string
  morning_in_late_after: string
  morning_out_opens: string
  morning_out_closes: string
  afternoon_in_opens: string
  afternoon_start?: string
  afternoon_in_late_after: string
  afternoon_out_opens: string
  day_closes: string
  grace_minutes: number
  min_scan_gap_minutes?: number
  required_minutes_per_day: number
  max_minutes_per_day: number | null
  created_by: number
  creator?: {
    id: number
    name: string
  }
  created_at: string | null
}

export interface SchedulesResponse extends PaginatedResponse<WorkSchedule> {
  current_schedule_id: number | null
}

export interface CreateSchedulePayload {
  name: string
  effective_from: string
  working_days: number[]
  morning_in_opens: string
  morning_in_late_after: string
  morning_out_opens: string
  morning_out_closes: string
  afternoon_in_opens: string
  afternoon_start?: string
  afternoon_in_late_after: string
  afternoon_out_opens: string
  day_closes: string
  grace_minutes: number
  min_scan_gap_minutes?: number
  required_minutes_per_day: number
  max_minutes_per_day: number | null
  reason?: string | null
}

export type UpdateSchedulePayload = Omit<CreateSchedulePayload, 'effective_from'>

export interface AttendanceArrangement {
  id: number
  intern_profile_id: number
  work_date: string
  arrangement: AttendanceArrangementType
  reason: string | null
  set_by: number
  intern?: {
    id: number
    user_id: number
    intern_code: string | null
    full_name: string
  }
  setter?: {
    id: number
    name: string
  }
  created_at: string | null
  updated_at: string | null
}

export interface ListArrangementsParams {
  intern_profile_id?: number
  from?: string
  to?: string
  page?: number
  per_page?: number
}

export interface CreateArrangementPayload {
  intern_profile_id?: number
  school?: string
  start_date: string
  end_date?: string | null
  arrangement: AttendanceArrangementType
  reason?: string | null
}
