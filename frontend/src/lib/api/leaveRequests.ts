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
  const { data } = await apiClient.get<{ data: LeaveRequestItem[] }>('/intern/me/leave-requests', {
    params: { per_page: perPage },
  })
  return data.data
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

  const { data } = await apiClient.post<{ data: LeaveRequestItem }>('/intern/me/leave-requests', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data.data
}

export async function listAdminLeaveRequests(params?: { status?: string; intern_id?: number; per_page?: number }) {
  const { data } = await apiClient.get<{ data: LeaveRequestItem[] }>('/admin/leave-requests', { params })
  return data.data
}

export async function approveLeaveRequest(id: number, reviewNotes?: string) {
  const { data } = await apiClient.post<{ data: LeaveRequestItem }>(`/admin/leave-requests/${id}/approve`, {
    review_notes: reviewNotes || undefined,
  })
  return data.data
}

export async function rejectLeaveRequest(id: number, reviewNotes?: string) {
  const { data } = await apiClient.post<{ data: LeaveRequestItem }>(`/admin/leave-requests/${id}/reject`, {
    review_notes: reviewNotes || undefined,
  })
  return data.data
}
