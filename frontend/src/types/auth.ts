export type UserRole = 'admin' | 'intern'

export type AccountStatus = 'pending' | 'active' | 'rejected' | 'disabled'

export type OjtStatus = 'ongoing' | 'completed'

export interface InternProfile {
  id: number
  intern_code: string | null
  last_name: string
  first_name: string
  middle_name: string | null
  school: string
  course: string
  contact_number: string | null
  photo_url?: string | null
  required_minutes: number
  required_hours: number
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
