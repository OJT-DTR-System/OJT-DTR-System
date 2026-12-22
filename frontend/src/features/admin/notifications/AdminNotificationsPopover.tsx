import { Popover } from "@base-ui/react/popover";
import { AlertTriangle, Bell, BellOff, CheckCheck, UserPlus } from "lucide-react";
import { useCallback, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAdminNotifications } from "@/features/admin/notifications/useAdminNotifications";
import type { AdminNotification } from "@/lib/api/endpoints/notifications";
import { formatManilaDateTime } from "@/lib/date/manila";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";

/* Format an ISO timestamp into a concise relative string, falling back to Manila date/time */
function formatRelativeTime(isoTimestamp: string): string {
  const timestampMs = Date.parse(isoTimestamp);
  if (Number.isNaN(timestampMs)) return "";

  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSeconds < 60) return "Just now";

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;

  return formatManilaDateTime(isoTimestamp);
}

/* Header notification bell and popover dropdown for admin registration alerts */
export function AdminNotificationsPopover() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const goToRegistrations = useCallback(() => {
    setOpen(false);
    void navigate("/admin/registrations");
  }, [navigate]);

  const {
    unreadCount,
    notifications,
    markAsRead,
    markAllAsRead,
    isMarkingAllRead,
  } = useAdminNotifications({
    enabled: true,
    onReviewRegistrations: goToRegistrations,
  });

  function handleSelectNotification(item: AdminNotification) {
    if (item.read_at === null) {
      markAsRead(item.id);
    }
    if (item.type === "attendance_flagged") {
      setOpen(false);
      void navigate("/admin/attendance");
      return;
    }
    goToRegistrations();
  }

  const triggerLabel =
    unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications";
  const badgeText = unreadCount > 99 ? "99+" : String(unreadCount);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Tooltip content="Notifications" side="bottom">
        <Popover.Trigger
          aria-label={triggerLabel}
          className={cn(
            "relative inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[popup-open]:bg-accent data-[popup-open]:text-accent-foreground",
            unreadCount > 0 ? "text-foreground" : "text-muted-foreground",
          )}
        >
          <Bell className="size-[18px]" aria-hidden="true" />
          {unreadCount > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-0.5 -right-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none text-white ring-2 ring-card tabular-nums"
            >
              {badgeText}
            </span>
          )}
        </Popover.Trigger>
      </Tooltip>

      <Popover.Portal>
        <Popover.Positioner sideOffset={10} align="end" className="z-50">
          <Popover.Popup className="w-96 max-w-[calc(100vw-2rem)] origin-top-right overflow-hidden rounded-xl border border-border bg-card shadow-lg ring-1 ring-black/5 outline-none transition-[opacity,transform] duration-200 ease-out data-[starting-style]:-translate-y-1.5 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:-translate-y-1.5 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 motion-reduce:transition-none">
            <div className="flex items-center justify-between gap-2 border-b border-border/80 px-4 py-3">
              <div className="flex items-center gap-2">
                <Popover.Title className="text-xs font-semibold text-foreground">
                  Notifications
                </Popover.Title>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums",
                    unreadCount > 0
                      ? "bg-primary/10 text-primary"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  {unreadCount} unread
                </span>
              </div>

              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={isMarkingAllRead}
                  onClick={() => markAllAsRead()}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <CheckCheck className="size-3.5" aria-hidden="true" />
                  Mark all read
                </button>
              )}
            </div>

            {notifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
                <span
                  aria-hidden="true"
                  className="inline-flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground"
                >
                  <BellOff className="size-4" />
                </span>
                <Popover.Description className="mt-2.5 text-xs font-medium text-foreground">
                  No new notifications.
                </Popover.Description>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  You&apos;re all caught up for now.
                </p>
              </div>
            ) : (
              <>
                <ul
                  aria-label="Recent notifications"
                  className="max-h-96 divide-y divide-border/70 overflow-y-auto"
                >
                  {notifications.map((item) => {
                    const isUnread = item.read_at === null;
                    const isAttendanceFlag = item.type === "attendance_flagged";
                    const contextLine = isAttendanceFlag
                      ? [item.data.reason, item.data.recorded_time]
                          .filter(Boolean)
                          .join(" · ")
                      : [item.data.school, item.data.office_name]
                          .filter(Boolean)
                          .join(" · ");

                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => handleSelectNotification(item)}
                          className={cn(
                            "flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left transition-colors focus-visible:bg-accent focus-visible:outline-none",
                            isUnread
                              ? "bg-primary/[0.04] hover:bg-primary/[0.08]"
                              : "hover:bg-muted/60",
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              "mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full",
                              isAttendanceFlag
                                ? "bg-amber-100 text-amber-800"
                                : isUnread
                                  ? "bg-primary/12 text-primary"
                                  : "bg-muted text-muted-foreground",
                            )}
                          >
                            {isAttendanceFlag ? (
                              <AlertTriangle className="size-4" />
                            ) : (
                              <UserPlus className="size-4" />
                            )}
                          </span>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <p
                                className={cn(
                                  "truncate text-xs leading-snug",
                                  isUnread
                                    ? "font-semibold text-foreground"
                                    : "font-medium text-foreground/85",
                                )}
                              >
                                {item.data.intern_name}
                              </p>
                              <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">
                                {formatRelativeTime(item.created_at)}
                              </span>
                            </div>

                            <p className="mt-0.5 text-[11px] font-medium text-foreground/80">
                              {isAttendanceFlag
                                ? "Attendance flagged for review"
                                : "New intern registration"}
                            </p>

                            {contextLine && (
                              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                                {contextLine}
                              </p>
                            )}
                          </div>

                          {isUnread && (
                            <span
                              aria-label="Unread"
                              className="mt-2 size-2 shrink-0 rounded-full bg-primary"
                            />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>

                <div className="border-t border-border/80 bg-muted/30 px-4 py-2">
                  <button
                    type="button"
                    onClick={goToRegistrations}
                    className="w-full cursor-pointer rounded-md py-1 text-center text-xs font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    View all registrations
                  </button>
                </div>
              </>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
