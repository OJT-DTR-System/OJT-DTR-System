import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  GraduationCap,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "@/app/providers/AuthProvider";
import { StatusBadge } from "@/components/common/StatusBadge";
import { PageHeader } from "@/components/layout/PageHeader";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { dashboardApi } from "@/lib/api/endpoints/dashboard";
import { cn } from "@/lib/utils";
import type { User } from "@/types/auth";

/* Module-scoped formatters anchored to Asia/Manila */
const TODAY_MANILA_FORMATTER = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
});

const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  month: "short",
  day: "numeric",
});

const ACTIVITY_TIME_FORMATTER = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function getTodayManilaLabel(): string {
  return TODAY_MANILA_FORMATTER.format(new Date());
}

function formatShortDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00+08:00`);
  return Number.isNaN(parsed.getTime())
    ? isoDate
    : SHORT_DATE_FORMATTER.format(parsed);
}

function formatActivityTimestamp(isoTimestamp: string | null): string {
  if (!isoTimestamp) return "—";
  const parsed = new Date(isoTimestamp);
  return Number.isNaN(parsed.getTime())
    ? isoTimestamp
    : ACTIVITY_TIME_FORMATTER.format(parsed);
}

/* Convert dot-notation audit action keys into readable titles */
function formatAuditAction(action: string): string {
  return action
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatFullName(user: User): string {
  const profile = user.intern_profile;
  if (!profile) return user.name;
  const middle = profile.middle_name ? ` ${profile.middle_name}` : "";
  return `${profile.last_name}, ${profile.first_name}${middle}`;
}

function formatShortName(user: User): string {
  const profile = user.intern_profile;
  if (!profile) return user.name;
  return `${profile.last_name}, ${profile.first_name}`;
}

function getInitials(user: User): string {
  const profile = user.intern_profile;
  if (profile) {
    return `${profile.first_name[0] ?? ""}${profile.last_name[0] ?? ""}`.toUpperCase();
  }
  const parts = user.name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "IN";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

type MetricTone = "amber" | "navy" | "emerald" | "violet";

const METRIC_TONES: Record<
  MetricTone,
  {
    card: string;
    well: string;
    dot: string;
    label: string;
    value: string;
    watermark: string;
    badge: string;
    footer: string;
    meta: string;
    arrowChip: string;
    progressTrack: string;
    progressIndicator: string;
  }
> = {
  amber: {
    card: "border-amber-300/80 hover:border-amber-400",
    well: "bg-gradient-to-br from-amber-100/95 via-amber-50/85 to-orange-100/55",
    dot: "bg-amber-500",
    label: "text-amber-900/90",
    value: "text-amber-950",
    watermark: "text-amber-500/[0.15] group-hover:text-amber-500/[0.22]",
    badge: "border-amber-300/80 bg-white/85 text-amber-800",
    footer: "border-amber-200/80 bg-card",
    meta: "text-amber-900/80",
    arrowChip:
      "bg-amber-100 text-amber-800 group-hover:bg-amber-500 group-hover:text-white",
    progressTrack: "[&_[data-slot=progress-track]]:bg-amber-500/20",
    progressIndicator: "bg-amber-500",
  },
  navy: {
    card: "border-primary/35 hover:border-primary/55",
    well: "bg-gradient-to-br from-[#0044B8] via-[#003DA5] to-[#132966]",
    dot: "bg-[#FCD116]",
    label: "text-blue-100/95",
    value: "text-white",
    watermark: "text-white/[0.12] group-hover:text-white/[0.18]",
    badge: "border-white/25 bg-white/15 text-white",
    footer: "border-border/80 bg-card",
    meta: "text-muted-foreground",
    arrowChip:
      "bg-primary/12 text-primary group-hover:bg-primary group-hover:text-primary-foreground",
    progressTrack: "[&_[data-slot=progress-track]]:bg-primary/20",
    progressIndicator: "bg-primary",
  },
  emerald: {
    card: "border-emerald-300/75 hover:border-emerald-400",
    well: "bg-gradient-to-br from-emerald-100/90 via-emerald-50/80 to-teal-100/50",
    dot: "bg-emerald-600",
    label: "text-emerald-900/90",
    value: "text-emerald-950",
    watermark: "text-emerald-600/[0.14] group-hover:text-emerald-600/[0.20]",
    badge: "border-emerald-300/80 bg-white/85 text-emerald-800",
    footer: "border-emerald-200/75 bg-card",
    meta: "text-muted-foreground",
    arrowChip:
      "bg-emerald-100 text-emerald-800 group-hover:bg-emerald-600 group-hover:text-white",
    progressTrack: "[&_[data-slot=progress-track]]:bg-emerald-500/20",
    progressIndicator: "bg-emerald-600",
  },
  violet: {
    card: "border-violet-300/75 hover:border-violet-400",
    well: "bg-gradient-to-br from-violet-100/90 via-indigo-50/80 to-sky-100/50",
    dot: "bg-violet-600",
    label: "text-violet-900/90",
    value: "text-violet-950",
    watermark: "text-violet-600/[0.14] group-hover:text-violet-600/[0.20]",
    badge: "border-violet-300/80 bg-white/85 text-violet-800",
    footer: "border-violet-200/75 bg-card",
    meta: "text-muted-foreground",
    arrowChip:
      "bg-violet-100 text-violet-800 group-hover:bg-violet-600 group-hover:text-white",
    progressTrack: "[&_[data-slot=progress-track]]:bg-violet-500/20",
    progressIndicator: "bg-violet-600",
  },
};

const SCANNER_STATUS_STYLES = {
  active: {
    label: "Scanner Active",
    dot: "bg-emerald-500",
    badge: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  pending: {
    label: "Pending Activation",
    dot: "bg-amber-500",
    badge: "border-amber-200 bg-amber-50 text-amber-800",
  },
  inactive: {
    label: "Scanner Inactive",
    dot: "bg-slate-400",
    badge: "border-border bg-card text-muted-foreground",
  },
} as const;

interface MetricCardProps {
  label: string;
  value: number | undefined;
  isLoading: boolean;
  to: string;
  meta: string;
  badgeText?: string;
  icon: LucideIcon;
  tone: MetricTone;
  progressPercent?: number;
}

function MetricCard({
  label,
  value,
  isLoading,
  to,
  meta,
  badgeText,
  icon: Icon,
  tone,
  progressPercent,
}: MetricCardProps) {
  const styles = METRIC_TONES[tone];

  return (
    <Link
      to={to}
      className="group block cursor-pointer rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <Card
        className={cn(
          "h-full gap-0 overflow-hidden bg-transparent py-0 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:shadow-md",
          styles.card,
        )}
      >
        <div
          className={cn(
            "relative flex flex-1 flex-col justify-between overflow-hidden px-4 pt-4 pb-3.5",
            styles.well,
          )}
        >
          <Icon
            aria-hidden="true"
            strokeWidth={1.5}
            className={cn(
              "pointer-events-none absolute -right-2 -bottom-2.5 size-18 -rotate-12 transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6",
              styles.watermark,
            )}
          />

          <div className="relative flex items-center justify-between gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 text-xs font-semibold tracking-tight",
                styles.label,
              )}
            >
              <span
                aria-hidden="true"
                className={cn("size-1.5 shrink-0 rounded-full", styles.dot)}
              />
              {label}
            </span>

            {badgeText && (
              <Badge
                variant="outline"
                className={cn(
                  "px-1.5 py-0 text-[10px] font-semibold tabular-nums backdrop-blur-xs",
                  styles.badge,
                )}
              >
                {badgeText}
              </Badge>
            )}
          </div>

          <div className="relative mt-3 flex items-end justify-between gap-2">
            {isLoading ? (
              <Skeleton
                className={cn("h-8 w-14", tone === "navy" && "bg-white/20")}
              />
            ) : (
              <span
                className={cn(
                  "text-[30px] leading-none font-bold tracking-tight tabular-nums",
                  styles.value,
                )}
              >
                {value ?? "—"}
              </span>
            )}
          </div>
        </div>

        <div className={cn("space-y-1.5 border-t px-4 py-2.5", styles.footer)}>
          {progressPercent !== undefined && (
            <Progress
              value={Math.min(100, Math.max(0, progressPercent))}
              aria-label={`${label} progress`}
              className={cn(
                "[&_[data-slot=progress-track]]:h-1",
                styles.progressTrack,
              )}
              indicatorClassName={styles.progressIndicator}
            />
          )}
          <div className="flex items-center justify-between gap-2">
            <span
              className={cn("truncate text-[11px] font-medium", styles.meta)}
            >
              {meta}
            </span>
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex size-5 shrink-0 items-center justify-center rounded-full transition-colors duration-150",
                styles.arrowChip,
              )}
            >
              <ArrowUpRight className="size-3 transition-transform duration-150 group-hover:translate-x-px group-hover:-translate-y-px" />
            </span>
          </div>
        </div>
      </Card>
    </Link>
  );
}

export function AdminDashboardPage() {
  const { user } = useAuth();

  const dashboardQuery = useQuery({
    queryKey: ["admin", "dashboard"],
    queryFn: () => dashboardApi.getAdminDashboard(),
  });

  const data = dashboardQuery.data;
  const summary = data?.summary;
  const upcomingHolidays = data?.upcoming_holidays ?? [];
  const recentActivity = data?.recent_activity ?? [];
  const pendingList = data?.pending_registrations ?? [];
  const scannerKey = data?.scanner_status?.status ?? "inactive";
  const scannerMeta = SCANNER_STATUS_STYLES[scannerKey];

  const isLoading = dashboardQuery.isPending;
  const hasPending = (summary?.pending_approvals ?? 0) > 0;

  const approvedPercent =
    summary && summary.total_interns > 0
      ? Math.round((summary.approved_interns / summary.total_interns) * 100)
      : undefined;
  const ongoingPercent =
    summary && summary.total_interns > 0
      ? Math.round((summary.ongoing_interns / summary.total_interns) * 100)
      : undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Hi ${user?.name ?? "Admin"}`}
        description="Overview of intern registrations, upcoming holidays, and recent activity."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/admin/scanner"
              className={cn(
                "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                scannerMeta.badge,
              )}
            >
              <span
                aria-hidden="true"
                className={cn("size-2 rounded-full", scannerMeta.dot)}
              />
              <span>{scannerMeta.label}</span>
            </Link>
            <Badge
              variant="outline"
              className="h-7 gap-1.5 rounded-lg bg-card px-2.5 text-xs font-medium text-muted-foreground"
            >
              <CalendarDays
                className="size-3.5 text-primary"
                aria-hidden="true"
              />
              <span>{getTodayManilaLabel()}</span>
            </Badge>
          </div>
        }
      />

      {/* Four top-level intern summary cards */}
      <section
        aria-label="Summary metrics"
        className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4"
      >
        <MetricCard
          label="Total Interns"
          value={summary?.total_interns}
          isLoading={isLoading}
          to="/admin/interns"
          meta="All approved & active records"
          icon={Users}
          tone="navy"
        />
        <MetricCard
          label="Pending Approvals"
          value={summary?.pending_approvals}
          isLoading={isLoading}
          to="/admin/registrations"
          meta={hasPending ? "Awaiting admin review" : "Queue is clear"}
          badgeText={hasPending ? "Action" : "Clear"}
          icon={Clock}
          tone={hasPending ? "amber" : "emerald"}
        />
        <MetricCard
          label="Approved Interns"
          value={summary?.approved_interns}
          isLoading={isLoading}
          to="/admin/interns"
          meta={
            approvedPercent !== undefined
              ? `${approvedPercent}% active accounts`
              : "Enabled to sign in"
          }
          badgeText={
            approvedPercent !== undefined ? `${approvedPercent}%` : undefined
          }
          icon={ShieldCheck}
          tone="emerald"
        />
        <MetricCard
          label="Ongoing Interns"
          value={summary?.ongoing_interns}
          isLoading={isLoading}
          to="/admin/interns"
          meta={
            summary
              ? `${summary.completed_interns} completed OJT`
              : "Currently rendering hours"
          }
          badgeText={
            ongoingPercent !== undefined ? `${ongoingPercent}%` : undefined
          }
          icon={GraduationCap}
          tone="violet"
          progressPercent={ongoingPercent}
        />
      </section>

      {/* Main dashboard split: Recent Activity (8) + Pending Registrations & Upcoming Holidays (4) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Recent Activity (Audit Log) */}
        <Card
          size="sm"
          className="gap-0 border-border/80 py-0 data-[size=sm]:gap-0 data-[size=sm]:py-0 lg:col-span-8"
        >
          <CardHeader className="border-b border-border/70 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-primary/15">
                <Activity className="size-3.5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <CardTitle className="text-[13px] leading-tight">
                  Recent Activity
                </CardTitle>
                <CardDescription className="mt-0.5 text-[11px] leading-tight">
                  Latest administrative actions recorded in the audit trail.
                </CardDescription>
              </div>
            </div>
            <CardAction>
              <Link
                to="/admin/audit-logs"
                aria-label="View full audit trail"
                className={cn(
                  buttonVariants({ variant: "outline", size: "icon-sm" }),
                  "size-8 cursor-pointer rounded-md",
                )}
              >
                <ArrowUpRight
                  className="size-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
              </Link>
            </CardAction>
          </CardHeader>

          <CardContent className="flex-1 px-0">
            {isLoading ? (
              <div className="divide-y divide-border/60">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div
                    key={`act-skel-${idx}`}
                    className="flex items-center justify-between px-4 py-2.5"
                  >
                    <div className="space-y-1.5">
                      <Skeleton className="h-3 w-36" />
                      <Skeleton className="h-2.5 w-48" />
                    </div>
                    <Skeleton className="h-3 w-20" />
                  </div>
                ))}
              </div>
            ) : recentActivity.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-5 py-8 text-center">
                <div className="flex size-9 items-center justify-center rounded-full bg-muted text-muted-foreground ring-1 ring-border/70">
                  <Activity className="size-4" aria-hidden="true" />
                </div>
                <p className="mt-2.5 text-xs font-medium text-foreground">
                  No recent activity yet
                </p>
                <p className="mt-0.5 max-w-xs text-[11px] text-muted-foreground">
                  Approvals, corrections, and schedule updates will appear here.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border/60">
                {recentActivity.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start justify-between gap-3 px-4 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-foreground">
                        {formatAuditAction(log.action)}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {log.actor?.name ?? "System"}
                        {log.reason ? ` · ${log.reason}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 whitespace-nowrap text-[11px] text-muted-foreground tabular-nums">
                      {formatActivityTimestamp(log.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>

          {!isLoading && recentActivity.length > 0 && (
            <CardFooter className="justify-between border-t border-border/60 bg-muted/20 px-4 py-2 text-[11px] text-muted-foreground">
              <span className="tabular-nums">
                Showing {recentActivity.length} latest entries
              </span>
              <Link
                to="/admin/audit-logs"
                className="-mr-1.5 inline-flex cursor-pointer items-center gap-0.5 rounded-md px-1.5 py-1 font-medium text-foreground/80 transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>See all</span>
                <ChevronRight className="size-3" aria-hidden="true" />
              </Link>
            </CardFooter>
          )}
        </Card>

        {/* Right column: Pending Registrations + Upcoming Holidays */}
        <div className="space-y-4 lg:col-span-4">
          {/* Pending registrations queue card */}
          <Card
            size="sm"
            className={cn(
              "gap-0 py-0 data-[size=sm]:gap-0 data-[size=sm]:py-0",
              hasPending ? "border-amber-200/80" : "border-border/80",
            )}
          >
            <CardHeader
              className={cn(
                "border-b px-4 py-3",
                hasPending
                  ? "border-amber-200/70 bg-amber-50/35"
                  : "border-border/70",
              )}
            >
              <div className="flex items-center gap-2.5">
                <div
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-lg ring-1",
                    hasPending
                      ? "bg-amber-500/12 text-amber-700 ring-amber-500/20"
                      : "bg-emerald-500/10 text-emerald-700 ring-emerald-500/20",
                  )}
                >
                  <UserCheck className="size-3.5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <CardTitle className="flex items-center gap-1.5 text-[13px] leading-tight">
                    <span>Pending Registrations</span>
                    {summary && (
                      <Badge
                        variant={hasPending ? "outline" : "secondary"}
                        className={cn(
                          "h-4 rounded-md px-1.5 py-0 text-[10px] font-semibold tabular-nums",
                          hasPending &&
                            "border-amber-300/80 bg-amber-100/80 text-amber-800",
                        )}
                      >
                        {summary.pending_approvals}
                      </Badge>
                    )}
                  </CardTitle>
                  <CardDescription className="mt-0.5 text-[11px] leading-tight">
                    Intern applications awaiting approval.
                  </CardDescription>
                </div>
              </div>
              <CardAction>
                <Link
                  to="/admin/registrations"
                  aria-label="Review pending registrations"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "icon-sm" }),
                    "size-8 cursor-pointer rounded-md bg-card",
                  )}
                >
                  <ArrowUpRight
                    className="size-3.5 text-muted-foreground"
                    aria-hidden="true"
                  />
                </Link>
              </CardAction>
            </CardHeader>

            <CardContent className="px-0">
              {isLoading ? (
                <div className="divide-y divide-border/60">
                  {Array.from({ length: 3 }).map((_, idx) => (
                    <div
                      key={`pending-skel-${idx}`}
                      className="flex items-center justify-between px-4 py-2.5"
                    >
                      <div className="flex items-center gap-2.5">
                        <Skeleton className="size-7 rounded-full" />
                        <div className="space-y-1.5">
                          <Skeleton className="h-3 w-28" />
                          <Skeleton className="h-2.5 w-36" />
                        </div>
                      </div>
                      <Skeleton className="h-5 w-14 rounded-full" />
                    </div>
                  ))}
                </div>
              ) : pendingList.length === 0 ? (
                <div className="flex items-center gap-2.5 px-4 py-4 text-xs text-muted-foreground">
                  <CheckCircle2
                    className="size-4 shrink-0 text-emerald-600"
                    aria-hidden="true"
                  />
                  <span>All submitted intern applications have been reviewed.</span>
                </div>
              ) : (
                <div className="divide-y divide-border/60">
                  {pendingList.map((applicant) => {
                    const fullName = formatFullName(applicant);
                    const schoolLabel =
                      applicant.intern_profile?.school ?? applicant.email;

                    return (
                      <Link
                        key={applicant.id}
                        to="/admin/registrations"
                        className="group/item flex cursor-pointer items-center justify-between gap-2.5 px-4 py-2.5 transition-colors hover:bg-amber-50/40"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Avatar size="sm" className="ring-1 ring-amber-200/80">
                            <AvatarFallback className="bg-amber-100/80 text-[10px] font-semibold text-amber-800">
                              {getInitials(applicant)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <p
                              title={fullName}
                              className="truncate text-xs font-medium text-foreground group-hover/item:text-amber-900"
                            >
                              {formatShortName(applicant)}
                            </p>
                            <p
                              title={schoolLabel}
                              className="truncate text-[11px] text-muted-foreground"
                            >
                              {schoolLabel}
                            </p>
                          </div>
                        </div>
                        <StatusBadge
                          status={applicant.account_status}
                          className="shrink-0 text-[11px]"
                        />
                      </Link>
                    );
                  })}
                </div>
              )}
            </CardContent>

            {!isLoading && pendingList.length > 0 && (
              <CardFooter className="justify-between border-t border-border/60 bg-muted/20 px-4 py-2 text-[11px] text-muted-foreground">
                <span className="tabular-nums">
                  Showing {pendingList.length} of{" "}
                  {summary?.pending_approvals ?? pendingList.length} pending
                </span>
                <Link
                  to="/admin/registrations"
                  className="-mr-1.5 inline-flex cursor-pointer items-center gap-0.5 rounded-md px-1.5 py-1 font-medium text-amber-800 transition-colors hover:text-amber-950"
                >
                  <span>Open queue</span>
                  <ChevronRight className="size-3" aria-hidden="true" />
                </Link>
              </CardFooter>
            )}
          </Card>

          {/* Upcoming confirmed holidays card */}
          <Card
            size="sm"
            className="gap-0 border-border/80 py-0 data-[size=sm]:gap-0 data-[size=sm]:py-0"
          >
            <CardHeader className="border-b border-border/70 px-4 py-3">
              <div className="flex items-center gap-2.5">
                <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#CE1126]/10 text-[#CE1126] ring-1 ring-[#CE1126]/20">
                  <Sparkles className="size-3.5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <CardTitle className="text-[13px] leading-tight">
                    Upcoming Holidays
                  </CardTitle>
                  <CardDescription className="mt-0.5 text-[11px] leading-tight">
                    Confirmed holidays on the DTR calendar.
                  </CardDescription>
                </div>
              </div>
              <CardAction>
                <Link
                  to="/admin/holidays"
                  aria-label="Manage holidays"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "icon-sm" }),
                    "size-8 cursor-pointer rounded-md",
                  )}
                >
                  <ArrowUpRight
                    className="size-3.5 text-muted-foreground"
                    aria-hidden="true"
                  />
                </Link>
              </CardAction>
            </CardHeader>

            <CardContent className="px-0">
              {isLoading ? (
                <div className="space-y-2 p-4">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : upcomingHolidays.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-muted-foreground">
                  No upcoming confirmed holidays.
                </p>
              ) : (
                <div className="divide-y divide-border/60">
                  {upcomingHolidays.map((holiday) => (
                    <div
                      key={holiday.id}
                      className="flex items-center justify-between gap-3 px-4 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-foreground">
                          {holiday.name}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {holiday.type_label}
                        </p>
                      </div>
                      <Badge
                        variant="outline"
                        className="shrink-0 border-[#CE1126]/30 bg-red-50 px-2 py-0.5 text-[11px] font-medium text-[#CE1126] tabular-nums"
                      >
                        {formatShortDate(holiday.holiday_date)}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
