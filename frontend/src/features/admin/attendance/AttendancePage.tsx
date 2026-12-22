import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CalendarRange,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Flag,
  Info,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/components/common/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ArrangementDialog } from "@/features/admin/attendance/ArrangementDialog";
import { CorrectAttendanceDialog } from "@/features/admin/attendance/CorrectAttendanceDialog";
import { ImportLogbookDialog } from "@/features/admin/attendance/ImportLogbookDialog";
import { InternDailyViewDialog } from "@/features/admin/attendance/InternDailyViewDialog";
import { ManualAttendanceDialog } from "@/features/admin/attendance/ManualAttendanceDialog";
import { ReviewCorrectionRequestDialog } from "@/features/admin/attendance/ReviewCorrectionRequestDialog";
import { ScanPhotoModal } from "@/features/admin/attendance/ScanPhotoModal";
import { arrangementsApi } from "@/lib/api/endpoints/arrangements";
import { attendanceApi } from "@/lib/api/endpoints/attendance";
import { scanPhotosApi } from "@/lib/api/endpoints/scanPhotos";
import { ApiError } from "@/lib/api/errors";
import {
  formatDurationMinutes,
  formatManilaDate,
  formatManilaDateTime,
} from "@/lib/date/manila";
import type {
  AdminAttendanceDay,
  AdminAttendanceStatus,
  AdminScanPhotoItem,
  AdminScanSlot,
  AttendanceCorrectionRequest,
  AttendanceSessionType,
  CorrectionRequestStatus,
} from "@/types/attendance";
import type { AttendanceArrangementType } from "@/types/schedule";

type AttendanceTab = "records" | "missing" | "photos" | "arrangements" | "corrections";

const CORRECTION_STATUS_BADGE: Record<
  CorrectionRequestStatus,
  { label: string; className: string }
> = {
  pending: {
    label: "Pending",
    className: "bg-amber-100 text-amber-800 hover:bg-amber-100",
  },
  approved: {
    label: "Approved",
    className: "bg-emerald-100 text-emerald-800 hover:bg-emerald-100",
  },
  rejected: {
    label: "Rejected",
    className: "bg-red-100 text-red-800 hover:bg-red-100",
  },
  cancelled: {
    label: "Cancelled",
    className: "bg-slate-100 text-slate-700 hover:bg-slate-100",
  },
};

const ARRANGEMENT_BADGE: Record<
  AttendanceArrangementType,
  { label: string; className: string }
> = {
  full_day: {
    label: "Full Day",
    className: "bg-blue-100 text-blue-800 hover:bg-blue-100",
  },
  morning_only: {
    label: "Morning Only",
    className: "bg-amber-100 text-amber-800 hover:bg-amber-100",
  },
  afternoon_only: {
    label: "Afternoon Only",
    className: "bg-purple-100 text-purple-800 hover:bg-purple-100",
  },
};

const STATUS_BADGE: Record<
  AdminAttendanceStatus,
  { label: string; className: string }
> = {
  present: {
    label: "Present",
    className: "bg-emerald-100 text-emerald-800 hover:bg-emerald-100",
  },
  late: {
    label: "Late",
    className: "bg-amber-100 text-amber-800 hover:bg-amber-100",
  },
  undertime: {
    label: "Undertime",
    className: "bg-orange-100 text-orange-800 hover:bg-orange-100",
  },
  half_day: {
    label: "Half Day",
    className: "bg-sky-100 text-sky-800 hover:bg-sky-100",
  },
  incomplete: {
    label: "Incomplete",
    className: "bg-orange-100 text-orange-800 hover:bg-orange-100",
  },
  absent: {
    label: "Absent",
    className: "bg-red-100 text-red-800 hover:bg-red-100",
  },
};

const SESSION_SHORT_LABELS: Record<AttendanceSessionType, string> = {
  morning_in: "Morning Time-In",
  morning_out: "Morning Time-Out",
  afternoon_in: "Afternoon Time-In",
  afternoon_out: "Afternoon Time-Out",
};

/* Return today's YYYY-MM-DD date string in Asia/Manila */
function getTodayManilaDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/* Extract a user-facing message from an API or network error */
function getApiErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  if (error instanceof Error && error.message.trim() !== "") {
    return error.message;
  }
  return fallback;
}

/* Render a compact table cell for a single session scan slot */
function ScanSlotCell({ slot }: { slot: AdminScanSlot | null }) {
  if (!slot) {
    return <span className="text-muted-foreground">—</span>;
  }

  return (
    <div className="inline-flex flex-col leading-tight">
      <span className="font-medium text-foreground">{slot.recorded_time}</span>
      {slot.is_late && (
        <span className="text-[10px] font-semibold text-amber-700 uppercase">
          Late
        </span>
      )}
      {slot.is_flagged_early_out && (
        <span
          title={`Early Morning Time-Out at ${slot.recorded_time}; flagged for Admin review`}
          className="text-[10px] font-semibold text-amber-700"
        >
          Early Out (Review)
        </span>
      )}
    </div>
  );
}

