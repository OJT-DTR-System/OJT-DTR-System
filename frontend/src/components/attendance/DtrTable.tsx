import {
  CalendarClock,
  ChevronDown,
  ChevronsUpDown,
  ChevronUp,
  FileEdit,
  Pencil,
} from "lucide-react";
import { EmptyState } from "@/components/common/EmptyState";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatDurationMinutes,
  formatManilaDate,
  formatManilaWeekday,
} from "@/lib/date/manila";
import { cn } from "@/lib/utils";
import type {
  AttendanceSessionType,
  DtrRecord,
  DtrScanSlot,
  TodayDisplayStatus,
} from "@/types/attendance";
import type { AttendanceArrangementType } from "@/types/schedule";

const DTR_STATUS_STYLES: Record<
  TodayDisplayStatus,
  { label: string; pill: string; dot: string }
> = {
  present: {
    label: "Present",
    pill: "bg-[color-mix(in_srgb,var(--status-success)_10%,var(--card))] text-[color-mix(in_srgb,var(--status-success)_75%,var(--dswd-navy))] border-[color-mix(in_srgb,var(--status-success)_28%,transparent)]",
    dot: "bg-[var(--status-success)]",
  },
  late: {
    label: "Late",
    pill: "bg-[color-mix(in_srgb,var(--status-warning)_12%,var(--card))] text-[color-mix(in_srgb,var(--status-warning)_52%,var(--dswd-navy))] border-[color-mix(in_srgb,var(--status-warning)_32%,transparent)]",
    dot: "bg-[var(--status-warning)]",
  },
  undertime: {
    label: "Undertime",
    pill: "bg-orange-500/12 text-orange-800 border-orange-500/30",
    dot: "bg-orange-500",
  },
  half_day: {
    label: "Half Day",
    pill: "bg-[color-mix(in_srgb,var(--status-info)_9%,var(--card))] text-[color-mix(in_srgb,var(--status-info)_80%,var(--dswd-navy))] border-[color-mix(in_srgb,var(--status-info)_26%,transparent)]",
    dot: "bg-[var(--status-info)]",
  },
  incomplete: {
    label: "Incomplete",
    pill: "bg-[color-mix(in_srgb,var(--status-warning)_12%,var(--card))] text-[color-mix(in_srgb,var(--status-warning)_48%,var(--dswd-navy))] border-[color-mix(in_srgb,var(--status-warning)_32%,transparent)]",
    dot: "bg-[color-mix(in_srgb,var(--status-warning)_82%,var(--status-danger))]",
  },
  absent: {
    label: "Absent",
    pill: "bg-[color-mix(in_srgb,var(--status-danger)_9%,var(--card))] text-[color-mix(in_srgb,var(--status-danger)_82%,var(--dswd-navy))] border-[color-mix(in_srgb,var(--status-danger)_28%,transparent)]",
    dot: "bg-[var(--status-danger)]",
  },
  excused: {
    label: "Excused",
    pill: "bg-sky-500/12 text-sky-800 border-sky-500/30",
    dot: "bg-sky-500",
  },
  holiday: {
    label: "Holiday",
    pill: "bg-[color-mix(in_srgb,var(--status-holiday)_8%,var(--card))] text-[color-mix(in_srgb,var(--status-holiday)_82%,var(--dswd-navy))] border-[color-mix(in_srgb,var(--status-holiday)_26%,transparent)]",
    dot: "bg-[var(--status-holiday)]",
  },
  in_progress: {
    label: "In Progress",
    pill: "bg-[color-mix(in_srgb,var(--status-info)_9%,var(--card))] text-[color-mix(in_srgb,var(--status-info)_80%,var(--dswd-navy))] border-[color-mix(in_srgb,var(--status-info)_26%,transparent)]",
    dot: "bg-[var(--status-info)]",
  },
  not_started: {
    label: "Not Started",
    pill: "bg-muted text-muted-foreground border-border",
    dot: "bg-muted-foreground/70",
  },
  non_working_day: {
    label: "Non-Working Day",
    pill: "bg-muted text-muted-foreground border-border",
    dot: "bg-muted-foreground/55",
  },
};

const METHOD_LABELS: Record<"manual" | "correction", string> = {
  manual: "Manual",
  correction: "Correction",
};

