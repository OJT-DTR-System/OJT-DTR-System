import type { AccountStatus } from '@/types/auth'

export interface QrCodeRecord {
  id: number
  token: string
  is_active: boolean
  issued_at: string | null
  revoked_at: string | null
  revoke_reason: string | null
  issued_by?: {
    id: number
    name: string
  } | null
  revoked_by?: {
    id: number
    name: string
  } | null
}

export interface IdCardData {
  user_id: number
  intern_code: string | null
  full_name: string
  first_name: string
  middle_name: string | null
  last_name: string
  school: string
  course: string
  photo_url?: string | null
  account_status: AccountStatus
  qr_code: QrCodeRecord | null
}

export interface QrMutationPayload {
  reason: string
}