export function AttendancePage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<AttendanceTab>("records");
  const [notice, setNotice] = useState<string | null>(null);

  /* Tab 1: Attendance Records filter & pagination state */
  const [recordSearch, setRecordSearch] = useState("");
  const [recordDate, setRecordDate] = useState("");
  const [recordStatus, setRecordStatus] = useState("");
  const [incompleteOnly, setIncompleteOnly] = useState(false);
  const [recordPage, setRecordPage] = useState(1);
  const [recordPerPage, setRecordPerPage] = useState(15);

  /* Tab 2: Missing / Incomplete filter state */
  const [missingDate, setMissingDate] = useState(getTodayManilaDate);
  const [missingSearch, setMissingSearch] = useState("");

  /* Tab 3: Scan Photos filter, pagination & modal state (TC-140, TC-147) */
  const [photoSearch, setPhotoSearch] = useState("");
  const [photoDate, setPhotoDate] = useState("");
  const [photoSession, setPhotoSession] = useState("");
  const [photoStatus, setPhotoStatus] = useState("");
  const [photoPage, setPhotoPage] = useState(1);
  const [selectedPhotoItem, setSelectedPhotoItem] =
    useState<AdminScanPhotoItem | null>(null);

  /* Tab 3: Half-Day & Special Duty filter & pagination state */
  const [arrangementFromDate, setArrangementFromDate] = useState("");
  const [arrangementToDate, setArrangementToDate] = useState("");
  const [arrangementPage, setArrangementPage] = useState(1);

  /* Tab 4: Intern Correction Requests filter, pagination & review dialog state */
  const [correctionStatus, setCorrectionStatus] = useState<
    CorrectionRequestStatus | ""
  >("pending");
  const [correctionSearch, setCorrectionSearch] = useState("");
  const [correctionPage, setCorrectionPage] = useState(1);
  const [reviewTarget, setReviewTarget] = useState<{
    request: AttendanceCorrectionRequest;
    mode: "approve" | "reject";
  } | null>(null);

  /* Dialog state for manual entry, logbook import, correction, daily view, and special duty arrangements */
  const [arrangementDialogOpen, setArrangementDialogOpen] = useState(false);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [manualDialogOpen, setManualDialogOpen] = useState(false);
  const [manualPrefill, setManualPrefill] = useState<{
    internId?: number | null;
    date?: string | null;
    session?: AttendanceSessionType | null;
  }>({});
  const [selectedDay, setSelectedDay] = useState<AdminAttendanceDay | null>(
    null,
  );
  const [correctionTarget, setCorrectionTarget] = useState<{
    day: AdminAttendanceDay;
    scan: AdminScanSlot;
    session: AttendanceSessionType;
  } | null>(null);

  /* Queries scoped per active tab to avoid unnecessary requests */
  const recordsQuery = useQuery({
    queryKey: [
      "admin",
      "attendance",
      { recordSearch, recordDate, recordStatus, incompleteOnly, recordPage, recordPerPage },
    ],
    queryFn: () =>
      attendanceApi.listAdminAttendance({
        search: recordSearch || undefined,
        date: recordDate || undefined,
        status: incompleteOnly ? undefined : recordStatus || undefined,
        incomplete_only: incompleteOnly || undefined,
        page: recordPage,
        per_page: recordPerPage,
      }),
    enabled: activeTab === "records",
  });

  const correctionRequestsQuery = useQuery({
    queryKey: [
      "admin",
      "correction-requests",
      { correctionStatus, correctionSearch, correctionPage },
    ],
    queryFn: () =>
      attendanceApi.listAdminCorrectionRequests({
        status: correctionStatus || undefined,
        search: correctionSearch || undefined,
        page: correctionPage,
        per_page: 15,
      }),
    enabled: activeTab === "corrections",
  });

  const pendingCorrectionCountQuery = useQuery({
    queryKey: ["admin", "correction-requests", "pending-count"],
    queryFn: () =>
      attendanceApi.listAdminCorrectionRequests({
        status: "pending",
        per_page: 1,
      }),
  });

  const pendingCorrectionCount =
    correctionRequestsQuery.data?.pending_count ??
    pendingCorrectionCountQuery.data?.pending_count ??
    pendingCorrectionCountQuery.data?.meta?.total ??
    0;

  const missingQuery = useQuery({
    queryKey: ["admin", "attendance-missing", { missingDate, missingSearch }],
    queryFn: () =>
      attendanceApi.getMissingAttendance({
        date: missingDate || undefined,
        search: missingSearch || undefined,
      }),
    enabled: activeTab === "missing",
  });

  const scanPhotosQuery = useQuery({
    queryKey: [
      "admin",
      "scan-photos",
      { photoSearch, photoDate, photoSession, photoStatus, photoPage },
    ],
    queryFn: () =>
      scanPhotosApi.list({
        search: photoSearch || undefined,
        date: photoDate || undefined,
        scan_type: photoSession || undefined,
        photo_status: photoStatus || undefined,
        page: photoPage,
        per_page: 15,
      }),
    enabled: activeTab === "photos",
  });

  const arrangementsQuery = useQuery({
    queryKey: [
      "admin",
      "arrangements",
      {
        fromDate: arrangementFromDate,
        toDate: arrangementToDate,
        page: arrangementPage,
      },
    ],
    queryFn: () =>
      arrangementsApi.list({
        from: arrangementFromDate || undefined,
        to: arrangementToDate || undefined,
        page: arrangementPage,
        per_page: 15,
      }),
    enabled: activeTab === "arrangements",
  });

  const openManualDialog = (
    prefill: {
      internId?: number | null;
      date?: string | null;
      session?: AttendanceSessionType | null;
    } = {},
  ) => {
    setManualPrefill(prefill);
    setManualDialogOpen(true);
  };

  const records = recordsQuery.data?.data ?? [];
  const recordsMeta = recordsQuery.data?.meta;
  const missingData = missingQuery.data;
  const arrangements = arrangementsQuery.data?.data ?? [];
  const arrangementsMeta = arrangementsQuery.data?.meta;

  const hasRecordFilters = Boolean(
    recordSearch || recordDate || recordStatus || incompleteOnly,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance"
        description="Review daily logs, missing scans, audited corrections, and duty schedules."
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Set Half-Day / Special Duty"
              onClick={() => setArrangementDialogOpen(true)}
              className="h-8 cursor-pointer gap-1.5 border-border bg-card px-2.5 text-xs text-foreground shadow-xs hover:bg-muted"
            >
              <CalendarRange
                className="size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              Half-Day / Special Duty
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setImportDialogOpen(true)}
              className="h-8 cursor-pointer gap-1.5 border-border bg-card px-2.5 text-xs text-foreground shadow-xs hover:bg-muted"
            >
              <Upload
                className="size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              Import
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => openManualDialog()}
              className="h-8 cursor-pointer gap-1.5 px-3 text-xs shadow-xs"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              Add Manual Entry
            </Button>
          </>
        }
      />

      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="cursor-pointer rounded p-1 text-emerald-700 hover:bg-emerald-100"
            aria-label="Dismiss notice"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      {/* Tab navigation bar */}
      <div
        role="tablist"
        aria-label="Attendance management sections"
        className="flex flex-wrap gap-1 border-b border-border"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "records"}
          onClick={() => setActiveTab("records")}
          className={`cursor-pointer border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
            activeTab === "records"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          Attendance Records
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "missing"}
          onClick={() => setActiveTab("missing")}
          className={`cursor-pointer border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
            activeTab === "missing"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          Missing / Incomplete
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "photos"}
          onClick={() => setActiveTab("photos")}
          className={`cursor-pointer border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
            activeTab === "photos"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          Scan Photos
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "arrangements"}
          onClick={() => setActiveTab("arrangements")}
          className={`cursor-pointer border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
            activeTab === "arrangements"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          Half-Day &amp; Special Duty
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "corrections"}
          onClick={() => setActiveTab("corrections")}
          className={`cursor-pointer border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
            activeTab === "corrections"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          Correction Requests
          {pendingCorrectionCount > 0 && (
            <span className="ml-1.5 inline-flex items-center justify-center rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-amber-800">
              {pendingCorrectionCount}
            </span>
          )}
        </button>
      </div>

      {/* Tab 1: Attendance Records */}
      {activeTab === "records" && (
        <Card className="border-border bg-card shadow-sm">
          <CardHeader className="pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">
                  Daily Attendance Records
                </CardTitle>
                <CardDescription>
                  Official session timestamps and rendered hours computed by the
                  server in Asia/Manila.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-auto">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="search"
                    aria-label="Search attendance records"
                    value={recordSearch}
                    onChange={(e) => {
                      setRecordSearch(e.target.value);
                      setRecordPage(1);
                    }}
                    placeholder="Search name or intern ID..."
                    className="w-full min-w-0 rounded-lg sm:w-52 border border-border bg-background py-1.5 pr-3 pl-8 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <input
                  type="date"
                  aria-label="Filter attendance date"
                  value={recordDate}
                  onChange={(e) => {
                    setRecordDate(e.target.value);
                    setRecordPage(1);
                  }}
                  className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm focus:border-primary focus:outline-none"
                />
                <select
                  aria-label="Filter by status"
                  value={recordStatus}
                  disabled={incompleteOnly}
                  onChange={(e) => {
                    setRecordStatus(e.target.value);
                    setRecordPage(1);
                  }}
                  className="cursor-pointer rounded-lg border border-border bg-background px-3 py-1.5 text-sm focus:border-primary focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <option value="">All Statuses</option>
                  <option value="present">Present</option>
                  <option value="late">Late</option>
                  <option value="undertime">Undertime</option>
                  <option value="half_day">Half Day</option>
                  <option value="incomplete">Incomplete</option>
                  <option value="absent">Absent</option>
                </select>
                <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={incompleteOnly}
                    onChange={(e) => {
                      setIncompleteOnly(e.target.checked);
                      setRecordPage(1);
                    }}
                    className="size-3.5 cursor-pointer accent-primary"
                  />
                  <span>Incomplete only</span>
                </label>
                {hasRecordFilters && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setRecordSearch("");
                      setRecordDate("");
                      setRecordStatus("");
                      setIncompleteOnly(false);
                      setRecordPage(1);
                    }}
                    className="cursor-pointer"
                  >
                    Clear
                  </Button>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {recordsQuery.isLoading ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Loading attendance records...
              </p>
            ) : recordsQuery.isError ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                <span className="flex items-center gap-2">
                  <AlertCircle className="size-4 shrink-0 text-red-600" />
                  {getApiErrorMessage(
                    recordsQuery.error,
                    "Failed to load attendance records.",
                  )}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void recordsQuery.refetch()}
                  className="cursor-pointer border-red-200 bg-white text-red-800 hover:bg-red-100"
                >
                  <RefreshCw className="size-3.5" />
                  Retry
                </Button>
              </div>
            ) : records.length === 0 ? (
              <EmptyState
                icon={ClipboardCheck}
                title="No attendance records found"
                description="Adjust your filters or use Add Manual Entry to record an attendance scan."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full table-fixed text-left text-[13px]">
                  <colgroup>
                    <col className="w-[13%]" />
                    <col className="w-[23%]" />
                    <col className="w-[10%]" />
                    <col className="w-[10%]" />
                    <col className="w-[10%]" />
                    <col className="w-[10%]" />
                    <col className="w-[9%]" />
                    <col className="w-[10%]" />
                    <col className="w-[5%]" />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-border text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                      <th scope="col" className="py-2 pr-2">
                        Date
                      </th>
                      <th scope="col" className="py-2 pr-2">
                        Intern
                      </th>
                      <th scope="col" className="py-2 pr-2">
                        Morning Time-In
                      </th>
                      <th scope="col" className="py-2 pr-2">
                        Morning Time-Out
                      </th>
                      <th scope="col" className="py-2 pr-2">
                        Afternoon Time-In
                      </th>
                      <th scope="col" className="py-2 pr-2">
                        Afternoon Time-Out
                      </th>
                      <th scope="col" className="py-2 pr-2">
                        Hours
                      </th>
                      <th scope="col" className="py-2 pr-2">
                        Status
                      </th>
                      <th scope="col" className="py-2 text-right">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {records.map((day) => {
                      const badge = STATUS_BADGE[day.status];
                      const renderedDuration = formatDurationMinutes(
                        day.rendered_minutes,
                      );
                      const undertimeMinutes = day.undertime_minutes ?? 0;
                      const undertimeDuration =
                        undertimeMinutes > 0
                          ? formatDurationMinutes(undertimeMinutes)
                          : null;
                      return (
                        <tr key={day.id} className="hover:bg-muted/30">
                          <td className="py-2 pr-2 font-medium whitespace-nowrap tabular-nums text-foreground">
                            {formatManilaDate(day.work_date)}
                          </td>
                          <td className="py-2 pr-2">
                            <div
                              className="truncate font-medium text-foreground"
                              title={day.intern.full_name}
                            >
                              {day.intern.full_name}
                            </div>
                            {day.intern.intern_code && (
                              <div className="truncate text-xs text-muted-foreground">
                                {day.intern.intern_code}
                              </div>
                            )}
                          </td>
                          <td className="py-2 pr-2 whitespace-nowrap tabular-nums">
                            <ScanSlotCell slot={day.morning_in} />
                          </td>
                          <td className="py-2 pr-2 whitespace-nowrap tabular-nums">
                            <ScanSlotCell slot={day.morning_out} />
                          </td>
                          <td className="py-2 pr-2 whitespace-nowrap tabular-nums">
                            <ScanSlotCell slot={day.afternoon_in} />
                          </td>
                          <td className="py-2 pr-2 whitespace-nowrap tabular-nums">
                            <ScanSlotCell slot={day.afternoon_out} />
                          </td>
                          <td className="py-2 pr-2 font-medium whitespace-nowrap tabular-nums text-foreground">
                            <span aria-label={renderedDuration.accessible}>
                              {renderedDuration.short}
                            </span>
                            {undertimeDuration && (
                              <div
                                aria-label={`${undertimeDuration.accessible} undertime`}
                                className="text-[11px] font-medium text-orange-700"
                              >
                                {undertimeDuration.short} UT
                              </div>
                            )}
                          </td>
                          <td className="py-2 pr-2">
                            <Badge
                              className={`px-1.5 text-[11px] ${badge.className}`}
                            >
                              {badge.label}
                            </Badge>
                          </td>
                          <td className="py-2 text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              onClick={() => setSelectedDay(day)}
                              aria-label={`View day for ${day.intern.full_name}`}
                              title="View day"
                              className="cursor-pointer"
                            >
                              <Eye className="size-3.5" />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {recordsMeta && recordsMeta.total > 0 && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-sm">
                <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
                  <span>
                    Page {recordsMeta.current_page} of {recordsMeta.last_page} (
                    {recordsMeta.total} records)
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-xs">
                    <span>Rows per page:</span>
                    <select
                      aria-label="Rows per page"
                      value={recordPerPage}
                      onChange={(e) => {
                        setRecordPerPage(Number(e.target.value));
                        setRecordPage(1);
                      }}
                      className="h-8 cursor-pointer rounded-md border border-border bg-card px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value={10}>10</option>
                      <option value={15}>15</option>
                      <option value={25}>25</option>
                      <option value={50}>50</option>
                    </select>
                  </label>
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={recordPage <= 1}
                    onClick={() => setRecordPage((p) => Math.max(1, p - 1))}
                    className="cursor-pointer disabled:cursor-not-allowed"
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={recordPage >= recordsMeta.last_page}
                    onClick={() => setRecordPage((p) => p + 1)}
                    className="cursor-pointer disabled:cursor-not-allowed"
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Tab 2: Missing / Incomplete */}
      {activeTab === "missing" && (
        <Card className="border-border bg-card shadow-sm">
          <CardHeader className="pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">
                  Missing &amp; Incomplete Attendance
                </CardTitle>
                <CardDescription>
                  Active interns with missing session scans or no attendance
                  logged for the selected date.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-auto">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="search"
                    aria-label="Search missing attendance"
                    value={missingSearch}
                    onChange={(e) => setMissingSearch(e.target.value)}
                    placeholder="Search name or intern ID..."
                    className="w-full min-w-0 rounded-lg sm:w-52 border border-border bg-background py-1.5 pr-3 pl-8 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <input
                  type="date"
                  aria-label="Missing attendance date"
                  value={missingDate}
                  onChange={(e) => setMissingDate(e.target.value)}
                  className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm focus:border-primary focus:outline-none"
                />
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {missingData &&
              (missingData.is_holiday || !missingData.is_working_day) && (
                <div className="flex items-center gap-2.5 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900">
                  <Info className="size-4 shrink-0 text-blue-600" />
                  <span>
                    {missingData.is_holiday
                      ? `${formatManilaDate(missingData.date)} is marked as a non-working holiday (${missingData.holiday_name ?? "Holiday"}). Absent interns are excluded.`
                      : `${formatManilaDate(missingData.date)} is a non-working day under the active schedule. Absent interns are excluded.`}
                  </span>
                </div>
              )}

            {missingQuery.isLoading ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Checking missing attendance...
              </p>
            ) : missingQuery.isError ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                <span className="flex items-center gap-2">
                  <AlertCircle className="size-4 shrink-0 text-red-600" />
                  {getApiErrorMessage(
                    missingQuery.error,
                    "Failed to load missing attendance records.",
                  )}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void missingQuery.refetch()}
                  className="cursor-pointer border-red-200 bg-white text-red-800 hover:bg-red-100"
                >
                  <RefreshCw className="size-3.5" />
                  Retry
                </Button>
              </div>
            ) : !missingData || missingData.records.length === 0 ? (
              <EmptyState
                icon={AlertTriangle}
                title="No missing or incomplete attendance"
                description="All active interns have complete logs or attendance is not required for this date."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-border text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                      <th scope="col" className="py-2 pr-2">
                        Intern
                      </th>
                      <th scope="col" className="py-2 pr-2">
                        Arrangement
                      </th>
                      <th scope="col" className="py-2 pr-2">
                        Status
                      </th>
                      <th scope="col" className="py-2 pr-2">
                        Missing Sessions
                      </th>
                      <th scope="col" className="py-2 text-right">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {missingData.records.map((item) => {
                      const arrBadge = ARRANGEMENT_BADGE[item.arrangement];
                      const statusBadge = STATUS_BADGE[item.status];
                      const firstMissing =
                        item.missing_sessions[0] ?? "morning_in";
                      return (
                        <tr key={item.intern.id} className="hover:bg-muted/30">
                          <td className="py-2 pr-2">
                            <div className="font-medium text-foreground">
                              {item.intern.full_name}
                            </div>
                            {item.intern.intern_code && (
                              <div className="text-xs text-muted-foreground">
                                {item.intern.intern_code}
                              </div>
                            )}
                          </td>
                          <td className="py-2 pr-2">
                            <Badge
                              className={`px-1.5 text-[11px] ${arrBadge.className}`}
                            >
                              {arrBadge.label}
                            </Badge>
                          </td>
                          <td className="py-2 pr-2">
                            <Badge
                              className={`px-1.5 text-[11px] ${statusBadge.className}`}
                            >
                              {statusBadge.label}
                            </Badge>
                          </td>
                          <td className="py-2 pr-2">
                            <div className="flex flex-wrap gap-1.5">
                              {item.missing_sessions.map((session) => (
                                <Badge
                                  key={session}
                                  variant="outline"
                                  className="text-xs"
                                >
                                  {SESSION_SHORT_LABELS[session]}
                                </Badge>
                              ))}
                            </div>
                          </td>
                          <td className="py-2 text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                openManualDialog({
                                  internId: item.intern.id,
                                  date: missingData.date,
                                  session: firstMissing,
                                })
                              }
                              className="cursor-pointer"
                            >
                              <Plus className="size-3.5" />
                              Add Manual
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Tab 3: Half-Day & Special Duty */}
      {activeTab === "arrangements" && (
        <Card className="border-border bg-card shadow-sm">
          <CardHeader className="pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">
                  Half-Day &amp; Special Duty Schedules
                </CardTitle>
                <CardDescription>
                  All interns follow a Full Day schedule unless a special duty
                  is set below.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  aria-label="Filter from date"
                  value={arrangementFromDate}
                  onChange={(e) => {
                    setArrangementFromDate(e.target.value);
                    setArrangementPage(1);
                  }}
                  className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm focus:border-primary focus:outline-none"
                />
                <span className="text-xs text-muted-foreground">to</span>
                <input
                  type="date"
                  aria-label="Filter to date"
                  value={arrangementToDate}
                  onChange={(e) => {
                    setArrangementToDate(e.target.value);
                    setArrangementPage(1);
                  }}
                  className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm focus:border-primary focus:outline-none"
                />
                {(arrangementFromDate || arrangementToDate) && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setArrangementFromDate("");
                      setArrangementToDate("");
                      setArrangementPage(1);
                    }}
                    className="cursor-pointer"
                  >
                    Clear
                  </Button>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {arrangementsQuery.isLoading ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Loading arrangements...
              </p>
            ) : arrangements.length === 0 ? (
              <EmptyState
                icon={CalendarClock}
                title="No special duty schedules yet"
                description="Use Set Half-Day / Special Duty to assign Morning Only, Afternoon Only, or Full Day schedules."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-border text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                      <th scope="col" className="py-2 pr-2">
                        Date
                      </th>
                      <th scope="col" className="py-2 pr-2">
                        Intern
                      </th>
                      <th scope="col" className="py-2 pr-2">
                        Duty Session
                      </th>
                      <th scope="col" className="py-2 pr-2">
                        Reason
                      </th>
                      <th scope="col" className="py-2">
                        Set By
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {arrangements.map((row) => {
                      const badge = ARRANGEMENT_BADGE[row.arrangement];
                      return (
                        <tr key={row.id} className="hover:bg-muted/30">
                          <td className="py-2 pr-2 font-medium text-foreground">
                            {formatManilaDate(row.work_date)}
                          </td>
                          <td className="py-2 pr-2">
                            <div className="font-medium text-foreground">
                              {row.intern?.full_name ??
                                `Intern #${row.intern_profile_id}`}
                            </div>
                            {row.intern?.intern_code && (
                              <div className="text-xs text-muted-foreground">
                                {row.intern.intern_code}
                              </div>
                            )}
                          </td>
                          <td className="py-2 pr-2">
                            <Badge
                              className={`px-1.5 text-[11px] ${badge.className}`}
                            >
                              {badge.label}
                            </Badge>
                          </td>
                          <td className="py-2 pr-2 break-words text-muted-foreground">
                            {row.reason ?? "—"}
                          </td>
                          <td className="py-2 text-xs text-muted-foreground">
                            <div>{row.setter?.name ?? "Admin"}</div>
                            <div>{formatManilaDateTime(row.updated_at)}</div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {arrangementsMeta && arrangementsMeta.last_page > 1 && (
              <div className="mt-4 flex items-center justify-between border-t border-border pt-4 text-sm">
                <span className="text-muted-foreground">
                  Page {arrangementsMeta.current_page} of{" "}
                  {arrangementsMeta.last_page} ({arrangementsMeta.total}{" "}
                  entries)
                </span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={arrangementPage <= 1}
                    onClick={() =>
                      setArrangementPage((p) => Math.max(1, p - 1))
                    }
                    className="cursor-pointer disabled:cursor-not-allowed"
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={arrangementPage >= arrangementsMeta.last_page}
                    onClick={() => setArrangementPage((p) => p + 1)}
                    className="cursor-pointer disabled:cursor-not-allowed"
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Tab 4: Intern Correction Requests */}
      {activeTab === "corrections" && (
        <Card className="border-border bg-card shadow-sm">
          <CardHeader className="pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">
                  Intern Correction Requests
                </CardTitle>
                <CardDescription>
                  Review missed or accidental scan requests submitted by interns. Approving applies an audited manual or correction scan.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-auto">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="search"
                    aria-label="Search correction requests"
                    value={correctionSearch}
                    onChange={(e) => {
                      setCorrectionSearch(e.target.value);
                      setCorrectionPage(1);
                    }}
                    placeholder="Search name, ID, or ref #..."
                    className="w-full min-w-0 rounded-lg border border-border bg-background py-1.5 pr-3 pl-8 text-sm focus:border-primary focus:outline-none sm:w-56"
                  />
                </div>
                <select
                  aria-label="Filter correction requests by status"
                  value={correctionStatus}
                  onChange={(e) => {
                    setCorrectionStatus(
                      e.target.value as CorrectionRequestStatus | "",
                    );
                    setCorrectionPage(1);
                  }}
                  className="cursor-pointer rounded-lg border border-border bg-background px-3 py-1.5 text-sm focus:border-primary focus:outline-none"
                >
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="">All Statuses</option>
                </select>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {correctionRequestsQuery.isPending ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Loading correction requests...
              </p>
            ) : correctionRequestsQuery.isError ? (
              <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
                Unable to load correction requests.
              </div>
            ) : (correctionRequestsQuery.data?.data ?? []).length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No correction requests match the current filter.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                      <th scope="col" className="py-2 pr-3">Intern</th>
                      <th scope="col" className="py-2 pr-3">Date</th>
                      <th scope="col" className="py-2 pr-3">Session</th>
                      <th scope="col" className="py-2 pr-3">Change (Before → After)</th>
                      <th scope="col" className="py-2 pr-3">Reason</th>
                      <th scope="col" className="py-2 pr-3">Status</th>
                      <th scope="col" className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {(correctionRequestsQuery.data?.data ?? []).map((item) => {
                      const badge = CORRECTION_STATUS_BADGE[item.status];
                      return (
                        <tr key={item.id} className="align-top">
                          <td className="py-2.5 pr-3">
                            <div className="font-medium text-foreground">
                              {item.intern?.full_name ?? "Intern"}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                              <span>{item.intern?.intern_code ?? "—"}</span>
                              {item.reference_number && (
                                <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                                  {item.reference_number}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 pr-3 whitespace-nowrap text-xs text-foreground">
                            {formatManilaDate(item.work_date)}
                          </td>
                          <td className="py-2.5 pr-3 whitespace-nowrap text-xs text-foreground">
                            {SESSION_SHORT_LABELS[item.scan_type]}
                          </td>
                          <td className="py-2.5 pr-3 whitespace-nowrap text-xs font-medium tabular-nums text-foreground">
                            <span className="text-muted-foreground">
                              {item.current_time_display ?? "Missing"}
                            </span>
                            <span className="mx-1 text-muted-foreground">→</span>
                            <span
                              className={
                                item.request_type === "void"
                                  ? "font-semibold text-destructive"
                                  : "text-foreground"
                              }
                            >
                              {item.request_type === "void"
                                ? "Remove / Void"
                                : (item.requested_time_display ?? "—")}
                            </span>
                          </td>
                          <td className="max-w-xs py-2.5 pr-3 text-xs text-muted-foreground">
                            <p>{item.reason}</p>
                            {item.admin_notes && (
                              <p className="mt-1 text-foreground/80">
                                <span className="font-medium">Admin:</span>{" "}
                                {item.admin_notes}
                              </p>
                            )}
                          </td>
                          <td className="py-2.5 pr-3">
                            <Badge className={badge.className}>
                              {badge.label}
                            </Badge>
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            {item.status === "pending" ? (
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() =>
                                    setReviewTarget({
                                      request: item,
                                      mode: "approve",
                                    })
                                  }
                                  className="h-7 cursor-pointer px-2.5 text-xs disabled:cursor-not-allowed"
                                >
                                  Approve
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    setReviewTarget({
                                      request: item,
                                      mode: "reject",
                                    })
                                  }
                                  className="h-7 cursor-pointer px-2.5 text-xs text-destructive hover:text-destructive disabled:cursor-not-allowed"
                                >
                                  Reject
                                </Button>
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                {item.reviewer?.name ?? "Reviewed"}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {correctionRequestsQuery.data?.meta &&
              correctionRequestsQuery.data.meta.last_page > 1 && (
                <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
                  <span>
                    Page {correctionRequestsQuery.data.meta.current_page} of{" "}
                    {correctionRequestsQuery.data.meta.last_page} (
                    {correctionRequestsQuery.data.meta.total} total)
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={correctionPage <= 1}
                      onClick={() =>
                        setCorrectionPage((p) => Math.max(1, p - 1))
                      }
                      className="cursor-pointer disabled:cursor-not-allowed"
                    >
                      Previous
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={
                        correctionPage >=
                        correctionRequestsQuery.data.meta.last_page
                      }
                      onClick={() => setCorrectionPage((p) => p + 1)}
                      className="cursor-pointer disabled:cursor-not-allowed"
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
          </CardContent>
        </Card>
      )}

      {/* Tab: Scan Photos — visual verification gallery & filters (TC-140, TC-147) */}
      {activeTab === "photos" && (
        <Card className="border-border bg-card shadow-xs">
          <CardHeader className="pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">
                  Captured Scan Photos
                </CardTitle>
                <CardDescription>
                  Visually verify webcam photos captured during QR Time-In and Time-Out. Attendance status stays unchanged.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void scanPhotosQuery.refetch()}
                className="cursor-pointer gap-1.5"
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                Refresh
              </Button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  value={photoSearch}
                  onChange={(e) => {
                    setPhotoSearch(e.target.value);
                    setPhotoPage(1);
                  }}
                  placeholder="Search intern name or ID..."
                  aria-label="Search scan photos by intern name or ID"
                  className="h-9 w-full rounded-md border border-input bg-background pr-3 pl-9 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>

              <input
                type="date"
                value={photoDate}
                onChange={(e) => {
                  setPhotoDate(e.target.value);
                  setPhotoPage(1);
                }}
                aria-label="Filter scan photos by date"
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />

              <select
                value={photoSession}
                onChange={(e) => {
                  setPhotoSession(e.target.value);
                  setPhotoPage(1);
                }}
                aria-label="Filter scan photos by session"
                className="h-9 w-full cursor-pointer rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">All Sessions</option>
                <option value="morning_in">Morning Time-In</option>
                <option value="morning_out">Morning Time-Out</option>
                <option value="afternoon_in">Afternoon Time-In</option>
                <option value="afternoon_out">Afternoon Time-Out</option>
              </select>

              <select
                value={photoStatus}
                onChange={(e) => {
                  setPhotoStatus(e.target.value);
                  setPhotoPage(1);
                }}
                aria-label="Filter scan photos by status"
                className="h-9 w-full cursor-pointer rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">All Photo Statuses</option>
                <option value="captured">Photo Captured</option>
                <option value="unverified">Awaiting Visual Check</option>
                <option value="verified">Verified Visually</option>
                <option value="missing">Photo Missing</option>
                <option value="flagged">Flagged for Review</option>
              </select>
            </div>
          </CardHeader>

          <CardContent>
            {scanPhotosQuery.isPending ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Loading scan photos...
              </p>
            ) : scanPhotosQuery.isError ? (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
              >
                {getApiErrorMessage(
                  scanPhotosQuery.error,
                  "Unable to load scan photos.",
                )}
              </div>
            ) : (scanPhotosQuery.data?.data.length ?? 0) === 0 ? (
              <EmptyState
                icon={Camera}
                title="No scan photos found"
                description="QR attendance scans matching your current filters will appear here."
              />
            ) : (
              <div className="space-y-4">
                <div className="overflow-x-auto rounded-lg border border-border">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">Intern</th>
                        <th className="px-4 py-3">Date &amp; Time</th>
                        <th className="px-4 py-3">Session</th>
                        <th className="px-4 py-3">Photo &amp; Verification</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {scanPhotosQuery.data?.data.map((item) => (
                        <tr key={item.scan_id} className="hover:bg-muted/30">
                          <td className="px-4 py-3">
                            <div className="font-medium text-foreground">
                              {item.intern?.full_name ?? "Unknown Intern"}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {item.intern?.intern_code ?? "No ID"}
                            </div>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="font-medium text-foreground">
                              {item.recorded_time}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {formatManilaDate(item.work_date)}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="outline">
                              {item.scan_type_label}
                            </Badge>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {item.verified_at ? (
                                <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
                                  <ShieldCheck className="mr-1 size-3" aria-hidden="true" />
                                  Verified Visually ✓
                                </Badge>
                              ) : item.has_photo ? (
                                <Badge className="bg-sky-100 text-sky-800 hover:bg-sky-100">
                                  Captured
                                </Badge>
                              ) : (
                                <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">
                                  Photo Missing
                                </Badge>
                              )}
                              {item.flagged_for_review && (
                                <Badge className="bg-red-100 text-red-800 hover:bg-red-100">
                                  <Flag className="mr-1 size-3" aria-hidden="true" />
                                  Flagged
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setSelectedPhotoItem(item)}
                              className="cursor-pointer gap-1.5"
                            >
                              <Camera className="size-3.5" aria-hidden="true" />
                              View Photo
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {scanPhotosQuery.data?.meta &&
                  scanPhotosQuery.data.meta.last_page > 1 && (
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        Page {scanPhotosQuery.data.meta.current_page} of{" "}
                        {scanPhotosQuery.data.meta.last_page} (
                        {scanPhotosQuery.data.meta.total} total)
                      </span>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={photoPage <= 1}
                          onClick={() => setPhotoPage((p) => Math.max(1, p - 1))}
                          className="cursor-pointer disabled:cursor-not-allowed"
                        >
                          Previous
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={
                            photoPage >= scanPhotosQuery.data.meta.last_page
                          }
                          onClick={() => setPhotoPage((p) => p + 1)}
                          className="cursor-pointer disabled:cursor-not-allowed"
                        >
                          Next
                        </Button>
                      </div>
                    </div>
                  )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Modals for daily view, manual entry, correction, and special duty arrangements */}
      <InternDailyViewDialog
        open={selectedDay !== null}
        day={selectedDay}
        onClose={() => setSelectedDay(null)}
        onCorrectSlot={(day, scan, session) =>
          setCorrectionTarget({ day, scan, session })
        }
        onAddManualSlot={(internId, workDate, session) =>
          openManualDialog({ internId, date: workDate, session })
        }
        onViewPhoto={(item) => setSelectedPhotoItem(item)}
      />

      <ScanPhotoModal
        open={selectedPhotoItem !== null}
        item={selectedPhotoItem}
        onClose={() => setSelectedPhotoItem(null)}
        onUpdated={(updated) => {
          setSelectedPhotoItem(updated);
          setSelectedDay((prev) => {
            if (!prev) return prev;
            const slotKey = updated.scan_type;
            const existingSlot = prev[slotKey];
            if (!existingSlot || existingSlot.id !== updated.scan_id) {
              return prev;
            }
            return {
              ...prev,
              [slotKey]: {
                ...existingSlot,
                photo: {
                  status: updated.photo_status,
                  has_photo: updated.has_photo,
                  verified_at: updated.verified_at,
                  verified_by_name: updated.verified_by_name,
                  flagged_for_review: updated.flagged_for_review,
                  review_note: updated.review_note,
                },
              },
            };
          });
          void queryClient.invalidateQueries({ queryKey: ["admin", "scan-photos"] });
          void queryClient.invalidateQueries({ queryKey: ["admin", "attendance"] });
        }}
      />

      <ManualAttendanceDialog
        open={manualDialogOpen}
        onClose={() => setManualDialogOpen(false)}
        defaultInternId={manualPrefill.internId ?? null}
        defaultDate={manualPrefill.date ?? null}
        defaultSession={manualPrefill.session ?? null}
        onSaved={(updatedDay) => {
          if (selectedDay && selectedDay.id === updatedDay.id) {
            setSelectedDay(updatedDay);
          }
          setNotice(
            `Recorded manual attendance for ${updatedDay.intern.full_name} on ${formatManilaDate(updatedDay.work_date)}.`,
          );
        }}
      />

      <CorrectAttendanceDialog
        open={correctionTarget !== null}
        day={correctionTarget?.day ?? null}
        scan={correctionTarget?.scan ?? null}
        session={correctionTarget?.session ?? null}
        onClose={() => setCorrectionTarget(null)}
        onSaved={(updatedDay) => {
          if (selectedDay && selectedDay.id === updatedDay.id) {
            setSelectedDay(updatedDay);
          }
          setNotice(
            `Saved attendance correction for ${updatedDay.intern.full_name} on ${formatManilaDate(updatedDay.work_date)}.`,
          );
        }}
      />

      <ArrangementDialog
        open={arrangementDialogOpen}
        onClose={() => setArrangementDialogOpen(false)}
        onSaved={(count) =>
          setNotice(
            `Saved duty schedule for ${count} ${count === 1 ? "entry" : "entries"}.`,
          )
        }
      />

      <ImportLogbookDialog
        open={importDialogOpen}
        onClose={() => setImportDialogOpen(false)}
        onImported={(result) =>
          setNotice(
            `Imported ${result.imported_scans} logbook scan${result.imported_scans === 1 ? "" : "s"} across ${result.valid_rows} row${result.valid_rows === 1 ? "" : "s"}${result.skipped_slots > 0 ? ` (${result.skipped_slots} skipped)` : ""}.`,
          )
        }
      />

      <ReviewCorrectionRequestDialog
        request={reviewTarget?.request ?? null}
        mode={reviewTarget?.mode ?? null}
        onClose={() => setReviewTarget(null)}
        onReviewed={(message) => setNotice(message)}
      />
    </div>
  );
}
