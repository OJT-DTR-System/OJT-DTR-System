import { ArrowUpRight, QrCode } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState } from "@/components/common/EmptyState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type {
  AttendanceSession,
  ScanResult,
  ScanResultState,
} from "@/types/scanner";

type RecentFilter = "all" | "issues";

const MAX_VISIBLE_SCANS = 15;

const SESSION_SHORT_LABELS: Record<AttendanceSession, string> = {
  morning_in: "Morning In",
  morning_out: "Morning Out",
  afternoon_in: "Afternoon In",
  afternoon_out: "Afternoon Out",
};

const STATUS_TONE = {
  success:
    "border-[var(--status-success)]/30 bg-[var(--status-success)]/10 text-[color-mix(in_srgb,var(--status-success)_68%,var(--dswd-navy))]",
  warning:
    "border-[var(--status-warning)]/35 bg-[var(--status-warning)]/12 text-[color-mix(in_srgb,var(--status-warning)_48%,var(--dswd-navy))]",
  info: "border-[var(--status-info)]/30 bg-[var(--status-info)]/10 text-[color-mix(in_srgb,var(--status-info)_85%,var(--dswd-navy))]",
  danger:
    "border-destructive/30 bg-destructive/10 text-[color-mix(in_srgb,var(--destructive)_85%,var(--dswd-navy))]",
} as const;

/* Map scan state and lateness flags to a single high-contrast semantic badge */
function resolveStatusBadge(scan: ScanResult): {
  label: string;
  className: string;
} {
  if (scan.state === "success") {
    if (scan.is_late_out_scan) {
      return { label: "Late Out", className: STATUS_TONE.warning };
    }
    if (scan.is_late) {
      return { label: "Late", className: STATUS_TONE.warning };
    }
    return { label: "On Time", className: STATUS_TONE.success };
  }

  const nonSuccessMap: Record<
    Exclude<ScanResultState, "success">,
    { label: string; className: string }
  > = {
    duplicate: { label: "Duplicate", className: STATUS_TONE.warning },
    completed: { label: "Completed", className: STATUS_TONE.info },
    not_approved: { label: "Not Approved", className: STATUS_TONE.warning },
    invalid_time: { label: "Outside Window", className: STATUS_TONE.warning },
    invalid_qr: { label: "Invalid QR", className: STATUS_TONE.danger },
  };

  return nonSuccessMap[scan.state];
}

export interface RecentScansCardProps {
  scans: ScanResult[];
  isLoading: boolean;
  hasLiveSession: boolean;
  isSessionActive: boolean;
}