export const ARRANGEMENT_LABELS: Record<AttendanceArrangementType, string> = {
  full_day: "Full Day",
  morning_only: "Morning Only",
  afternoon_only: "Afternoon Only",
};

/* Shared compact Late indicator pill for DTR slots */
export function LateBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border border-[color-mix(in_srgb,var(--status-warning)_36%,transparent)] bg-[color-mix(in_srgb,var(--status-warning)_14%,var(--card))] px-1.5 py-0.5 text-xs font-semibold leading-none text-[color-mix(in_srgb,var(--status-warning)_48%,var(--dswd-navy))]",
        className,
      )}
    >
      Late
    </span>
  );
}

interface DtrStatusBadgeProps {
  status: TodayDisplayStatus;
  className?: string;
}

/* Static WCAG AA status pill with semantic dot indicator for DTR and today states */
export function DtrStatusBadge({ status, className }: DtrStatusBadgeProps) {
  const config = DTR_STATUS_STYLES[status];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium leading-4 whitespace-nowrap",
        config.pill,
        className,
      )}
    >
      <span
        className={cn("size-1.5 shrink-0 rounded-full", config.dot)}
        aria-hidden="true"
      />
      {config.label}
    </span>
  );
}

function isSlotExcluded(
  arrangement: AttendanceArrangementType,
  period: "am" | "pm",
): boolean {
  return (
    (arrangement === "morning_only" && period === "pm") ||
    (arrangement === "afternoon_only" && period === "am")
  );
}

/* Determine whether an intern can submit a correction request for a given DTR row */
function canRequestCorrectionForRecord(record: DtrRecord): boolean {
  const hasAnyScan = Boolean(
    record.morning_in ||
      record.morning_out ||
      record.afternoon_in ||
      record.afternoon_out,
  );
  if (hasAnyScan) {
    return true;
  }
  const effectiveStatus = record.display_status ?? record.status;
  return effectiveStatus !== "non_working_day" && effectiveStatus !== "holiday";
}

/* Render a single scan slot time, late indicator, N/A for excluded half-day, or dash */
function ScanSlotCell({
  slot,
  excluded,
  isPending = false,
  onClick,
  ariaLabel,
}: {
  slot: DtrScanSlot | null;
  excluded: boolean;
  isPending?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
}) {
  if (excluded && !slot) {
    return (
      <span className="text-xs text-muted-foreground" aria-label="Not required">
        N/A
      </span>
    );
  }

  const content = !slot ? (
    <>
      <span className="text-muted-foreground" aria-hidden="true">
        —
      </span>
      <span className="sr-only">No record</span>
    </>
  ) : (
    <span className="inline-flex flex-wrap items-center gap-1.5 tabular-nums text-foreground">
      <span className="whitespace-nowrap">{slot.recorded_time}</span>
      {slot.is_late && <LateBadge />}
      {slot.method !== "qr" && (
        <span className="inline-flex items-center rounded border border-border bg-muted px-1.5 py-0.5 text-xs font-medium leading-none text-foreground">
          {METHOD_LABELS[slot.method]}
        </span>
      )}
    </span>
  );

  if (!onClick) {
    return content;
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      title="Click to request a correction for this session"
      className="group inline-flex cursor-pointer flex-wrap items-center gap-1.5 rounded-md px-1.5 py-0.5 -mx-1.5 text-left transition-colors hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      {content}
      <Pencil
        className="size-3 shrink-0 text-primary opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
        aria-hidden="true"
      />
      {isPending && (
        <span className="inline-flex items-center rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-amber-800">
          Pending
        </span>
      )}
    </button>
  );
}

export type DtrSortKey = "work_date" | "credited_minutes" | "status";

interface DtrTableProps {
  records: DtrRecord[];
  isLoading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  skeletonRows?: number;
  sortKey?: DtrSortKey | null;
  sortDirection?: "asc" | "desc";
  onSort?: (key: DtrSortKey) => void;
  onSelectSlot?: (selection: {
    workDate: string;
    session: AttendanceSessionType;
    slot: DtrScanSlot | null;
    record: DtrRecord;
  }) => void;
  onRequestCorrection?: (record: DtrRecord) => void;
  pendingSlots?: Set<string>;
}

