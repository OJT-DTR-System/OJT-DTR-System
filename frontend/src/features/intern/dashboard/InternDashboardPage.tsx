import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Hourglass,
  QrCode,
  RefreshCw,
  Target,
  X,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/app/providers/AuthProvider";
import {
  ARRANGEMENT_LABELS,
  DtrStatusBadge,
  DtrTable,
  LateBadge,
} from "@/components/attendance/DtrTable";
import { EmptyState } from "@/components/common/EmptyState";
import { StatusBadge } from "@/components/common/StatusBadge";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { dashboardApi } from "@/lib/api/endpoints/dashboard";
import { ApiError } from "@/lib/api/errors";
import { formatDurationMinutes, formatManilaDate } from "@/lib/date/manila";
import { cn } from "@/lib/utils";
import type { DtrScanSlot, OjtProgressSummary } from "@/types/attendance";

const PROGRESS_MILESTONES = [25, 50, 75, 100] as const;

type HighlightedSegment = "completed" | "remaining" | "required" | null;

/* Flat Civic Ledger OJT progress card with DSWD token colors, accessible milestones, and responsive metric footer */
function OjtProgressCard({
  progress,
  startDate,
  expectedEndDate,
}: {
  progress: OjtProgressSummary;
  startDate: string | null;
  expectedEndDate: string | null;
}) {
  const [selectedMilestone, setSelectedMilestone] = useState<number | null>(
    null,
  );
  const [hoveredSegment, setHoveredSegment] =
    useState<HighlightedSegment>(null);

  const clampedPercent = Math.min(100, Math.max(0, progress.progress_percent));
  const isCompleted =
    progress.ojt_status === "completed" || clampedPercent >= 100;
  const hasRequiredHours = progress.required_minutes > 0;

  const milestoneMinutes =
    selectedMilestone !== null && hasRequiredHours
      ? Math.round((progress.required_minutes * selectedMilestone) / 100)
      : null;
  const milestoneDeltaMinutes =
    milestoneMinutes !== null
      ? milestoneMinutes - progress.completed_minutes
      : null;

  const requiredDuration = formatDurationMinutes(progress.required_minutes);
  const remainingDuration = formatDurationMinutes(progress.remaining_minutes);
  const completedDuration = formatDurationMinutes(progress.completed_minutes);

  return (
    <section
      aria-labelledby="ojt-progress-heading"
      className={cn(
        "overflow-hidden rounded-xl border bg-card",
        isCompleted ? "border-emerald-300/90" : "border-border",
      )}
    >
      {/* Top progress summary body on flat Paper White surface */}
      <div className="p-4 sm:p-5">
        {/* Header row: title, status, OJT dates on left; live milestone readout + percentage on right */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="ojt-progress-heading"
                className="text-base font-semibold tracking-tight text-foreground"
              >
                OJT Progress
              </h2>
              <StatusBadge status={progress.ojt_status} />
            </div>
            {progress.completed_at ? (
              <p className="text-xs tabular-nums text-muted-foreground">
                Completed {formatManilaDate(progress.completed_at)}
              </p>
            ) : (
              startDate &&
              expectedEndDate && (
                <p className="text-xs tabular-nums text-muted-foreground">
                  {formatManilaDate(startDate)} –{" "}
                  {formatManilaDate(expectedEndDate)}
                </p>
              )
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div aria-live="polite" aria-atomic="true">
              {selectedMilestone !== null && milestoneMinutes !== null && (
                <button
                  type="button"
                  onClick={() => setSelectedMilestone(null)}
                  aria-label={`Clear ${selectedMilestone}% milestone target`}
                  className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-primary/30 bg-accent px-2.5 py-1 text-xs font-medium tabular-nums text-accent-foreground transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>{selectedMilestone}% target</span>
                  <span aria-hidden="true" className="text-primary/50">
                    ·
                  </span>
                  <span>
                    {milestoneDeltaMinutes !== null &&
                    milestoneDeltaMinutes <= 0
                      ? "Reached"
                      : `${formatDurationMinutes(milestoneDeltaMinutes ?? 0).short} left`}
                  </span>
                  <X className="size-3 shrink-0" aria-hidden="true" />
                </button>
              )}
            </div>
            <span className="text-2xl font-bold tabular-nums tracking-tight text-foreground">
              {progress.progress_percent.toFixed(1)}%
            </span>
          </div>
        </div>

        {/* Full-width GPU-composited progress track with 25/50/75% tick markers */}
        <div className="mt-4">
          <div
            role="progressbar"
            aria-label="Overall OJT completion progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Number(clampedPercent.toFixed(1))}
            className={cn(
              "relative h-3.5 w-full overflow-hidden rounded-full border border-border bg-muted shadow-inner transition-colors duration-150",
              hoveredSegment === "remaining" &&
                "border-amber-300 bg-amber-100/80",
              hoveredSegment === "required" && "border-primary/40 bg-accent/70",
            )}
          >
            {/* Filled progress bar animated via transform: scaleX for compositor-only frames */}
            <div
              style={{ transform: `scaleX(${clampedPercent / 100})` }}
              className={cn(
                "h-full w-full origin-left rounded-full transition-[transform,opacity] duration-300 ease-out motion-reduce:transition-none",
                isCompleted
                  ? "bg-gradient-to-r from-[var(--status-success)] to-emerald-500"
                  : "bg-gradient-to-r from-primary to-primary/80",
                hoveredSegment === "remaining" && "opacity-55",
              )}
            />

            {/* Subtle vertical tick marks at 25%, 50%, 75% */}
            {PROGRESS_MILESTONES.slice(0, 3).map((mark) => (
              <span
                key={mark}
                aria-hidden="true"
                style={{ left: `${mark}%` }}
                className={cn(
                  "pointer-events-none absolute top-0 bottom-0 w-px -translate-x-1/2",
                  clampedPercent >= mark ? "bg-card/60" : "bg-border",
                )}
              />
            ))}
          </div>

          {/* Interactive milestone selector chips with WCAG AA touch target sizing */}
          {hasRequiredHours && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium tabular-nums text-muted-foreground">
                0%
              </span>
              <div
                role="group"
                aria-label="OJT progress milestones"
                className="flex flex-wrap items-center gap-2"
              >
                {PROGRESS_MILESTONES.map((mark) => {
                  const reached = clampedPercent >= mark;
                  const active = selectedMilestone === mark;

                  return (
                    <button
                      key={mark}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedMilestone(active ? null : mark)}
                      className={cn(
                        "inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium tabular-nums transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "border-primary bg-primary font-semibold text-primary-foreground"
                          : reached
                            ? "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100/80"
                            : "border-border bg-card text-foreground hover:bg-muted",
                      )}
                    >
                      {reached && (
                        <Check className="size-3 shrink-0" aria-hidden="true" />
                      )}
                      <span>{mark}%</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Responsive metric footer strip: Required → Remaining → Completed (aligned under top-right %) */}
      <dl className="grid grid-cols-1 divide-y divide-border/80 border-t border-border/80 bg-muted/35 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div
          onMouseEnter={() => setHoveredSegment("required")}
          onMouseLeave={() => setHoveredSegment(null)}
          className={cn(
            "flex items-center justify-between px-4 py-3 transition-colors sm:block sm:py-3",
            hoveredSegment === "required" && "bg-muted/80",
          )}
        >
          <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Target
              className="size-3.5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <span>Required</span>
          </dt>
          <dd
            aria-label={requiredDuration.accessible}
            className="text-sm font-semibold tabular-nums text-foreground sm:mt-0.5 sm:text-base"
          >
            {requiredDuration.short}
          </dd>
        </div>

        <div
          onMouseEnter={() => setHoveredSegment("remaining")}
          onMouseLeave={() => setHoveredSegment(null)}
          className={cn(
            "flex items-center justify-between px-4 py-3 transition-colors sm:block sm:py-3",
            hoveredSegment === "remaining" && "bg-amber-50/90",
          )}
        >
          <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Hourglass
              className="size-3.5 shrink-0 text-amber-600"
              aria-hidden="true"
            />
            <span>Remaining</span>
          </dt>
          <dd
            aria-label={remainingDuration.accessible}
            className="text-sm font-bold tabular-nums text-foreground sm:mt-0.5 sm:text-base"
          >
            {remainingDuration.short}
          </dd>
        </div>

        <div
          onMouseEnter={() => setHoveredSegment("completed")}
          onMouseLeave={() => setHoveredSegment(null)}
          className={cn(
            "flex items-center justify-between px-4 py-3 transition-colors sm:block sm:py-3",
            hoveredSegment === "completed" && "bg-accent/60",
          )}
        >
          <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <CheckCircle2
              className={cn(
                "size-3.5 shrink-0",
                isCompleted ? "text-emerald-600" : "text-primary",
              )}
              aria-hidden="true"
            />
            <span>Completed</span>
          </dt>
          <dd
            aria-label={completedDuration.accessible}
            className="text-sm font-bold tabular-nums text-foreground sm:mt-0.5 sm:text-base"
          >
            {completedDuration.short}
          </dd>
        </div>
      </dl>
    </section>
  );
}

/* State-tinted compact attendance slot tile for today's horizontal 4-slot strip */
function TodaySlotCell({
  label,
  slot,
  excluded,
}: {
  label: string;
  slot: DtrScanSlot | null;
  excluded: boolean;
}) {
  const isExcludedEmpty = excluded && !slot;
  const isLate = Boolean(slot?.is_late);
  const isLogged = Boolean(slot);

  const tileStyle = isExcludedEmpty
    ? "border-border bg-muted/70"
    : isLate
      ? "border-amber-300/90 bg-amber-50/80"
      : isLogged
        ? "border-emerald-200/95 bg-emerald-50/70"
        : "border-dashed border-border bg-muted/40";

  const labelStyle = isExcludedEmpty
    ? "text-muted-foreground"
    : isLate
      ? "text-amber-900"
      : isLogged
        ? "text-emerald-900"
        : "text-muted-foreground";

  const dotColor = isLate
    ? "bg-amber-600"
    : isLogged
      ? "bg-emerald-600"
      : "bg-muted-foreground/70";

  return (
    <div
      className={cn(
        "flex flex-col justify-between rounded-lg border px-3 py-2.5 transition-colors",
        tileStyle,
      )}
    >
      <div
        className={cn(
          "flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide",
          labelStyle,
        )}
      >
        {!excluded && (
          <span
            className={cn("size-1.5 shrink-0 rounded-full", dotColor)}
            aria-hidden="true"
          />
        )}
        <span>{label}</span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm font-bold tabular-nums">
        {isExcludedEmpty ? (
          <span className="text-xs font-medium text-muted-foreground">N/A</span>
        ) : slot ? (
          <>
            <span className={isLate ? "text-amber-950" : "text-emerald-950"}>
              {slot.credited_time ?? slot.recorded_time}
            </span>
            {slot.is_late && <LateBadge />}
            {slot.is_late_out_scan && (
              <span
                title={`Scanned late at ${slot.recorded_time}; counted until ${slot.credited_time ?? "12:00 PM"}`}
                className="inline-flex items-center rounded-full border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-amber-800"
              >
                Late Out
              </span>
            )}
          </>
        ) : (
          <span className="font-medium text-muted-foreground">—</span>
        )}
      </div>
    </div>
  );
}

/* Read-only intern dashboard displaying OJT hours progress, today's attendance, recent records, and activity */
export function InternDashboardPage() {
  const { user } = useAuth();
  const dashboardQuery = useQuery({
    queryKey: ["intern", "me", "dashboard"],
    queryFn: dashboardApi.getInternDashboard,
  });

  if (dashboardQuery.isPending) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading dashboard"
        className="space-y-4"
      >
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border/80 pb-3">
          <div className="space-y-1.5">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-72" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-10 w-36 rounded-md" />
            <Skeleton className="h-10 w-28 rounded-md" />
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="mt-4 h-2.5 w-full rounded-full" />
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <Skeleton className="h-4 w-44" />
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        </div>
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (dashboardQuery.isError || !dashboardQuery.data) {
    return (
      <div className="rounded-xl border border-border bg-card">
        <EmptyState
          icon={AlertCircle}
          tone="error"
          title="Unable to load your dashboard"
          description={
            dashboardQuery.error instanceof ApiError
              ? dashboardQuery.error.message
              : "Your OJT progress and attendance summary could not be loaded right now."
          }
          action={
            <Button
              variant="outline"
              size="sm"
              className="h-10 cursor-pointer px-4 disabled:cursor-not-allowed"
              onClick={() => void dashboardQuery.refetch()}
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Try again
            </Button>
          }
        />
      </div>
    );
  }

  const data = dashboardQuery.data;
  const missingPhoto = Boolean(user?.intern_profile && !user.intern_profile.photo_url);
  const { intern, progress, today, recent_records } = data;
  const todayExcludeAm = today.arrangement === "afternoon_only";
  const todayExcludePm = today.arrangement === "morning_only";
  const todayCreditedDuration = formatDurationMinutes(today.credited_minutes);

  return (
    <div className="space-y-4">
      <PageHeader
        className="pb-3"
        title="My OJT Dashboard"
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            {intern.intern_code && (
              <span className="rounded border border-primary/25 bg-accent px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-primary">
                {intern.intern_code}
              </span>
            )}
            <span className="text-foreground/90">{intern.school}</span>
            <span aria-hidden="true" className="text-muted-foreground/60">
              ·
            </span>
            <span className="text-muted-foreground">{intern.course}</span>
          </span>
        }
        actions={
          <>
            <Link
              to="/intern/dtr"
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <CalendarDays
                className="size-4 text-primary"
                aria-hidden="true"
              />
              Daily Time Record
            </Link>
            <Link
              to="/intern/profile"
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <QrCode className="size-4" aria-hidden="true" />
              My ID &amp; QR
            </Link>
          </>
        }
      />

      {/* Reminder banner when intern registered before photo upload was required */}
      {missingPhoto && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-950"
        >
          <div className="flex items-center gap-2.5">
            <Camera className="size-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span>
              Your ID photo is missing. Please upload your photo on your profile page to complete your ID card.
            </span>
          </div>
          <Link
            to="/intern/profile"
            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-amber-300 bg-white px-3 text-xs font-medium text-amber-950 transition-colors hover:bg-amber-100/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Upload Photo
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {/* Full-width interactive OJT Progress card */}
      <OjtProgressCard
        progress={progress}
        startDate={intern.start_date}
        expectedEndDate={intern.expected_end_date}
      />

      {/* Compact full-width Today's Attendance card with flat hairline framing and state-coded slot tiles */}
      <section
        aria-labelledby="today-attendance-heading"
        className="overflow-hidden rounded-xl border border-border bg-card"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 bg-muted/40 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent text-primary ring-1 ring-primary/15">
              <Clock className="size-3.5" aria-hidden="true" />
            </div>
            <h2
              id="today-attendance-heading"
              className="text-sm font-semibold text-foreground"
            >
              Today&apos;s Attendance
            </h2>
            <span className="text-xs font-medium tabular-nums text-muted-foreground">
              {formatManilaDate(today.work_date)}
            </span>
            <DtrStatusBadge status={today.display_status ?? today.status} />
            {today.arrangement !== "full_day" && (
              <span className="rounded-full border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-foreground">
                {ARRANGEMENT_LABELS[today.arrangement]}
              </span>
            )}
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-0.5 text-xs text-muted-foreground">
            <span>Credited today:</span>
            <span
              aria-label={todayCreditedDuration.accessible}
              className="font-bold tabular-nums text-foreground"
            >
              {todayCreditedDuration.short}
            </span>
          </div>
        </div>

        <div className="p-3.5 sm:p-4">
          {today.is_holiday && today.holiday_name && (
            <div className="mb-3 rounded-md border border-[color-mix(in_srgb,var(--status-holiday)_28%,transparent)] bg-[color-mix(in_srgb,var(--status-holiday)_7%,white)] px-3 py-2 text-xs text-[var(--status-holiday)]">
              Holiday:{" "}
              <span className="font-semibold">{today.holiday_name}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <TodaySlotCell
              label="AM IN"
              slot={today.morning_in}
              excluded={todayExcludeAm}
            />
            <TodaySlotCell
              label="AM OUT"
              slot={today.morning_out}
              excluded={todayExcludeAm}
            />
            <TodaySlotCell
              label="PM IN"
              slot={today.afternoon_in}
              excluded={todayExcludePm}
            />
            <TodaySlotCell
              label="PM OUT"
              slot={today.afternoon_out}
              excluded={todayExcludePm}
            />
          </div>
        </div>
      </section>

      {/* Full-width Latest Records table with link to full DTR */}
      <section
        aria-labelledby="latest-records-heading"
        className="overflow-hidden rounded-xl border border-border bg-card"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border/80 bg-muted/40 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent text-primary ring-1 ring-primary/15">
              <CalendarDays className="size-3.5" aria-hidden="true" />
            </div>
            <h2
              id="latest-records-heading"
              className="text-sm font-semibold text-foreground"
            >
              Latest Records
            </h2>
          </div>
          <Link
            to="/intern/dtr"
            className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9"
          >
            View full DTR
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
        <DtrTable
          records={recent_records}
          emptyTitle="No recent records"
          emptyDescription="Your daily attendance records will appear here once you start scanning in."
        />
      </section>
    </div>
  );
}
