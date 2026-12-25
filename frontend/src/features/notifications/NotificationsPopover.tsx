import { Popover } from "@base-ui/react/popover";
import {
  AlertTriangle,
  Bell,
  BellOff,
  CalendarClock,
  Check,
  CheckCheck,
  ClipboardEdit,
  Clock,
  Info,
  Plus,
  QrCode,
  UserPlus,
  X,
} from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/app/providers/AuthProvider";
import { Tooltip } from "@/components/ui/tooltip";
import {
  type NotificationIconKind,
  type NotificationStatusBadge,
  presentNotification,
} from "@/features/notifications/notificationPresenter";
import { useNotifications } from "@/features/notifications/useNotifications";
import type { AppNotification } from "@/lib/api/endpoints/notifications";
import { formatManilaDateTime } from "@/lib/date/manila";
import { cn } from "@/lib/utils";

type FilterTab = "all" | "unread";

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

/* Resolve main circular icon styling for each notification category (replaces avatar) */
function renderCategoryIcon(kind: NotificationIconKind) {
  switch (kind) {
    case "registration":
      return {
        wrap: "bg-indigo-50 text-indigo-600",
        icon: <UserPlus className="size-[18px]" />,
      };
    case "warning":
      return {
        wrap: "bg-amber-50 text-amber-600",
        icon: <AlertTriangle className="size-[18px]" />,
      };
    case "correction":
      return {
        wrap: "bg-blue-50 text-blue-600",
        icon: <ClipboardEdit className="size-[18px]" />,
      };
    case "leave":
      return {
        wrap: "bg-sky-50 text-sky-600",
        icon: <CalendarClock className="size-[18px]" />,
      };
    case "attendance":
      return {
        wrap: "bg-slate-100 text-slate-700",
        icon: <Clock className="size-[18px]" />,
      };
    case "qr":
      return {
        wrap: "bg-amber-50 text-amber-700",
        icon: <QrCode className="size-[18px]" />,
      };
    default:
      return {
        wrap: "bg-muted text-muted-foreground",
        icon: <Bell className="size-[18px]" />,
      };
  }
}

/* Render the small circular status corner badge overlapping the bottom-right of the icon circle */
function renderCornerBadge(status: NotificationStatusBadge) {
  switch (status) {
    case "approved":
      return {
        cls: "bg-emerald-500 text-white",
        icon: <Check className="size-2.5 stroke-[3]" />,
      };
    case "rejected":
      return {
        cls: "bg-rose-500 text-white",
        icon: <X className="size-2.5 stroke-[3]" />,
      };
    case "warning":
      return {
        cls: "bg-amber-500 text-white",
        icon: <AlertTriangle className="size-2.5 stroke-[2.5]" />,
      };
    case "new":
      return {
        cls: "bg-primary text-primary-foreground",
        icon: <Plus className="size-2.5 stroke-[3]" />,
      };
    default:
      return {
        cls: "bg-slate-500 text-white",
        icon: <Info className="size-2.5 stroke-[2.5]" />,
      };
  }
}