/* Responsive Daily Time Record view: semantic table on md+ screens, stacked cards on mobile */
export function DtrTable({
  records,
  isLoading = false,
  emptyTitle = "No attendance records found",
  emptyDescription = "Attendance records for the selected period will appear here once logged.",
  skeletonRows = 5,
  sortKey = null,
  sortDirection = "asc",
  onSort,
  onSelectSlot,
  onRequestCorrection,
  pendingSlots,
}: DtrTableProps) {
  if (isLoading) {
    return (
      <div aria-busy="true">
        <span role="status" className="sr-only">
          Loading attendance records...
        </span>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                <th className="px-4 py-2.5 font-medium">Date</th>
                <th className="px-3 py-2.5 font-medium">Morning Time-In</th>
                <th className="px-3 py-2.5 font-medium">Morning Time-Out</th>
                <th className="px-3 py-2.5 font-medium">Afternoon Time-In</th>
                <th className="px-3 py-2.5 font-medium">Afternoon Time-Out</th>
                <th className="py-2.5 pl-3 pr-6 text-right font-medium">
                  Hours
                </th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                {onRequestCorrection && (
                  <th className="px-4 py-2.5 text-right font-medium">Action</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {Array.from({ length: skeletonRows }).map((_, index) => (
                <tr key={index}>
                  <td className="px-4 py-3">
                    <Skeleton className="h-4 w-28" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-16" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-16" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-16" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-4 w-16" />
                  </td>
                  <td className="py-3 pl-3 pr-6">
                    <Skeleton className="ml-auto h-4 w-14" />
                  </td>
                  <td className="px-4 py-3">
                    <Skeleton className="h-5 w-20 rounded-full" />
                  </td>
                  {onRequestCorrection && (
                    <td className="px-4 py-3">
                      <Skeleton className="ml-auto h-7 w-24 rounded-md" />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="space-y-3 p-4 md:hidden" data-testid="dtr-mobile-cards">
          {Array.from({ length: Math.min(skeletonRows, 3) }).map((_, index) => (
            <div
              key={index}
              className="space-y-3 rounded-lg border border-border bg-card p-3.5"
            >
              <div className="flex items-center justify-between">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (records.length === 0) {
    return (
      <EmptyState
        icon={CalendarClock}
        title={emptyTitle}
        description={emptyDescription}
      />
    );
  }

  return (
    <div>
      {/* Desktop semantic table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-border bg-muted/40 text-muted-foreground">
              <th
                scope="col"
                aria-sort={
                  sortKey === "work_date"
                    ? sortDirection === "asc"
                      ? "ascending"
                      : "descending"
                    : undefined
                }
                className="px-4 py-2.5 font-medium"
              >
                {onSort ? (
                  <button
                    type="button"
                    onClick={() => onSort("work_date")}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1 rounded py-0.5 font-medium transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      sortKey === "work_date" && "text-foreground",
                    )}
                  >
                    <span>Date</span>
                    {sortKey === "work_date" ? (
                      sortDirection === "asc" ? (
                        <ChevronUp
                          className="size-3 text-primary"
                          aria-hidden="true"
                        />
                      ) : (
                        <ChevronDown
                          className="size-3 text-primary"
                          aria-hidden="true"
                        />
                      )
                    ) : (
                      <ChevronsUpDown
                        className="size-3 text-muted-foreground/60"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                ) : (
                  "Date"
                )}
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                Morning Time-In
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                Morning Time-Out
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                Afternoon Time-In
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                Afternoon Time-Out
              </th>
              <th
                scope="col"
                aria-sort={
                  sortKey === "credited_minutes"
                    ? sortDirection === "asc"
                      ? "ascending"
                      : "descending"
                    : undefined
                }
                className="py-2.5 pl-3 pr-6 text-right font-medium"
              >
                {onSort ? (
                  <button
                    type="button"
                    onClick={() => onSort("credited_minutes")}
                    className={cn(
                      "inline-flex cursor-pointer flex-row-reverse items-center gap-1 rounded py-0.5 font-medium transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      sortKey === "credited_minutes" && "text-foreground",
                    )}
                  >
                    <span>Hours</span>
                    {sortKey === "credited_minutes" ? (
                      sortDirection === "asc" ? (
                        <ChevronUp
                          className="size-3 text-primary"
                          aria-hidden="true"
                        />
                      ) : (
                        <ChevronDown
                          className="size-3 text-primary"
                          aria-hidden="true"
                        />
                      )
                    ) : (
                      <ChevronsUpDown
                        className="size-3 text-muted-foreground/60"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                ) : (
                  "Hours"
                )}
              </th>
              <th
                scope="col"
                aria-sort={
                  sortKey === "status"
                    ? sortDirection === "asc"
                      ? "ascending"
                      : "descending"
                    : undefined
                }
                className="px-4 py-2.5 font-medium"
              >
                {onSort ? (
                  <button
                    type="button"
                    onClick={() => onSort("status")}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1 rounded py-0.5 font-medium transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      sortKey === "status" && "text-foreground",
                    )}
                  >
                    <span>Status</span>
                    {sortKey === "status" ? (
                      sortDirection === "asc" ? (
                        <ChevronUp
                          className="size-3 text-primary"
                          aria-hidden="true"
                        />
                      ) : (
                        <ChevronDown
                          className="size-3 text-primary"
                          aria-hidden="true"
                        />
                      )
                    ) : (
                      <ChevronsUpDown
                        className="size-3 text-muted-foreground/60"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                ) : (
                  "Status"
                )}
              </th>
              {onRequestCorrection && (
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  Action
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {records.map((record) => {
              const weekday = formatManilaWeekday(record.work_date);
              const excludeAm = isSlotExcluded(record.arrangement, "am");
              const excludePm = isSlotExcluded(record.arrangement, "pm");
              const hasUncreditedHours =
                !record.counts_toward_hours && record.rendered_minutes > 0;
              const creditedDuration = formatDurationMinutes(
                record.credited_minutes,
              );
              const renderedDuration = formatDurationMinutes(
                record.rendered_minutes,
              );
              const undertimeMinutes = record.undertime_minutes ?? 0;
              const undertimeDuration =
                undertimeMinutes > 0
                  ? formatDurationMinutes(undertimeMinutes)
                  : null;

              return (
                <tr
                  key={record.work_date}
                  className="transition-colors hover:bg-muted/30"
                >
                  <td className="px-4 py-3 align-top">
                    <div className="font-medium tabular-nums text-foreground">
                      {formatManilaDate(record.work_date)}
                      {weekday && (
                        <span className="ml-1.5 font-normal text-muted-foreground">
                          ({weekday})
                        </span>
                      )}
                    </div>
                    {record.is_holiday && record.holiday_name && (
                      <div className="mt-0.5 text-xs font-medium text-[var(--status-holiday)]">
                        {record.holiday_name}
                      </div>
                    )}
                    {record.arrangement !== "full_day" && (
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {ARRANGEMENT_LABELS[record.arrangement]}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3 align-top">
                    <ScanSlotCell
                      slot={record.morning_in}
                      excluded={excludeAm}
                      isPending={pendingSlots?.has(
                        `${record.work_date}:morning_in`,
                      )}
                      onClick={
                        onSelectSlot
                          ? () =>
                              onSelectSlot({
                                workDate: record.work_date,
                                session: "morning_in",
                                slot: record.morning_in,
                                record,
                              })
                          : undefined
                      }
                      ariaLabel={`Request correction for Morning Time-In on ${formatManilaDate(record.work_date)}`}
                    />
                  </td>
                  <td className="px-3 py-3 align-top">
                    <ScanSlotCell
                      slot={record.morning_out}
                      excluded={excludeAm}
                      isPending={pendingSlots?.has(
                        `${record.work_date}:morning_out`,
                      )}
                      onClick={
                        onSelectSlot
                          ? () =>
                              onSelectSlot({
                                workDate: record.work_date,
                                session: "morning_out",
                                slot: record.morning_out,
                                record,
                              })
                          : undefined
                      }
                      ariaLabel={`Request correction for Morning Time-Out on ${formatManilaDate(record.work_date)}`}
                    />
                  </td>
                  <td className="px-3 py-3 align-top">
                    <ScanSlotCell
                      slot={record.afternoon_in}
                      excluded={excludePm}
                      isPending={pendingSlots?.has(
                        `${record.work_date}:afternoon_in`,
                      )}
                      onClick={
                        onSelectSlot
                          ? () =>
                              onSelectSlot({
                                workDate: record.work_date,
                                session: "afternoon_in",
                                slot: record.afternoon_in,
                                record,
                              })
                          : undefined
                      }
                      ariaLabel={`Request correction for Afternoon Time-In on ${formatManilaDate(record.work_date)}`}
                    />
                  </td>
                  <td className="px-3 py-3 align-top">
                    <ScanSlotCell
                      slot={record.afternoon_out}
                      excluded={excludePm}
                      isPending={pendingSlots?.has(
                        `${record.work_date}:afternoon_out`,
                      )}
                      onClick={
                        onSelectSlot
                          ? () =>
                              onSelectSlot({
                                workDate: record.work_date,
                                session: "afternoon_out",
                                slot: record.afternoon_out,
                                record,
                              })
                          : undefined
                      }
                      ariaLabel={`Request correction for Afternoon Time-Out on ${formatManilaDate(record.work_date)}`}
                    />
                  </td>
                  <td className="py-3 pl-3 pr-6 text-right align-top">
                    <div
                      aria-label={creditedDuration.accessible}
                      className="font-medium tabular-nums text-foreground"
                    >
                      {creditedDuration.short}
                    </div>
                    {hasUncreditedHours && (
                      <div className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                        {renderedDuration.short} uncredited
                      </div>
                    )}
                    {undertimeDuration && (
                      <div
                        aria-label={`${undertimeDuration.accessible} undertime`}
                        className="mt-0.5 text-xs font-medium tabular-nums text-orange-700"
                      >
                        {undertimeDuration.short} UT
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 align-top">
                    <DtrStatusBadge
                      status={record.display_status ?? record.status}
                    />
                  </td>
                  {onRequestCorrection && (
                    <td className="px-4 py-3 text-right align-top whitespace-nowrap">
                      {canRequestCorrectionForRecord(record) ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => onRequestCorrection(record)}
                          aria-label={`Request change for ${formatManilaDate(record.work_date)}`}
                          className="h-7 cursor-pointer gap-1 px-2 text-xs disabled:cursor-not-allowed"
                        >
                          <FileEdit className="size-3" aria-hidden="true" />
                          Request Change
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile stacked DTR cards */}
      <div className="space-y-3 p-4 md:hidden" data-testid="dtr-mobile-cards">
        {records.map((record) => {
          const weekday = formatManilaWeekday(record.work_date);
          const excludeAm = isSlotExcluded(record.arrangement, "am");
          const excludePm = isSlotExcluded(record.arrangement, "pm");
          const hasUncreditedHours =
            !record.counts_toward_hours && record.rendered_minutes > 0;
          const creditedDuration = formatDurationMinutes(
            record.credited_minutes,
          );
          const renderedDuration = formatDurationMinutes(
            record.rendered_minutes,
          );
          const undertimeMinutes = record.undertime_minutes ?? 0;
          const undertimeDuration =
            undertimeMinutes > 0
              ? formatDurationMinutes(undertimeMinutes)
              : null;

          return (
            <article
              key={record.work_date}
              className="rounded-lg border border-border bg-background/40 p-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold tabular-nums text-foreground">
                    {formatManilaDate(record.work_date)}
                    {weekday && (
                      <span className="ml-1.5 font-normal text-muted-foreground">
                        {weekday}
                      </span>
                    )}
                  </div>
                  {record.is_holiday && record.holiday_name && (
                    <div className="mt-0.5 text-xs font-medium text-[var(--status-holiday)]">
                      {record.holiday_name}
                    </div>
                  )}
                  {record.arrangement !== "full_day" && (
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {ARRANGEMENT_LABELS[record.arrangement]}
                    </div>
                  )}
                </div>
                <DtrStatusBadge
                  status={record.display_status ?? record.status}
                />
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-md border border-border/70 bg-card px-2.5 py-1.5">
                  <div className="text-xs text-muted-foreground">
                    Morning Time-In
                  </div>
                  <div className="mt-0.5">
                    <ScanSlotCell
                      slot={record.morning_in}
                      excluded={excludeAm}
                      isPending={pendingSlots?.has(
                        `${record.work_date}:morning_in`,
                      )}
                      onClick={
                        onSelectSlot
                          ? () =>
                              onSelectSlot({
                                workDate: record.work_date,
                                session: "morning_in",
                                slot: record.morning_in,
                                record,
                              })
                          : undefined
                      }
                      ariaLabel={`Request correction for Morning Time-In on ${formatManilaDate(record.work_date)}`}
                    />
                  </div>
                </div>
                <div className="rounded-md border border-border/70 bg-card px-2.5 py-1.5">
                  <div className="text-xs text-muted-foreground">
                    Morning Time-Out
                  </div>
                  <div className="mt-0.5">
                    <ScanSlotCell
                      slot={record.morning_out}
                      excluded={excludeAm}
                      isPending={pendingSlots?.has(
                        `${record.work_date}:morning_out`,
                      )}
                      onClick={
                        onSelectSlot
                          ? () =>
                              onSelectSlot({
                                workDate: record.work_date,
                                session: "morning_out",
                                slot: record.morning_out,
                                record,
                              })
                          : undefined
                      }
                      ariaLabel={`Request correction for Morning Time-Out on ${formatManilaDate(record.work_date)}`}
                    />
                  </div>
                </div>
                <div className="rounded-md border border-border/70 bg-card px-2.5 py-1.5">
                  <div className="text-xs text-muted-foreground">
                    Afternoon Time-In
                  </div>
                  <div className="mt-0.5">
                    <ScanSlotCell
                      slot={record.afternoon_in}
                      excluded={excludePm}
                      isPending={pendingSlots?.has(
                        `${record.work_date}:afternoon_in`,
                      )}
                      onClick={
                        onSelectSlot
                          ? () =>
                              onSelectSlot({
                                workDate: record.work_date,
                                session: "afternoon_in",
                                slot: record.afternoon_in,
                                record,
                              })
                          : undefined
                      }
                      ariaLabel={`Request correction for Afternoon Time-In on ${formatManilaDate(record.work_date)}`}
                    />
                  </div>
                </div>
                <div className="rounded-md border border-border/70 bg-card px-2.5 py-1.5">
                  <div className="text-xs text-muted-foreground">
                    Afternoon Time-Out
                  </div>
                  <div className="mt-0.5">
                    <ScanSlotCell
                      slot={record.afternoon_out}
                      excluded={excludePm}
                      isPending={pendingSlots?.has(
                        `${record.work_date}:afternoon_out`,
                      )}
                      onClick={
                        onSelectSlot
                          ? () =>
                              onSelectSlot({
                                workDate: record.work_date,
                                session: "afternoon_out",
                                slot: record.afternoon_out,
                                record,
                              })
                          : undefined
                      }
                      ariaLabel={`Request correction for Afternoon Time-Out on ${formatManilaDate(record.work_date)}`}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-border/70 pt-2.5 text-xs">
                <span className="text-muted-foreground">Credited Hours</span>
                <div className="text-right">
                  <span
                    aria-label={creditedDuration.accessible}
                    className="font-semibold tabular-nums text-foreground"
                  >
                    {creditedDuration.short}
                  </span>
                  {hasUncreditedHours && (
                    <span className="ml-1.5 text-xs tabular-nums text-muted-foreground">
                      ({renderedDuration.short} uncredited)
                    </span>
                  )}
                  {undertimeDuration && (
                    <span
                      aria-label={`${undertimeDuration.accessible} undertime`}
                      className="ml-1.5 text-xs font-medium tabular-nums text-orange-700"
                    >
                      ({undertimeDuration.short} UT)
                    </span>
                  )}
                </div>
              </div>

              {onRequestCorrection && canRequestCorrectionForRecord(record) && (
                <div className="mt-2.5 border-t border-border/70 pt-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onRequestCorrection(record)}
                    aria-label={`Request change for ${formatManilaDate(record.work_date)}`}
                    className="h-8 w-full cursor-pointer gap-1.5 text-xs disabled:cursor-not-allowed"
                  >
                    <FileEdit className="size-3.5" aria-hidden="true" />
                    Request Change
                  </Button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
