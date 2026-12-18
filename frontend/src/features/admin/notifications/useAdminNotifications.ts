import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { toast } from "@/components/ui/toast";
import {
  type AdminNotification,
  notificationsApi,
} from "@/lib/api/endpoints/notifications";

export const ADMIN_NOTIFICATIONS_QUERY_KEY = [
  "admin",
  "notifications",
] as const;

const POLL_INTERVAL_MS = 15_000;

interface UseAdminNotificationsOptions {
  enabled: boolean;
  onReviewRegistrations?: () => void;
}

/* Format a concise subtitle from intern school and assigned office */
function formatNotificationContext(item: AdminNotification): string {
  const parts = [item.data.school, item.data.office_name].filter(Boolean);
  return parts.length > 0
    ? `${item.data.intern_name} — ${parts.join(" · ")}`
    : `${item.data.intern_name} submitted a registration.`;
}

/* Polls admin notifications and dispatches grouped toasts on newly arrived registrations */
export function useAdminNotifications({
  enabled,
  onReviewRegistrations,
}: UseAdminNotificationsOptions) {
  const queryClient = useQueryClient();
  const seenUnreadIdsRef = useRef<Set<string> | null>(null);

  const query = useQuery({
    queryKey: ADMIN_NOTIFICATIONS_QUERY_KEY,
    queryFn: () => notificationsApi.list(10),
    enabled,
    refetchInterval: enabled ? POLL_INTERVAL_MS : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });

  // Reset tracked IDs when admin logs out or hook disables.
  useEffect(() => {
    if (!enabled) {
      seenUnreadIdsRef.current = null;
    }
  }, [enabled]);

  // Detect newly arrived unread notifications after the initial fetch and show a grouped toast.
  useEffect(() => {
    if (!enabled || !query.data) return;

    const unreadItems = query.data.data.filter((item) => item.read_at === null);

    if (seenUnreadIdsRef.current === null) {
      seenUnreadIdsRef.current = new Set(unreadItems.map((item) => item.id));
      return;
    }

    const seen = seenUnreadIdsRef.current;
    const newlyArrived = unreadItems.filter((item) => !seen.has(item.id));

    for (const item of unreadItems) {
      seen.add(item.id);
    }

    if (newlyArrived.length === 0) return;

    if (newlyArrived.length === 1) {
      const item = newlyArrived[0];
      const isAttendanceFlag = item.type === "attendance_flagged";
      toast.info({
        title: isAttendanceFlag
          ? "Attendance flagged for review"
          : "New intern registration",
        description: isAttendanceFlag
          ? [item.data.intern_name, item.data.reason, item.data.recorded_time]
              .filter(Boolean)
              .join(" · ")
          : formatNotificationContext(item),
        actionLabel:
          !isAttendanceFlag && onReviewRegistrations ? "Review" : undefined,
        onAction: !isAttendanceFlag ? onReviewRegistrations : undefined,
      });
    } else {
      const allAttendanceFlags = newlyArrived.every(
        (item) => item.type === "attendance_flagged",
      );
      const allRegistrations = newlyArrived.every(
        (item) => item.type === "new_registration",
      );
      toast.info({
        title: allAttendanceFlags
          ? `${newlyArrived.length} flagged attendance scans`
          : allRegistrations
            ? `${newlyArrived.length} new intern registrations`
            : `${newlyArrived.length} new admin notifications`,
        description: allAttendanceFlags
          ? "Review flagged scans in Attendance."
          : allRegistrations
            ? "Pending review in Registrations."
            : "Pending review in Notifications.",
        actionLabel:
          !allAttendanceFlags && onReviewRegistrations ? "Review" : undefined,
        onAction: !allAttendanceFlags ? onReviewRegistrations : undefined,
      });
    }
  }, [enabled, onReviewRegistrations, query.data]);

  const markAsReadMutation = useMutation({
    mutationFn: (notificationId: string) =>
      notificationsApi.markAsRead(notificationId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ADMIN_NOTIFICATIONS_QUERY_KEY,
      });
    },
  });

  const markAllAsReadMutation = useMutation({
    mutationFn: () => notificationsApi.markAllAsRead(),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ADMIN_NOTIFICATIONS_QUERY_KEY,
      });
    },
  });

  return {
    unreadCount: query.data?.unread_count ?? 0,
    notifications: query.data?.data ?? [],
    isLoading: query.isLoading,
    markAsRead: markAsReadMutation.mutate,
    markAllAsRead: markAllAsReadMutation.mutate,
    isMarkingAllRead: markAllAsReadMutation.isPending,
  };
}