/* Streamlined chronological kiosk heartbeat feed with minimal All/Issues filter */
export function RecentScansCard({
  scans,
  isLoading,
  hasLiveSession,
  isSessionActive,
}: RecentScansCardProps) {
  const [filter, setFilter] = useState<RecentFilter>("all");

  /* Filter scans for the minimal All / Issues toggle and cap visible rows */
  const filteredScans = useMemo(() => {
    if (filter === "issues") {
      return scans.filter((scan) => scan.state !== "success");
    }
    return scans;
  }, [filter, scans]);

  const visibleScans = useMemo(
    () => filteredScans.slice(0, MAX_VISIBLE_SCANS),
    [filteredScans],
  );

  const latestScan = scans[0] ?? null;

  return (
    <Card className="flex flex-col">
      <CardHeader className="shrink-0 border-b border-border/60 pb-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base font-semibold">
              Recent Scans
            </CardTitle>
            <CardDescription className="text-sm">
              {isSessionActive
                ? "Latest kiosk scans today · auto-refreshes every 5s"
                : "Latest QR scans recorded today (Asia/Manila)"}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Minimal All / Issues toggle shown only when scans exist */}
            {scans.length > 0 && (
              <div
                role="group"
                aria-label="Filter recent scans"
                className="inline-flex rounded-md border border-border bg-muted/30 p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={filter === "all"}
                  onClick={() => setFilter("all")}
                  className={cn(
                    "inline-flex h-8 cursor-pointer items-center rounded-sm px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    filter === "all"
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  All
                </button>
                <button
                  type="button"
                  aria-pressed={filter === "issues"}
                  onClick={() => setFilter("issues")}
                  className={cn(
                    "inline-flex h-8 cursor-pointer items-center rounded-sm px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    filter === "issues"
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Issues
                </button>
              </div>
            )}

            <Link
              to="/admin/attendance"
              className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              View full attendance
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </CardHeader>

      {/* Polite screen-reader summary for background 5s polling updates */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {latestScan
          ? `Latest scan: ${latestScan.intern_name ?? "Unrecognized QR"}, ${resolveStatusBadge(latestScan).label}.`
          : ""}
      </div>

      <CardContent className="p-0">
        {isLoading ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="Loading recent attendance scans"
            className="divide-y divide-border/70"
          >
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-3 w-44" />
                </div>
                <div className="flex items-center gap-4">
                  <Skeleton className="h-3.5 w-20" />
                  <Skeleton className="h-5 w-16 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        ) : scans.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={QrCode}
              title="No scans recorded yet"
              description={
                hasLiveSession
                  ? "Scans from the activated kiosk device will appear here automatically every few seconds."
                  : "Generate a scanner URL and activate a kiosk device to start monitoring live attendance scans."
              }
            />
          </div>
        ) : visibleScans.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
            <p className="text-sm font-medium text-foreground">
              No scan issues today
            </p>
            <p className="text-xs text-muted-foreground">
              All recorded kiosk scans succeeded without errors.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setFilter("all")}
              className="mt-1 h-9 cursor-pointer"
            >
              Show all scans
            </Button>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table
                aria-label="Recent attendance scans"
                className="w-full border-collapse text-left text-sm"
              >
                <thead>
                  <tr className="border-b border-border/60 bg-muted/25 text-xs font-medium text-muted-foreground">
                    <th scope="col" className="px-4 py-3">
                      Intern
                    </th>
                    <th scope="col" className="px-3 py-3">
                      Session
                    </th>
                    <th scope="col" className="px-3 py-3">
                      Time
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {visibleScans.map((scan, index) => {
                    const primaryTime = scan.credited_time ?? scan.recorded_time;
                    const sessionLabel = scan.session
                      ? SESSION_SHORT_LABELS[scan.session]
                      : "—";
                    const statusBadge = resolveStatusBadge(scan);

                    return (
                      <tr
                        key={
                          scan.scan_id !== null
                            ? `scan-${scan.scan_id}`
                            : `${scan.intern_code ?? "unknown"}-${scan.recorded_at ?? index}`
                        }
                        className="transition-colors hover:bg-muted/25"
                      >
                        <td className="px-4 py-3 align-middle">
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground">
                              {scan.intern_name ?? "Unrecognized QR"}
                            </p>
                            {scan.intern_email && (
                              <p className="text-xs text-muted-foreground">
                                {scan.intern_email}
                              </p>
                            )}
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-3 py-3 align-middle text-muted-foreground">
                          {sessionLabel}
                        </td>

                        <td className="whitespace-nowrap px-3 py-3 align-middle font-mono font-medium tabular-nums text-foreground">
                          {primaryTime ?? "—"}
                        </td>

                        <td className="px-4 py-3 align-middle">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-xs font-medium",
                                statusBadge.className,
                              )}
                            >
                              {statusBadge.label}
                            </Badge>
                            {scan.state !== "success" && scan.message && (
                              <span className="text-sm text-muted-foreground">
                                {scan.message}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {filteredScans.length > MAX_VISIBLE_SCANS && (
              <div className="flex items-center justify-between border-t border-border/60 bg-muted/20 px-4 py-2.5 text-xs text-muted-foreground">
                <span className="tabular-nums">
                  Showing latest {MAX_VISIBLE_SCANS} of {filteredScans.length}{" "}
                  scans
                </span>
                <Link
                  to="/admin/attendance"
                  className="cursor-pointer font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  See all in Attendance
                </Link>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
