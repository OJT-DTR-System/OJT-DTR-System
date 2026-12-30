export type UserRole = 'admin' | 'intern'

export type AccountStatus = 'pending' | 'active' | 'rejected' | 'disabled'

export type OjtStatus = 'ongoing' | 'completed'

export interface InternOfficeSummary {
  id: number
  name: string
  is_active: boolean
}

export interface InternProfile {
  id: number
  intern_code: string | null
  last_name: string
  first_name: string
  middle_name: string | null
  school: string
  course: string
  office_id?: number | null
  office?: InternOfficeSummary | null
  section_unit?: string | null
  contact_number: string | null
  photo_url?: string | null
  required_minutes: number
  required_hours: number
  completed_minutes?: number
  completed_hours?: number
  remaining_minutes?: number
  remaining_hours?: number
  progress_percent?: number
  start_date: string
  expected_end_date: string | null
  ojt_status: OjtStatus
  completed_at: string | null
  approved_at: string | null
  rejection_reason: string | null
}

export interface User {
  id: number
  name: string
  email: string
  role: UserRole
  account_status: AccountStatus
  must_change_password?: boolean
  intern_profile?: InternProfile | null
  created_at: string | null
}

export interface LoginPayload {
  email: string
  password: string
}

export interface LoginResponse {
  token: string
  user: User
}

export interface RegisterPayload {
  last_name: string
  first_name: string
  middle_name?: string
  school: string
  course: string
  office_id: number
  contact_number?: string
  photo: File
  required_hours: number
  start_date: string
  expected_end_date?: string
  email: string
  password: string
  password_confirmation: string
}

export interface RegisterResponse {
  message: string
  user: User
}

export interface ForgotPasswordPayload {
  email: string
}

export interface ChangePasswordPayload {
  current_password: string
  password: string
  password_confirmation: string
}

export interface ChangePasswordResponse {
  message: string
  user: User
}

export interface ResetInternPasswordPayload {
  reason: string
  password?: string | null
}

export interface ResetInternPasswordResponse {
  message: string
  temporary_password: string
  user: User
}
