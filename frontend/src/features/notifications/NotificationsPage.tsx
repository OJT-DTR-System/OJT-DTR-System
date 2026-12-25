import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { BellOff, CheckCheck, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/app/providers/AuthProvider";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { presentNotification } from "@/features/notifications/notificationPresenter";
import {
  formatRelativeTime,
  renderCategoryIcon,
  renderCornerBadge,
} from "@/features/notifications/notificationVisuals";
import { NOTIFICATIONS_QUERY_KEY } from "@/features/notifications/useNotifications";
import {
  type AppNotification,
  notificationsApi,
} from "@/lib/api/endpoints/notifications";
import { cn } from "@/lib/utils";

type FilterTab = "all" | "unread";

const PER_PAGE = 15;

/* Modern single-row inbox page for paginated notification history (accessed via dropdown View all) */
export function NotificationsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [filterTab, setFilterTab] = useState<FilterTab>("all");
  const [page, setPage] = useState(1);

  const role = user?.role ?? "intern";

  const query = useQuery({
    queryKey: [...NOTIFICATIONS_QUERY_KEY, role, "page", { page, filterTab }],
    queryFn: () =>
      notificationsApi.listPaginated(role, {
        page,
        perPage: PER_PAGE,
        filter: filterTab,
      }),
    enabled: Boolean(user),
    placeholderData: keepPreviousData,
  });

  const markAsReadMutation = useMutation({
    mutationFn: (notificationId: string) =>
      notificationsApi.markAsRead(role, notificationId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_QUERY_KEY });
    },
  });

  const markAllAsReadMutation = useMutation({
    mutationFn: () => notificationsApi.markAllAsRead(role),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_QUERY_KEY });
    },
  });

  if (!user) return null;

  const unreadCount = query.data?.unread_count ?? 0;
  const items = query.data?.data ?? [];
  const meta = query.data?.meta;

  function handleTabChange(nextTab: FilterTab) {
    setFilterTab(nextTab);
    setPage(1);
  }

  function handleSelectNotification(item: AppNotification) {
    if (item.read_at === null) {
      markAsReadMutation.mutate(item.id);
    }
    const presented = presentNotification(item, role);
    void navigate(presented.route);
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Notifications"
        description="Review your recent alerts and activity updates."
        actions={
          unreadCount > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={markAllAsReadMutation.isPending}
              onClick={() => markAllAsReadMutation.mutate()}
              className="cursor-pointer disabled:cursor-not-allowed"
            >
              <CheckCheck className="mr-1.5 size-3.5" aria-hidden="true" />
              Mark all read
            </Button>
          ) : undefined
        }
      />

      <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-surface">
        {/* Compact inbox toolbar: segmented All | Unread toggle on left, count summary on right */}
        <div className="flex items-center justify-between gap-3 border-b border-border/60 bg-muted/20 px-4 py-2.5">
          <div
            role="tablist"
            aria-label="Filter notifications"
            className="inline-flex items-center rounded-lg bg-muted p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filterTab === "all"}
              onClick={() => handleTabChange("all")}
              className={cn(
                "cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                filterTab === "all"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              All
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filterTab === "unread"}
              onClick={() => handleTabChange("unread")}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                filterTab === "unread"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span>Unread</span>
              {unreadCount > 0 && (
                <span
                  aria-hidden="true"
                  className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500/15 px-1 text-[10px] font-semibold text-emerald-700 tabular-nums"
                >
                  {unreadCount}
                </span>
              )}
            </button>
          </div>

          <span className="text-xs text-muted-foreground tabular-nums">
            {meta
              ? `${meta.total} ${meta.total === 1 ? "notification" : "notifications"}`
              : `${unreadCount} unread`}
          </span>
        </div>

        {query.isLoading ? (
          <div className="divide-y divide-border/60">
            {Array.from({ length: 6 }).map((_, index) => (
              <div
                key={index}
                className="flex items-center gap-3 px-4 py-3"
              >
                <div className="w-2 shrink-0" />
                <div className="size-8 shrink-0 animate-pulse rounded-full bg-muted" />
                <div className="flex flex-1 items-center gap-2">
                  <div className="h-3 w-28 animate-pulse rounded bg-muted" />
                  <div className="h-3 w-48 animate-pulse rounded bg-muted" />
                </div>
                <div className="h-3 w-12 shrink-0 animate-pulse rounded bg-muted" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <span
              aria-hidden="true"
              className="inline-flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground"
            >
              <BellOff className="size-4" />
            </span>
            <p className="mt-3 text-sm font-medium text-foreground">
              {filterTab === "unread"
                ? "No unread notifications"
                : "No notifications yet"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {filterTab === "unread"
                ? "You're all caught up."
                : "Alerts and updates will appear here."}
            </p>
          </div>
        ) : (
          <ul
            aria-label="All notifications"
            className="divide-y divide-border/60"
          >
            {items.map((item) => {
              const isUnread = item.read_at === null;
              const presented = presentNotification(item, role);
              const categoryIcon = renderCategoryIcon(presented.iconKind);
              const cornerBadge = renderCornerBadge(presented.statusBadge);

              return (
                <li
                  key={item.id}
                  className={cn(
                    "group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/40",
                    isUnread ? "bg-card" : "bg-card/60 opacity-70 hover:opacity-100",
                  )}
                >
                  {/* Col 1: Fixed-width unread dot column for crisp vertical alignment */}
                  <div className="flex w-2 shrink-0 justify-center">
                    {isUnread && (
                      <span
                        aria-label="Unread"
                        className="size-2 rounded-full bg-emerald-500"
                      />
                    )}
                  </div>

                  {/* Col 2: Compact icon circle with mini corner status badge */}
                  <div
                    aria-hidden="true"
                    className={cn(
                      "relative inline-flex size-8 shrink-0 items-center justify-center rounded-full",
                      categoryIcon.wrap,
                    )}
                  >
                    {categoryIcon.icon}
                    <span
                      className={cn(
                        "absolute -right-0.5 -bottom-0.5 inline-flex size-3.5 items-center justify-center rounded-full ring-2 ring-card",
                        cornerBadge.cls,
                      )}
                    >
                      {cornerBadge.icon}
                    </span>
                  </div>

                  {/* Col 3: Single-row clickable summary (actor + action target + truncated preview) */}
                  <button
                    type="button"
                    onClick={() => handleSelectNotification(item)}
                    className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5 text-left focus-visible:outline-none focus-visible:underline sm:flex-row sm:items-center sm:gap-2"
                  >
                    <span className="shrink-0 text-[13px] font-semibold text-foreground">
                      {presented.actor}
                    </span>
                    <span className="shrink-0 text-xs text-foreground/75">
                      {presented.actionPrefix}{" "}
                      <span className="font-medium text-foreground">
                        {presented.actionTarget}
                      </span>
                    </span>
                    {presented.preview && (
                      <>
                        <span
                          aria-hidden="true"
                          className="hidden text-muted-foreground/50 sm:inline"
                        >
                          ·
                        </span>
                        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                          {presented.preview}
                        </span>
                      </>
                    )}
                  </button>

                  {/* Col 4: Right-aligned inline actions + timestamp on the same row */}
                  <div className="flex shrink-0 items-center gap-2">
                    {isUnread && presented.actionable ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => markAsReadMutation.mutate(item.id)}
                          className="inline-flex cursor-pointer items-center rounded-md bg-muted px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          Mark read
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectNotification(item)}
                          className="inline-flex cursor-pointer items-center rounded-md bg-foreground px-2.5 py-1 text-[11px] font-medium text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {presented.actionLabel ?? "Review"}
                        </button>
                      </div>
                    ) : isUnread ? (
                      <button
                        type="button"
                        onClick={() => markAsReadMutation.mutate(item.id)}
                        className="cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover:opacity-100"
                      >
                        Mark read
                      </button>
                    ) : null}

                    <span className="w-16 text-right text-[11px] text-muted-foreground tabular-nums">
                      {formatRelativeTime(item.created_at)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Pagination footer when multiple pages exist */}
        {meta && meta.last_page > 1 && (
          <div className="flex items-center justify-between border-t border-border/60 bg-muted/20 px-4 py-2.5">
            <span className="text-xs text-muted-foreground tabular-nums">
              Page {meta.current_page} of {meta.last_page} ({meta.total} total)
            </span>

            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={meta.current_page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-7 cursor-pointer px-2.5 text-xs disabled:cursor-not-allowed"
              >
                <ChevronLeft className="mr-1 size-3.5" aria-hidden="true" />
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={meta.current_page >= meta.last_page}
                onClick={() => setPage((p) => Math.min(meta.last_page, p + 1))}
                className="h-7 cursor-pointer px-2.5 text-xs disabled:cursor-not-allowed"
              >
                Next
                <ChevronRight className="ml-1 size-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
