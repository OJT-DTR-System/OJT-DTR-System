import { apiClient } from '@/lib/api/client'
import type {
  ChangePasswordPayload,
  ChangePasswordResponse,
  ForgotPasswordPayload,
  LoginPayload,
  LoginResponse,
  RegisterPayload,
  RegisterResponse,
  User,
} from '@/types/auth'

interface ResourceEnvelope<T> {
  data: T
}

export const authApi = {
  register: (payload: RegisterPayload) => {
    const formData = new FormData()
    formData.append('last_name', payload.last_name)
    formData.append('first_name', payload.first_name)
    if (payload.middle_name) formData.append('middle_name', payload.middle_name)
    formData.append('school', payload.school)
    formData.append('course', payload.course)
    formData.append('office_id', String(payload.office_id))
    if (payload.contact_number) formData.append('contact_number', payload.contact_number)
    formData.append('photo', payload.photo)
    formData.append('required_hours', String(payload.required_hours))
    formData.append('start_date', payload.start_date)
    if (payload.expected_end_date) formData.append('expected_end_date', payload.expected_end_date)
    formData.append('email', payload.email)
    formData.append('password', payload.password)
    formData.append('password_confirmation', payload.password_confirmation)

    return apiClient.post<RegisterResponse>('/auth/register', formData)
  },

  login: (payload: LoginPayload) =>
    apiClient.post<LoginResponse>('/auth/login', payload),

  logout: () => apiClient.post<{ message: string }>('/auth/logout'),

  me: async (): Promise<User> => {
    const response = await apiClient.get<ResourceEnvelope<User>>('/auth/me')
    return response.data
  },

  forgotPassword: (payload: ForgotPasswordPayload) =>
    apiClient.post<{ message: string }>('/auth/forgot-password', payload),

  changePassword: (payload: ChangePasswordPayload) =>
    apiClient.post<ChangePasswordResponse>('/auth/change-password', payload),
}
