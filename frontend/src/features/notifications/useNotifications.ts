import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { toast } from "@/components/ui/toast";
import { presentNotification } from "@/features/notifications/notificationPresenter";
import { notificationsApi } from "@/lib/api/endpoints/notifications";
import type { UserRole } from "@/types/auth";

export const NOTIFICATIONS_QUERY_KEY = ["notifications"] as const;

const POLL_INTERVAL_MS = 15_000;

interface UseNotificationsOptions {
  role: UserRole;
  enabled: boolean;
  onNavigate?: (route: string) => void;
}

/* Polls role-scoped notifications and dispatches single or grouped toasts on newly arrived items */
export function useNotifications({
  role,
  enabled,
  onNavigate,
}: UseNotificationsOptions) {
  const queryClient = useQueryClient();
  const seenUnreadIdsRef = useRef<Set<string> | null>(null);
  const queryKey = [...NOTIFICATIONS_QUERY_KEY, role] as const;

  const query = useQuery({
    queryKey,
    queryFn: () => notificationsApi.list(role, 10),
    enabled,
    refetchInterval: enabled ? POLL_INTERVAL_MS : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });

  // Reset tracked IDs when user logs out, role changes, or hook disables.
  useEffect(() => {
    seenUnreadIdsRef.current = null;
  }, [enabled, role]);

  // Detect newly arrived unread notifications after initial fetch and pop a toast.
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
      const presented = presentNotification(newlyArrived[0], role);

      toast.show({
        title: presented.toastTitle,
        description: presented.toastDescription || undefined,
        variant: presented.toastVariant,
        actionLabel:
          presented.actionLabel && onNavigate
            ? presented.actionLabel
            : undefined,
        onAction: onNavigate
          ? () => onNavigate(presented.route)
          : undefined,
      });
    } else {
      toast.info({
        title: `${newlyArrived.length} new notifications`,
        description: "Open the notifications bell to review recent updates.",
      });
    }
  }, [enabled, onNavigate, query.data, role]);

  const markAsReadMutation = useMutation({
    mutationFn: (notificationId: string) =>
      notificationsApi.markAsRead(role, notificationId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  const markAllAsReadMutation = useMutation({
    mutationFn: () => notificationsApi.markAllAsRead(role),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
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
