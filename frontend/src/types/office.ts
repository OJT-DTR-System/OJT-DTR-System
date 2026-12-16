export interface Office {
  id: number
  name: string
  is_active: boolean
  interns_count?: number
  created_at: string | null
  updated_at: string | null
}

export interface CreateOfficePayload {
  name: string
  is_active?: boolean
}

export interface UpdateOfficePayload {
  name?: string
  is_active?: boolean
}