/* Shared header notification bell and clean reference-styled popover dropdown for Admin and Intern */
export function NotificationsPopover() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [filterTab, setFilterTab] = useState<FilterTab>("all");

  const role = user?.role ?? "intern";

  const handleNavigate = useCallback(
    (route: string) => {
      setOpen(false);
      void navigate(route);
    },
    [navigate],
  );

  const {
    unreadCount,
    notifications,
    markAsRead,
    markAllAsRead,
    isMarkingAllRead,
  } = useNotifications({
    role,
    enabled: Boolean(user),
    onNavigate: handleNavigate,
  });

  const visibleNotifications = useMemo(() => {
    if (filterTab === "unread") {
      return notifications.filter((item) => item.read_at === null);
    }
    return notifications;
  }, [filterTab, notifications]);

  if (!user) return null;

  function handleSelectNotification(item: AppNotification) {
    if (item.read_at === null) {
      markAsRead(item.id);
    }
    const presented = presentNotification(item, role);
    handleNavigate(presented.route);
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
          <Popover.Popup className="w-[400px] max-w-[calc(100vw-2rem)] origin-top-right overflow-hidden rounded-2xl border border-border/70 bg-card shadow-[0_12px_40px_-8px_rgba(15,23,42,0.14)] ring-1 ring-black/[0.04] outline-none transition-[opacity,transform] duration-200 ease-out data-[starting-style]:-translate-y-1.5 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:-translate-y-1.5 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 motion-reduce:transition-none">
            {/* Header: clean title on left, All | Unread segmented filter on right */}
            <div className="flex items-center justify-between gap-3 border-b border-border/60 px-5 py-4">
              <Popover.Title className="text-[15px] font-semibold tracking-tight text-foreground">
                Notifications
              </Popover.Title>

              <div
                role="tablist"
                aria-label="Filter notifications"
                className="inline-flex items-center gap-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={filterTab === "all"}
                  onClick={() => setFilterTab("all")}
                  className={cn(
                    "cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    filterTab === "all"
                      ? "bg-muted text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  All
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={filterTab === "unread"}
                  onClick={() => setFilterTab("unread")}
                  className={cn(
                    "cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    filterTab === "unread"
                      ? "bg-muted text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Unread
                </button>
              </div>
            </div>

            {visibleNotifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-5 py-10 text-center">
                <span
                  aria-hidden="true"
                  className="inline-flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground"
                >
                  <BellOff className="size-4" />
                </span>
                <Popover.Description className="mt-3 text-xs font-medium text-foreground">
                  {filterTab === "unread"
                    ? "No unread notifications"
                    : "No notifications yet"}
                </Popover.Description>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {filterTab === "unread"
                    ? "You're all caught up."
                    : "Updates will appear here."}
                </p>
              </div>
            ) : (
              <ul
                aria-label="Recent notifications"
                className="max-h-[420px] divide-y divide-border/60 overflow-y-auto"
              >
                {visibleNotifications.map((item) => {
                  const isUnread = item.read_at === null;
                  const presented = presentNotification(item, role);
                  const categoryIcon = renderCategoryIcon(presented.iconKind);
                  const cornerBadge = renderCornerBadge(presented.statusBadge);

                  return (
                    <li
                      key={item.id}
                      className={cn(
                        "bg-card px-5 py-4 transition-colors hover:bg-muted/35",
                        !isUnread && "opacity-65 hover:opacity-100",
                      )}
                    >
                      <div className="flex items-start gap-3.5">
                        {/* Icon circle with mini corner status badge (replaces avatar) */}
                        <div
                          aria-hidden="true"
                          className={cn(
                            "relative mt-0.5 inline-flex size-10 shrink-0 items-center justify-center rounded-full",
                            categoryIcon.wrap,
                          )}
                        >
                          {categoryIcon.icon}
                          <span
                            className={cn(
                              "absolute -right-0.5 -bottom-0.5 inline-flex size-[18px] items-center justify-center rounded-full ring-2 ring-card",
                              cornerBadge.cls,
                            )}
                          >
                            {cornerBadge.icon}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1">
                          {/* Clickable content button (kept separate from action pills to avoid nested buttons) */}
                          <button
                            type="button"
                            onClick={() => handleSelectNotification(item)}
                            className="block w-full cursor-pointer text-left focus-visible:outline-none focus-visible:underline"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="min-w-0 text-[13px] leading-snug">
                                <span className="font-semibold text-foreground">
                                  {presented.actor}
                                </span>
                                <span className="ml-1.5 text-xs font-normal text-muted-foreground tabular-nums">
                                  {formatRelativeTime(item.created_at)}
                                </span>
                              </p>

                              {isUnread && (
                                <span
                                  aria-label="Unread"
                                  className="mt-1.5 size-2 shrink-0 rounded-full bg-emerald-500"
                                />
                              )}
                            </div>

                            <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">
                              {presented.actionPrefix}{" "}
                              <span className="font-semibold text-foreground">
                                {presented.actionTarget}
                              </span>
                            </p>

                            {presented.preview && (
                              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground/85">
                                {presented.preview}
                              </p>
                            )}
                          </button>

                          {/* Compact inline action pills for unread actionable admin review items */}
                          {isUnread && presented.actionable && (
                            <div className="mt-3 flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => markAsRead(item.id)}
                                className="inline-flex cursor-pointer items-center rounded-lg bg-muted px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                Mark read
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSelectNotification(item)}
                                className="inline-flex cursor-pointer items-center rounded-lg bg-foreground px-3.5 py-1.5 text-xs font-medium text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                {presented.actionLabel ?? "Review"}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* Subtle footer with Mark all read when unread items exist */}
            {unreadCount > 0 && (
              <div className="flex items-center justify-between border-t border-border/60 bg-muted/20 px-5 py-2.5">
                <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                  {unreadCount} unread
                </span>
                <button
                  type="button"
                  disabled={isMarkingAllRead}
                  onClick={() => markAllAsRead()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <CheckCheck className="size-3.5" aria-hidden="true" />
                  Mark all read
                </button>
              </div>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
