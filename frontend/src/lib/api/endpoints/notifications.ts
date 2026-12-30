import { apiClient } from "@/lib/api/client";
import type { ResourceEnvelope } from "@/types/api";
import type { UserRole } from "@/types/auth";

export type NotificationType =
  | "new_registration"
  | "attendance_flagged"
  | "correction_request_submitted"
  | "leave_request_submitted"
  | "correction_request_reviewed"
  | "leave_request_reviewed"
  | "attendance_updated_by_admin"
  | "qr_status_changed"
  | "password_reset_requested"
  | string;

export interface NotificationData {
  user_id?: number;
  request_id?: number;
  reference_number?: string | null;
  attendance_day_id?: number;
  qr_code_id?: number;
  intern_profile_id?: number;
  intern_name?: string;
  intern_code?: string | null;
  email?: string;
  school?: string | null;
  office_name?: string | null;
  submitted_at?: string;
  requested_at?: string;
  work_date?: string;
  leave_date?: string;
  leave_type?: string;
  scan_type?: string;
  request_type?: string;
  recorded_time?: string | null;
  decision?: "approved" | "rejected" | string;
  action?: "manual_added" | "corrected" | "voided" | "replaced" | "revoked" | string;
  reason?: string | null;
  admin_notes?: string | null;
  review_notes?: string | null;
}

export interface AppNotification {
  id: string;
  type: NotificationType;
  data: NotificationData;
  read_at: string | null;
  created_at: string;
}

export interface NotificationsPaginationMeta {
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}

export interface NotificationsResponse {
  unread_count: number;
  data: AppNotification[];
}

export interface PaginatedNotificationsResponse extends NotificationsResponse {
  meta: NotificationsPaginationMeta;
}

export interface MarkAllReadResponse {
  marked_count: number;
  unread_count: number;
}

/* Resolve the REST endpoint prefix for admin vs intern notifications */
function basePathForRole(role: UserRole): string {
  return role === "admin" ? "/admin/notifications" : "/intern/me/notifications";
}

/* Role-aware notifications REST endpoints for both Admin and Intern */
export const notificationsApi = {
  list: (role: UserRole = "admin", limit = 10) =>
    apiClient.get<NotificationsResponse>(
      `${basePathForRole(role)}?limit=${limit}`,
    ),

  listPaginated: (
    role: UserRole = "admin",
    params: { page?: number; perPage?: number; filter?: "all" | "unread" } = {},
  ) => {
    const query = new URLSearchParams();
    query.set("page", String(params.page ?? 1));
    query.set("per_page", String(params.perPage ?? 15));
    if (params.filter === "unread") {
      query.set("filter", "unread");
    }
    return apiClient.get<PaginatedNotificationsResponse>(
      `${basePathForRole(role)}?${query.toString()}`,
    );
  },

  markAsRead: async (
    role: UserRole,
    notificationId: string,
  ): Promise<AppNotification> => {
    const response = await apiClient.post<ResourceEnvelope<AppNotification>>(
      `${basePathForRole(role)}/${notificationId}/read`,
    );
    return response.data;
  },

  markAllAsRead: (role: UserRole = "admin") =>
    apiClient.post<MarkAllReadResponse>(`${basePathForRole(role)}/read-all`),
};
