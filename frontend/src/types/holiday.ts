export type HolidayType =
  | 'regular'
  | 'special_non_working'
  | 'special_working'
  | 'local'
  | 'office_suspension'

export type HolidayCandidateStatus = 'pending' | 'confirmed' | 'dismissed'

export interface HolidayActor {
  id: number
  name: string
}

export interface Holiday {
  id: number
  holiday_date: string
  name: string
  type: HolidayType
  type_label: string
  attendance_required: boolean
  counts_toward_hours: boolean
  is_active?: boolean
  notes: string | null
  created_by?: HolidayActor | null
  created_at: string | null
  updated_at: string | null
}

export interface HolidayCandidate {
  id: number
  holiday_date: string
  name: string
  suggested_type: HolidayType
  suggested_type_label: string
  source: string
  source_ref: string | null
  detected_at: string | null
  status: HolidayCandidateStatus
  status_label: string
  reviewed_by?: HolidayActor | null
  reviewed_at: string | null
  holiday_id: number | null
  holiday?: Holiday | null
}

export interface HolidayDetectionResult {
  years: number[]
  fetched: number
  inserted: number
  auto_confirmed?: number
  skipped: number
  errors: string[]
  status: 'ok' | 'partial' | 'failed'
}

export interface StoreHolidayPayload {
  holiday_date: string
  name: string
  type: HolidayType
  attendance_required: boolean
  counts_toward_hours: boolean
  notes?: string | null
}

export interface UpdateHolidayPayload extends StoreHolidayPayload {
  is_active?: boolean
  reason?: string | null
}

export interface ConfirmCandidatePayload {
  holiday_date?: string
  name?: string
  type?: HolidayType
  attendance_required?: boolean
  counts_toward_hours?: boolean
  notes?: string | null
}
