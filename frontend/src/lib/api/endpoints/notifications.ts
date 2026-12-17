import { apiClient } from "@/lib/api/client";
import type { ResourceEnvelope } from "@/types/api";

export interface RegistrationNotificationData {
  user_id: number;
  intern_name: string;
  email: string;
  school: string | null;
  office_name: string | null;
  submitted_at: string;
}

export interface AdminNotification {
  id: string;
  type: "new_registration" | string;
  data: RegistrationNotificationData;
  read_at: string | null;
  created_at: string;
}

export interface AdminNotificationsResponse {
  unread_count: number;
  data: AdminNotification[];
}

export interface MarkAllReadResponse {
  marked_count: number;
  unread_count: number;
}

/* Admin notifications REST endpoints */
export const notificationsApi = {
  list: (limit = 10) =>
    apiClient.get<AdminNotificationsResponse>(
      `/admin/notifications?limit=${limit}`,
    ),

  markAsRead: async (notificationId: string): Promise<AdminNotification> => {
    const response = await apiClient.post<ResourceEnvelope<AdminNotification>>(
      `/admin/notifications/${notificationId}/read`,
    );
    return response.data;
  },

  markAllAsRead: () =>
    apiClient.post<MarkAllReadResponse>("/admin/notifications/read-all"),
};
