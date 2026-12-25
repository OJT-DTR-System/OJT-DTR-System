import { apiClient } from '@/lib/api/client'

export type LeaveType = 'sick_leave' | 'school_activity'
export type LeaveRequestStatus = 'pending' | 'approved' | 'rejected'

export interface LeaveRequestItem {
  id: number
  intern_profile_id: number
  leave_date: string
  leave_type: LeaveType
  leave_type_label: string
  reason: string
  has_document: boolean
  status: LeaveRequestStatus
  status_label: string
  review_notes: string | null
  reviewed_at: string | null
  created_at: string | null
  intern?: {
    id: number
    intern_code: string
    full_name: string
  }
  reviewer?: {
    id: number
    name: string
  } | null
}

export async function listInternLeaveRequests(perPage = 15) {
  const response = await apiClient.get<{ data: LeaveRequestItem[] }>(
    `/intern/me/leave-requests?per_page=${perPage}`,
  )
  return response.data
}

export async function submitLeaveRequest(payload: {
  leave_date: string
  leave_type: LeaveType
  reason: string
  document?: File | null
}) {
  const formData = new FormData()
  formData.append('leave_date', payload.leave_date)
  formData.append('leave_type', payload.leave_type)
  formData.append('reason', payload.reason)
  if (payload.document) {
    formData.append('document', payload.document)
  }

  const response = await apiClient.post<{ data: LeaveRequestItem }>(
    '/intern/me/leave-requests',
    formData,
  )
  return response.data
}

export async function listAdminLeaveRequests(params?: {
  status?: string
  intern_id?: number
  per_page?: number
}) {
  const search = new URLSearchParams()
  if (params?.status) search.set('status', params.status)
  if (params?.intern_id) search.set('intern_id', String(params.intern_id))
  if (params?.per_page) search.set('per_page', String(params.per_page))
  const qs = search.toString()
  const response = await apiClient.get<{ data: LeaveRequestItem[] }>(
    `/admin/leave-requests${qs ? `?${qs}` : ''}`,
  )
  return response.data
}

export async function approveLeaveRequest(id: number, reviewNotes?: string) {
  const response = await apiClient.post<{ data: LeaveRequestItem }>(
    `/admin/leave-requests/${id}/approve`,
    {
      review_notes: reviewNotes || undefined,
    },
  )
  return response.data
}

export async function rejectLeaveRequest(id: number, reviewNotes?: string) {
  const response = await apiClient.post<{ data: LeaveRequestItem }>(
    `/admin/leave-requests/${id}/reject`,
    {
      review_notes: reviewNotes || undefined,
    },
  )
  return response.data
}
