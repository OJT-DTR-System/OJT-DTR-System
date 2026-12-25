import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarRange,
  Camera,
  CheckCircle2,
  ChevronDown,
  Eye,
  Flag,
  Info,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Upload,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  DataTable,
  paginateItems,
  type DataTableColumn,
  type DataTableSortState,
} from "@/components/common/DataTable";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ArrangementDialog } from "@/features/admin/attendance/ArrangementDialog";
import { CorrectAttendanceDialog } from "@/features/admin/attendance/CorrectAttendanceDialog";
import { ImportLogbookDialog } from "@/features/admin/attendance/ImportLogbookDialog";
import { InternDailyViewDialog } from "@/features/admin/attendance/InternDailyViewDialog";
import { ManualAttendanceDialog } from "@/features/admin/attendance/ManualAttendanceDialog";
import { ReviewCorrectionRequestDialog } from "@/features/admin/attendance/ReviewCorrectionRequestDialog";
import { ScanPhotoModal } from "@/features/admin/attendance/ScanPhotoModal";
import { NOTIFICATIONS_QUERY_KEY } from "@/features/notifications/useNotifications";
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
  MissingAttendanceRecord,
} from "@/types/attendance";
import type {
  AttendanceArrangement,
  AttendanceArrangementType,
} from "@/types/schedule";

type AttendanceViewOption = "records" | "missing" | "photos" | "arrangements";
type AttendanceTab = AttendanceViewOption | "corrections";

const VALID_ATTENDANCE_TABS: readonly AttendanceTab[] = [
  "records",
  "missing",
  "photos",
  "arrangements",
  "corrections",
];

/* Parse the ?view= query parameter into a valid AttendanceTab, defaulting to records */
function parseAttendanceTab(value: string | null): AttendanceTab {
  if (value && (VALID_ATTENDANCE_TABS as readonly string[]).includes(value)) {
    return value as AttendanceTab;
  }
  return "records";
}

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
  excused: {
    label: "Excused",
    className: "bg-indigo-100 text-indigo-800 hover:bg-indigo-100",
  },
};

const TAB_HEADER_META: Record<
  AttendanceTab,
  { title: string; description: string }
> = {
  records: {
    title: "Daily Attendance",
    description:
      "Review daily time records, manual entries, and audited scan corrections.",
  },
  missing: {
    title: "Missing & Incomplete",
    description:
      "Active interns with missing session scans or no attendance logged for the selected date.",
  },
  photos: {
    title: "Scan Photos",
    description:
      "Review webcam photos captured during QR Time-In and Time-Out.",
  },
  arrangements: {
    title: "Half-Day & Special Duty",
    description:
      "Manage per-date Morning Only, Afternoon Only, or Full Day intern schedules.",
  },
  corrections: {
    title: "Correction Requests",
    description:
      "Review and approve or reject intern attendance correction requests.",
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
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseAttendanceTab(searchParams.get("view"));
  const [lastAttendanceView, setLastAttendanceView] =
    useState<AttendanceViewOption>(() =>
      activeTab === "corrections" ? "records" : activeTab,
    );
  const [notice, setNotice] = useState<string | null>(null);

  /* Switch the active view and persist it in the ?view= URL query parameter */
  const selectTab = useCallback(
    (next: AttendanceTab) => {
      if (next !== "corrections") {
        setLastAttendanceView(next);
      } else if (activeTab !== "corrections") {
        setLastAttendanceView(activeTab);
      }
      setSearchParams(
        (prev) => {
          const updated = new URLSearchParams(prev);
          if (next === "records") {
            updated.delete("view");
          } else {
            updated.set("view", next);
          }
          return updated;
        },
        { replace: true },
      );
    },
    [activeTab, setSearchParams],
  );

  /* Tab 1: Attendance Records filter, sort & pagination state */
  const [recordSearch, setRecordSearch] = useState("");
  const [recordDate, setRecordDate] = useState("");
  const [recordStatus, setRecordStatus] = useState("");
  const [recordPage, setRecordPage] = useState(1);
  const [recordPerPage, setRecordPerPage] = useState(10);
  const [recordSort, setRecordSort] = useState<DataTableSortState | null>(null);

  /* Tab 2: Missing / Incomplete filter & client pagination state */
  const [missingDate, setMissingDate] = useState(getTodayManilaDate);
  const [missingSearch, setMissingSearch] = useState("");
  const [missingPage, setMissingPage] = useState(1);
  const [missingPerPage, setMissingPerPage] = useState(10);

  /* Tab 3: Scan Photos filter, pagination & modal state (TC-140, TC-147) */
  const [photoSearch, setPhotoSearch] = useState("");
  const [photoDate, setPhotoDate] = useState("");
  const [photoSession, setPhotoSession] = useState("");
  const [photoStatus, setPhotoStatus] = useState("");
  const [photoPage, setPhotoPage] = useState(1);
  const [photoPerPage, setPhotoPerPage] = useState(10);
  const [selectedPhotoItem, setSelectedPhotoItem] =
    useState<AdminScanPhotoItem | null>(null);

  /* Tab 4: Half-Day & Special Duty filter & pagination state */
  const [arrangementFromDate, setArrangementFromDate] = useState("");
  const [arrangementToDate, setArrangementToDate] = useState("");
  const [arrangementPage, setArrangementPage] = useState(1);
  const [arrangementPerPage, setArrangementPerPage] = useState(10);

  /* Tab 5: Intern Correction Requests filter, pagination & review dialog state */
  const [correctionStatus, setCorrectionStatus] = useState<
    CorrectionRequestStatus | ""
  >("pending");
  const [correctionSearch, setCorrectionSearch] = useState("");
  const [correctionPage, setCorrectionPage] = useState(1);
  const [correctionPerPage, setCorrectionPerPage] = useState(10);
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

  /* Map UI column keys to server-supported sort fields for cross-page chronological sorting (TC-136) */
  const serverSortBy =
    recordSort?.key === "work_date"
      ? "work_date"
      : recordSort?.key === "hours"
        ? "rendered_minutes"
        : recordSort?.key === "status"
          ? "status"
          : undefined;
  const serverSortDir = serverSortBy ? recordSort?.direction : undefined;

  /* Queries scoped per active tab to avoid unnecessary requests */
  const recordsQuery = useQuery({
    queryKey: [
      "admin",
      "attendance",
      {
        recordSearch,
        recordDate,
        recordStatus,
        recordPage,
        recordPerPage,
        serverSortBy,
        serverSortDir,
      },
    ],
    queryFn: () =>
      attendanceApi.listAdminAttendance({
        search: recordSearch || undefined,
        date: recordDate || undefined,
        status: recordStatus || undefined,
        sort_by: serverSortBy,
        sort_dir: serverSortDir,
        page: recordPage,
        per_page: recordPerPage,
      }),
    enabled: activeTab === "records",
  });

  const correctionRequestsQuery = useQuery({
    queryKey: [
      "admin",
      "correction-requests",
      { correctionStatus, correctionSearch, correctionPage, correctionPerPage },
    ],
    queryFn: () =>
      attendanceApi.listAdminCorrectionRequests({
        status: correctionStatus || undefined,
        search: correctionSearch || undefined,
        page: correctionPage,
        per_page: correctionPerPage,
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

  /* Quick 1-click approve and bulk approve state/mutations for pending correction requests */
  const [selectedCorrectionIds, setSelectedCorrectionIds] = useState<number[]>([]);
  const [approvingCorrectionId, setApprovingCorrectionId] = useState<number | null>(null);

  useEffect(() => {
    setSelectedCorrectionIds([]);
  }, [correctionStatus, correctionSearch, correctionPage, activeTab]);

  const quickApproveMutation = useMutation({
    mutationFn: (id: number) => attendanceApi.approveCorrectionRequest(id, {}),
    onMutate: (id) => {
      setApprovingCorrectionId(id);
    },
    onSuccess: async (_updated, id) => {
      setSelectedCorrectionIds((prev) => prev.filter((itemId) => itemId !== id));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "correction-requests"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "attendance"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "attendance-missing"] }),
        queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_QUERY_KEY }),
      ]);
      const message = "Correction request approved and attendance updated.";
      setNotice(message);
      toast.success({
        title: "Correction approved",
        description: message,
      });
    },
    onError: (err) => {
      const message = getApiErrorMessage(
        err,
        "Unable to approve correction request.",
      );
      toast.error({ title: "Approval failed", description: message });
    },
    onSettled: () => {
      setApprovingCorrectionId(null);
    },
  });

  const bulkApproveMutation = useMutation({
    mutationFn: (ids: number[]) => attendanceApi.bulkApproveCorrectionRequests(ids),
    onSuccess: async (result) => {
      setSelectedCorrectionIds([]);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "correction-requests"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "attendance"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "attendance-missing"] }),
        queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_QUERY_KEY }),
      ]);
      const skippedText =
        result.skipped_ids.length > 0
          ? ` (${result.skipped_ids.length} skipped)`
          : "";
      const message = `Approved ${result.approved_count} correction request${result.approved_count === 1 ? "" : "s"}${skippedText}.`;
      setNotice(message);
      toast.success({
        title: "Bulk approval complete",
        description: message,
      });
    },
    onError: (err) => {
      const message = getApiErrorMessage(
        err,
        "Unable to bulk approve selected correction requests.",
      );
      toast.error({ title: "Bulk approval failed", description: message });
    },
  });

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
      { photoSearch, photoDate, photoSession, photoStatus, photoPage, photoPerPage },
    ],
    queryFn: () =>
      scanPhotosApi.list({
        search: photoSearch || undefined,
        date: photoDate || undefined,
        scan_type: photoSession || undefined,
        photo_status: photoStatus || undefined,
        page: photoPage,
        per_page: photoPerPage,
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
        perPage: arrangementPerPage,
      },
    ],
    queryFn: () =>
      arrangementsApi.list({
        from: arrangementFromDate || undefined,
        to: arrangementToDate || undefined,
        page: arrangementPage,
        per_page: arrangementPerPage,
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
  const pagedMissing = useMemo(
    () => paginateItems(missingData?.records ?? [], missingPage, missingPerPage),
    [missingData?.records, missingPage, missingPerPage],
  );
  const arrangements = arrangementsQuery.data?.data ?? [];
  const arrangementsMeta = arrangementsQuery.data?.meta;
  const correctionRequests = correctionRequestsQuery.data?.data ?? [];
  const correctionMeta = correctionRequestsQuery.data?.meta;
  const scanPhotos = scanPhotosQuery.data?.data ?? [];
  const scanPhotosMeta = scanPhotosQuery.data?.meta;

  const todayManila = getTodayManilaDate();
  const hasRecordFilters = Boolean(
    recordSearch.trim() || recordDate || recordStatus,
  );
  const hasMissingFilters = Boolean(
    missingSearch.trim() || missingDate !== todayManila,
  );
  const hasCorrectionFilters = Boolean(
    correctionSearch.trim() || correctionStatus !== "pending",
  );

  /* Column definitions for all five AttendancePage DataTables */
  const recordColumns = useMemo<DataTableColumn<AdminAttendanceDay>[]>(
    () => [
      {
        key: "work_date",
        header: "Date",
        sortable: true,
        sortValue: (day) => day.work_date,
        headerClassName: "w-[14%] pl-3.5 pr-2",
        className:
          "w-[14%] pl-3.5 pr-2 font-medium whitespace-nowrap tabular-nums text-foreground",
        render: (day) => formatManilaDate(day.work_date),
      },
      {
        key: "intern",
        header: "Intern",
        sortable: true,
        sortValue: (day) => day.intern.full_name,
        headerClassName: "w-[20%] px-2",
        className: "w-[20%] px-2 overflow-hidden",
        render: (day) => (
          <div className="min-w-0">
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
          </div>
        ),
      },
      {
        key: "morning_in",
        header: "AM In",
        headerTitle: "Morning Time-In",
        sortable: true,
        sortValue: (day) => day.morning_in?.recorded_at ?? null,
        headerClassName: "w-[10%] px-2",
        className: "w-[10%] px-2 whitespace-nowrap tabular-nums",
        render: (day) => <ScanSlotCell slot={day.morning_in} />,
      },
      {
        key: "morning_out",
        header: "AM Out",
        headerTitle: "Morning Time-Out",
        sortable: true,
        sortValue: (day) => day.morning_out?.recorded_at ?? null,
        headerClassName: "w-[10%] px-2",
        className: "w-[10%] px-2 whitespace-nowrap tabular-nums",
        render: (day) => <ScanSlotCell slot={day.morning_out} />,
      },
      {
        key: "afternoon_in",
        header: "PM In",
        headerTitle: "Afternoon Time-In",
        sortable: true,
        sortValue: (day) => day.afternoon_in?.recorded_at ?? null,
        headerClassName: "w-[10%] px-2",
        className: "w-[10%] px-2 whitespace-nowrap tabular-nums",
        render: (day) => <ScanSlotCell slot={day.afternoon_in} />,
      },
      {
        key: "afternoon_out",
        header: "PM Out",
        headerTitle: "Afternoon Time-Out",
        sortable: true,
        sortValue: (day) => day.afternoon_out?.recorded_at ?? null,
        headerClassName: "w-[10%] px-2",
        className: "w-[10%] px-2 whitespace-nowrap tabular-nums",
        render: (day) => <ScanSlotCell slot={day.afternoon_out} />,
      },
      {
        key: "hours",
        header: "Hours",
        sortable: true,
        sortValue: (day) => day.rendered_minutes,
        headerClassName: "w-[9%] px-2",
        className:
          "w-[9%] px-2 font-medium whitespace-nowrap tabular-nums text-foreground",
        render: (day) => {
          const renderedDuration = formatDurationMinutes(day.rendered_minutes);
          const undertimeMinutes = day.undertime_minutes ?? 0;
          const undertimeDuration =
            undertimeMinutes > 0
              ? formatDurationMinutes(undertimeMinutes)
              : null;
          return (
            <>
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
            </>
          );
        },
      },
      {
        key: "status",
        header: "Status",
        sortable: true,
        sortValue: (day) => day.status,
        headerClassName: "w-[11%] px-2",
        className: "w-[11%] px-2 whitespace-nowrap",
        render: (day) => {
          const badge = STATUS_BADGE[day.status];
          return (
            <Badge className={`px-1.5 text-[11px] ${badge.className}`}>
              {badge.label}
            </Badge>
          );
        },
      },
      {
        key: "actions",
        header: "",
        align: "right",
        headerClassName: "w-[6%] pl-2 pr-3.5",
        className: "w-[6%] pl-2 pr-3.5 whitespace-nowrap",
        render: (day) => (
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={(event) => {
              event.stopPropagation();
              setSelectedDay(day);
            }}
            aria-label={`View day for ${day.intern.full_name}`}
            title="View day"
            className="cursor-pointer"
          >
            <Eye className="size-3.5" />
          </Button>
        ),
      },
    ],
    [],
  );

  const missingColumns = useMemo<DataTableColumn<MissingAttendanceRecord>[]>(
    () => [
      {
        key: "intern",
        header: "Intern",
        sortable: true,
        sortValue: (item) => item.intern.full_name,
        render: (item) => (
          <div>
            <div className="font-medium text-foreground">
              {item.intern.full_name}
            </div>
            {item.intern.intern_code && (
              <div className="text-xs text-muted-foreground">
                {item.intern.intern_code}
              </div>
            )}
          </div>
        ),
      },
      {
        key: "arrangement",
        header: "Arrangement",
        sortable: true,
        sortValue: (item) => item.arrangement,
        className: "whitespace-nowrap",
        render: (item) => {
          const arrBadge = ARRANGEMENT_BADGE[item.arrangement];
          return (
            <Badge className={`px-1.5 text-[11px] ${arrBadge.className}`}>
              {arrBadge.label}
            </Badge>
          );
        },
      },
      {
        key: "status",
        header: "Status",
        sortable: true,
        sortValue: (item) => item.status,
        className: "whitespace-nowrap",
        render: (item) => {
          const statusBadge = STATUS_BADGE[item.status];
          return (
            <Badge className={`px-1.5 text-[11px] ${statusBadge.className}`}>
              {statusBadge.label}
            </Badge>
          );
        },
      },
      {
        key: "missing_sessions",
        header: "Missing Sessions",
        render: (item) => (
          <div className="flex flex-wrap gap-1.5">
            {item.missing_sessions.map((session) => (
              <Badge key={session} variant="outline" className="text-xs">
                {SESSION_SHORT_LABELS[session]}
              </Badge>
            ))}
          </div>
        ),
      },
      {
        key: "action",
        header: "Action",
        align: "right",
        className: "whitespace-nowrap",
        render: (item) => {
          const firstMissing = item.missing_sessions[0] ?? "morning_in";
          return (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                openManualDialog({
                  internId: item.intern.id,
                  date: missingData?.date ?? missingDate,
                  session: firstMissing,
                })
              }
              className="cursor-pointer"
            >
              <Plus className="size-3.5" />
              Add Manual
            </Button>
          );
        },
      },
    ],
    [missingData?.date, missingDate],
  );

  const arrangementColumns = useMemo<DataTableColumn<AttendanceArrangement>[]>(
    () => [
      {
        key: "work_date",
        header: "Date",
        sortable: true,
        sortValue: (row) => row.work_date,
        className: "font-medium whitespace-nowrap tabular-nums text-foreground",
        render: (row) => formatManilaDate(row.work_date),
      },
      {
        key: "intern",
        header: "Intern",
        sortable: true,
        sortValue: (row) => row.intern?.full_name ?? "",
        render: (row) => (
          <div>
            <div className="font-medium text-foreground">
              {row.intern?.full_name ?? `Intern #${row.intern_profile_id}`}
            </div>
            {row.intern?.intern_code && (
              <div className="text-xs text-muted-foreground">
                {row.intern.intern_code}
              </div>
            )}
          </div>
        ),
      },
      {
        key: "arrangement",
        header: "Duty Session",
        sortable: true,
        sortValue: (row) => row.arrangement,
        className: "whitespace-nowrap",
        render: (row) => {
          const badge = ARRANGEMENT_BADGE[row.arrangement];
          return (
            <Badge className={`px-1.5 text-[11px] ${badge.className}`}>
              {badge.label}
            </Badge>
          );
        },
      },
      {
        key: "reason",
        header: "Reason",
        className: "break-words text-muted-foreground",
        render: (row) => row.reason ?? "—",
      },
      {
        key: "set_by",
        header: "Set By",
        sortable: true,
        sortValue: (row) => row.updated_at ?? "",
        className: "whitespace-nowrap text-xs text-muted-foreground",
        render: (row) => (
          <div>
            <div>{row.setter?.name ?? "Admin"}</div>
            <div>{formatManilaDateTime(row.updated_at)}</div>
          </div>
        ),
      },
    ],
    [],
  );

  const pendingCorrectionIdsOnPage = useMemo(
    () =>
      correctionRequests
        .filter((item) => item.status === "pending")
        .map((item) => item.id),
    [correctionRequests],
  );

  const allPendingSelected =
    pendingCorrectionIdsOnPage.length > 0 &&
    pendingCorrectionIdsOnPage.every((id) => selectedCorrectionIds.includes(id));

  const toggleCorrectionSelection = useCallback((id: number) => {
    setSelectedCorrectionIds((prev) =>
      prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id],
    );
  }, []);

  const toggleSelectAllPending = useCallback(() => {
    setSelectedCorrectionIds((prev) => {
      const allSelected =
        pendingCorrectionIdsOnPage.length > 0 &&
        pendingCorrectionIdsOnPage.every((id) => prev.includes(id));
      return allSelected ? [] : [...pendingCorrectionIdsOnPage];
    });
  }, [pendingCorrectionIdsOnPage]);

  const correctionColumns = useMemo<
    DataTableColumn<AttendanceCorrectionRequest>[]
  >(
    () => [
      {
        key: "select",
        header: "",
        headerClassName: "w-8",
        className: "w-8 align-top",
        render: (item) =>
          item.status === "pending" ? (
            <input
              type="checkbox"
              aria-label={`Select correction request ${item.reference_number ?? item.id}`}
              checked={selectedCorrectionIds.includes(item.id)}
              onChange={() => toggleCorrectionSelection(item.id)}
              disabled={bulkApproveMutation.isPending}
              className="mt-1 size-3.5 cursor-pointer rounded border-border accent-primary disabled:cursor-not-allowed"
            />
          ) : null,
      },
      {
        key: "intern",
        header: "Intern",
        sortable: true,
        sortValue: (item) => item.intern?.full_name ?? "",
        className: "align-top",
        render: (item) => (
          <div>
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
          </div>
        ),
      },
      {
        key: "work_date",
        header: "Date",
        sortable: true,
        sortValue: (item) => item.work_date,
        className: "align-top whitespace-nowrap text-xs tabular-nums text-foreground",
        render: (item) => formatManilaDate(item.work_date),
      },
      {
        key: "scan_type",
        header: "Session",
        sortable: true,
        sortValue: (item) => item.scan_type,
        className: "align-top whitespace-nowrap text-xs text-foreground",
        render: (item) => SESSION_SHORT_LABELS[item.scan_type],
      },
      {
        key: "change",
        header: "Change (Before → After)",
        className: "align-top text-xs font-medium tabular-nums text-foreground",
        render: (item) => (
          <div className="space-y-1">
            <div className="whitespace-nowrap">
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
            </div>
            {item.day_summary && (
              <div
                aria-label="Full day attendance slots"
                className="flex flex-wrap items-center gap-1 text-[11px] font-normal tabular-nums text-muted-foreground"
              >
                {(
                  [
                    { key: "morning_in", label: "AM In" },
                    { key: "morning_out", label: "AM Out" },
                    { key: "afternoon_in", label: "PM In" },
                    { key: "afternoon_out", label: "PM Out" },
                  ] as const
                ).map((slotMeta) => {
                  const isTarget = item.scan_type === slotMeta.key;
                  const value = item.day_summary?.[slotMeta.key] ?? "—";
                  return (
                    <span
                      key={slotMeta.key}
                      className={
                        isTarget
                          ? "rounded bg-primary/10 px-1.5 py-0.5 font-semibold text-primary"
                          : "rounded bg-muted/60 px-1.5 py-0.5 text-muted-foreground"
                      }
                    >
                      {slotMeta.label}: {value}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        ),
      },
      {
        key: "reason",
        header: "Reason",
        className: "max-w-xs align-top text-xs text-muted-foreground",
        render: (item) => (
          <div>
            <p>{item.reason}</p>
            {item.admin_notes && (
              <p className="mt-1 text-foreground/80">
                <span className="font-medium">Admin:</span> {item.admin_notes}
              </p>
            )}
          </div>
        ),
      },
      {
        key: "status",
        header: "Status",
        className: "align-top whitespace-nowrap",
        render: (item) => {
          const badge = CORRECTION_STATUS_BADGE[item.status];
          return <Badge className={badge.className}>{badge.label}</Badge>;
        },
      },
      {
        key: "actions",
        header: "Actions",
        align: "right",
        className: "align-top whitespace-nowrap",
        render: (item) =>
          item.status === "pending" ? (
            <div className="inline-flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                disabled={
                  quickApproveMutation.isPending ||
                  bulkApproveMutation.isPending
                }
                onClick={() => quickApproveMutation.mutate(item.id)}
                className="h-7 cursor-pointer px-2.5 text-xs disabled:cursor-not-allowed"
              >
                {approvingCorrectionId === item.id ? "Approving..." : "Approve"}
              </Button>
              <Button
                type="button"
                size="icon-xs"
                variant="outline"
                aria-label="Edit time and approve"
                title="Adjust time or add notes before approving"
                disabled={
                  quickApproveMutation.isPending ||
                  bulkApproveMutation.isPending
                }
                onClick={() =>
                  setReviewTarget({
                    request: item,
                    mode: "approve",
                  })
                }
                className="h-7 w-7 cursor-pointer disabled:cursor-not-allowed"
              >
                <Pencil className="size-3.5" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={
                  quickApproveMutation.isPending ||
                  bulkApproveMutation.isPending
                }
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
          ),
      },
    ],
    [
      approvingCorrectionId,
      bulkApproveMutation.isPending,
      quickApproveMutation,
      selectedCorrectionIds,
      toggleCorrectionSelection,
    ],
  );

  const photoColumns = useMemo<DataTableColumn<AdminScanPhotoItem>[]>(
    () => [
      {
        key: "intern",
        header: "Intern",
        sortable: true,
        sortValue: (item) => item.intern?.full_name ?? "",
        render: (item) => (
          <div>
            <div className="font-medium text-foreground">
              {item.intern?.full_name ?? "Unknown Intern"}
            </div>
            <div className="text-xs text-muted-foreground">
              {item.intern?.intern_code ?? "No ID"}
            </div>
          </div>
        ),
      },
      {
        key: "recorded_time",
        header: "Date & Time",
        sortable: true,
        sortValue: (item) => item.recorded_at,
        className: "whitespace-nowrap text-xs tabular-nums",
        render: (item) => (
          <span className="inline-flex items-center gap-1.5">
            <span className="font-medium text-foreground">
              {item.recorded_time}
            </span>
            <span className="text-muted-foreground" aria-hidden="true">
              ·
            </span>
            <span className="text-muted-foreground">
              {formatManilaDate(item.work_date)}
            </span>
          </span>
        ),
      },
      {
        key: "session",
        header: "Session",
        sortable: true,
        sortValue: (item) => item.scan_type,
        className: "whitespace-nowrap text-xs font-medium text-foreground/85",
        render: (item) => item.scan_type_label,
      },
      {
        key: "verification",
        header: "Photo Status",
        render: (item) => (
          <div className="flex flex-wrap items-center gap-1.5">
            {item.has_photo ? (
              <Badge className="bg-sky-100 text-sky-800 hover:bg-sky-100">
                Captured
              </Badge>
            ) : (
              <Badge
                title={item.review_note ?? undefined}
                className="bg-amber-100 text-amber-800 hover:bg-amber-100"
              >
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
        ),
      },
      {
        key: "action",
        header: "Action",
        align: "right",
        className: "whitespace-nowrap",
        render: (item) =>
          item.has_photo ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelectedPhotoItem(item)}
              className="h-7 cursor-pointer gap-1.5 px-2.5 text-xs"
            >
              <Camera className="size-3.5" aria-hidden="true" />
              View Photo
            </Button>
          ) : (
            <span className="text-xs text-muted-foreground">No photo</span>
          ),
      },
    ],
    [],
  );

  const headerMeta = TAB_HEADER_META[activeTab];
  const hasPhotoFilters = Boolean(
    photoSearch.trim() || photoDate || photoSession || photoStatus,
  );

  return (
    <div className="flex flex-col gap-2.5 sm:h-[calc(100dvh-5.5rem)]">
      <div className="shrink-0">
        <PageHeader
          title={headerMeta.title}
          description={headerMeta.description}
          actions={
            <>
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label="More attendance actions"
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground shadow-xs transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>More</span>
                  <ChevronDown
                    className="size-3.5 text-muted-foreground transition-transform in-data-popup-open:rotate-180"
                    aria-hidden="true"
                  />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {activeTab === "arrangements" ? (
                    <DropdownMenuItem onClick={() => openManualDialog()}>
                      <Plus className="size-3.5" aria-hidden="true" />
                      Add Manual Entry
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem
                      onClick={() => setArrangementDialogOpen(true)}
                    >
                      <CalendarRange className="size-3.5" aria-hidden="true" />
                      Half-Day / Special Duty
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={() => setImportDialogOpen(true)}>
                    <Upload className="size-3.5" aria-hidden="true" />
                    Import Logbook
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              {activeTab === "arrangements" ? (
                <Button
                  type="button"
                  size="sm"
                  aria-label="Set Half-Day / Special Duty"
                  onClick={() => setArrangementDialogOpen(true)}
                  className="h-8 cursor-pointer gap-1.5 px-3 text-xs shadow-xs"
                >
                  <CalendarRange className="size-3.5" aria-hidden="true" />
                  Half-Day / Special Duty
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => openManualDialog()}
                  className="h-8 cursor-pointer gap-1.5 px-3 text-xs shadow-xs"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  Add Manual Entry
                </Button>
              )}
            </>
          }
        />
      </div>

      {notice && (
        <div
          role="status"
          className="flex shrink-0 items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900"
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

      {/* Unified single-card workspace: Left-anchored search & view filters + right-side view switcher & Correction Requests toggle */}
      <section className="flex min-h-[260px] flex-1 flex-col overflow-hidden rounded-xl border border-border/80 bg-card">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-card px-3.5 py-2">
          {/* Left side: Search bar first, followed by view-specific single-row filters */}
          <div className="flex flex-1 flex-wrap items-center gap-2">
            {activeTab === "records" && (
              <>
                <div className="relative w-full sm:w-56">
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
                    className="h-8 w-full min-w-0 rounded-lg border border-border/80 bg-background pr-3 pl-8 text-xs focus:border-primary focus:outline-none"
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
                  className="h-8 rounded-lg border border-border/80 bg-background px-2.5 text-xs tabular-nums focus:border-primary focus:outline-none"
                />
                <select
                  aria-label="Filter by status"
                  value={recordStatus}
                  onChange={(e) => {
                    setRecordStatus(e.target.value);
                    setRecordPage(1);
                  }}
                  className="h-8 cursor-pointer rounded-lg border border-border/80 bg-background px-2.5 text-xs focus:border-primary focus:outline-none"
                >
                  <option value="">All Statuses</option>
                  <option value="present">Present</option>
                  <option value="late">Late</option>
                  <option value="undertime">Undertime</option>
                  <option value="half_day">Half Day</option>
                  <option value="incomplete">Incomplete</option>
                  <option value="absent">Absent</option>
                  <option value="excused">Excused</option>
                </select>
                {hasRecordFilters && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setRecordSearch("");
                      setRecordDate("");
                      setRecordStatus("");
                      setRecordPage(1);
                    }}
                    className="h-8 cursor-pointer text-xs"
                  >
                    Clear
                  </Button>
                )}
              </>
            )}

            {activeTab === "missing" && (
              <>
                <div className="relative w-full sm:w-56">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="search"
                    aria-label="Search missing attendance"
                    value={missingSearch}
                    onChange={(e) => {
                      setMissingSearch(e.target.value);
                      setMissingPage(1);
                    }}
                    placeholder="Search name or intern ID..."
                    className="h-8 w-full min-w-0 rounded-lg border border-border/80 bg-background pr-3 pl-8 text-xs focus:border-primary focus:outline-none"
                  />
                </div>
                <input
                  type="date"
                  aria-label="Missing attendance date"
                  value={missingDate}
                  onChange={(e) => {
                    setMissingDate(e.target.value);
                    setMissingPage(1);
                  }}
                  className="h-8 rounded-lg border border-border/80 bg-background px-2.5 text-xs tabular-nums focus:border-primary focus:outline-none"
                />
                {hasMissingFilters && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setMissingSearch("");
                      setMissingDate(getTodayManilaDate());
                      setMissingPage(1);
                    }}
                    className="h-8 cursor-pointer text-xs"
                  >
                    Clear
                  </Button>
                )}
              </>
            )}

            {activeTab === "arrangements" && (
              <>
                <input
                  type="date"
                  aria-label="Filter from date"
                  value={arrangementFromDate}
                  onChange={(e) => {
                    setArrangementFromDate(e.target.value);
                    setArrangementPage(1);
                  }}
                  className="h-8 rounded-lg border border-border/80 bg-background px-2.5 text-xs tabular-nums focus:border-primary focus:outline-none"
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
                  className="h-8 rounded-lg border border-border/80 bg-background px-2.5 text-xs tabular-nums focus:border-primary focus:outline-none"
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
                    className="h-8 cursor-pointer text-xs"
                  >
                    Clear
                  </Button>
                )}
              </>
            )}

            {activeTab === "corrections" && (
              <>
                <div className="relative w-full sm:w-56">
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
                    className="h-8 w-full min-w-0 rounded-lg border border-border/80 bg-background pr-3 pl-8 text-xs focus:border-primary focus:outline-none"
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
                  className="h-8 cursor-pointer rounded-lg border border-border/80 bg-background px-2.5 text-xs focus:border-primary focus:outline-none"
                >
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="">All Statuses</option>
                </select>
                {hasCorrectionFilters && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setCorrectionSearch("");
                      setCorrectionStatus("pending");
                      setCorrectionPage(1);
                    }}
                    className="h-8 cursor-pointer text-xs"
                  >
                    Clear
                  </Button>
                )}
                {pendingCorrectionIdsOnPage.length > 0 && (
                  <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border/80 bg-background px-2.5 text-xs text-foreground select-none hover:bg-muted/50">
                    <input
                      type="checkbox"
                      aria-label="Select all pending requests on page"
                      checked={allPendingSelected}
                      onChange={toggleSelectAllPending}
                      disabled={bulkApproveMutation.isPending}
                      className="size-3.5 cursor-pointer rounded border-border accent-primary disabled:cursor-not-allowed"
                    />
                    <span>Select all</span>
                  </label>
                )}
              </>
            )}

            {activeTab === "photos" && (
              <>
                <div className="relative w-full sm:w-56">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="search"
                    value={photoSearch}
                    onChange={(e) => {
                      setPhotoSearch(e.target.value);
                      setPhotoPage(1);
                    }}
                    placeholder="Search intern name or ID..."
                    aria-label="Search scan photos by intern name or ID"
                    className="h-8 w-full rounded-lg border border-border/80 bg-background pr-3 pl-8 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                  className="h-8 rounded-lg border border-border/80 bg-background px-2.5 text-xs tabular-nums text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />

                <select
                  value={photoSession}
                  onChange={(e) => {
                    setPhotoSession(e.target.value);
                    setPhotoPage(1);
                  }}
                  aria-label="Filter scan photos by session"
                  className="h-8 cursor-pointer rounded-lg border border-border/80 bg-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                  className="h-8 cursor-pointer rounded-lg border border-border/80 bg-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">All Photo Statuses</option>
                  <option value="captured">Photo Captured</option>
                  <option value="missing">Photo Missing</option>
                  <option value="flagged">Flagged for Review</option>
                </select>

                {hasPhotoFilters && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setPhotoSearch("");
                      setPhotoDate("");
                      setPhotoSession("");
                      setPhotoStatus("");
                      setPhotoPage(1);
                    }}
                    className="h-8 cursor-pointer text-xs"
                  >
                    Clear
                  </Button>
                )}

                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  onClick={() => void scanPhotosQuery.refetch()}
                  aria-label="Refresh scan photos"
                  title="Refresh scan photos"
                  className="h-8 w-8 shrink-0 cursor-pointer"
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                </Button>
              </>
            )}
          </div>

          {/* Right side: Primary attendance view switcher dropdown + standalone Correction Requests toggle */}
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <select
              aria-label="Attendance view"
              value={activeTab === "corrections" ? "" : activeTab}
              onChange={(e) => {
                const next = e.target.value as AttendanceViewOption | "";
                if (!next) return;
                selectTab(next);
              }}
              className={
                activeTab === "corrections"
                  ? "h-8 cursor-pointer rounded-lg border border-border/80 bg-background px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  : "h-8 cursor-pointer rounded-lg border border-primary/35 bg-primary/5 px-2.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              }
            >
              {activeTab === "corrections" && (
                <option value="" disabled hidden>
                  Attendance Views
                </option>
              )}
              <option value="records">Attendance Records</option>
              <option value="missing">Missing / Incomplete</option>
              <option value="photos">Scan Photos</option>
              <option value="arrangements">Half-Day &amp; Special Duty</option>
            </select>

            <button
              type="button"
              aria-pressed={activeTab === "corrections"}
              onClick={() =>
                selectTab(
                  activeTab === "corrections"
                    ? lastAttendanceView
                    : "corrections",
                )
              }
              className={
                activeTab === "corrections"
                  ? "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-primary/35 bg-primary/5 px-2.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 focus:outline-none focus:ring-2 focus:ring-primary/20"
                  : "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border/80 bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/60 focus:outline-none focus:ring-2 focus:ring-primary/20"
              }
            >
              <span>Correction Requests</span>
              {pendingCorrectionCount > 0 && (
                <span
                  className={
                    activeTab === "corrections"
                      ? "inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground tabular-nums"
                      : "inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-100 px-1 text-[10px] font-semibold text-amber-800 tabular-nums"
                  }
                >
                  {pendingCorrectionCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Active view body */}
        {activeTab === "records" && (
          <DataTable
            columns={recordColumns}
            data={records}
            rowKey={(day) => day.id}
            onRowClick={(day) => setSelectedDay(day)}
            tableClassName="min-w-[860px] lg:min-w-0 lg:table-fixed"
            density="compact"
            fillHeight
            sortState={recordSort}
            manualSort={Boolean(serverSortBy)}
            onSortChange={(next) => {
              setRecordSort(next);
              setRecordPage(1);
            }}
            isLoading={recordsQuery.isLoading}
            error={
              recordsQuery.isError
                ? getApiErrorMessage(
                    recordsQuery.error,
                    "Failed to load attendance records.",
                  )
                : null
            }
            onRetry={() => void recordsQuery.refetch()}
            pagination={recordsMeta}
            onPageChange={setRecordPage}
            perPage={recordPerPage}
            onPerPageChange={(nextPerPage) => {
              setRecordPerPage(nextPerPage);
              setRecordPage(1);
            }}
            skeletonRows={8}
            emptyTitle="No attendance records found"
            emptyDescription="Adjust your filters or use Add Manual Entry to record an attendance scan."
          />
        )}

        {activeTab === "missing" && (
          <>
            {missingData &&
              (missingData.is_holiday || !missingData.is_working_day) && (
                <div className="mx-3.5 mt-2.5 flex shrink-0 items-center gap-2.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs text-blue-900">
                  <Info className="size-4 shrink-0 text-blue-600" />
                  <span>
                    {missingData.is_holiday
                      ? `${formatManilaDate(missingData.date)} is marked as a non-working holiday (${missingData.holiday_name ?? "Holiday"}). Absent interns are excluded.`
                      : `${formatManilaDate(missingData.date)} is a non-working day under the active schedule. Absent interns are excluded.`}
                  </span>
                </div>
              )}

            <DataTable
              columns={missingColumns}
              data={pagedMissing.items}
              rowKey={(item) => item.intern.id}
              density="compact"
              fillHeight
              isLoading={missingQuery.isLoading}
              error={
                missingQuery.isError
                  ? getApiErrorMessage(
                      missingQuery.error,
                      "Failed to load missing attendance records.",
                    )
                  : null
              }
              onRetry={() => void missingQuery.refetch()}
              pagination={pagedMissing.meta}
              onPageChange={setMissingPage}
              perPage={missingPerPage}
              onPerPageChange={(nextPerPage) => {
                setMissingPerPage(nextPerPage);
                setMissingPage(1);
              }}
              skeletonRows={8}
              emptyTitle="No missing or incomplete attendance"
              emptyDescription="All active interns have complete logs or attendance is not required for this date."
            />
          </>
        )}

        {activeTab === "arrangements" && (
          <DataTable
            columns={arrangementColumns}
            data={arrangements}
            rowKey={(row) => row.id}
            density="compact"
            fillHeight
            isLoading={arrangementsQuery.isLoading}
            error={
              arrangementsQuery.isError
                ? getApiErrorMessage(
                    arrangementsQuery.error,
                    "Failed to load arrangements.",
                  )
                : null
            }
            onRetry={() => void arrangementsQuery.refetch()}
            pagination={arrangementsMeta}
            onPageChange={setArrangementPage}
            perPage={arrangementPerPage}
            onPerPageChange={(nextPerPage) => {
              setArrangementPerPage(nextPerPage);
              setArrangementPage(1);
            }}
            skeletonRows={8}
            emptyTitle="No special duty schedules yet"
            emptyDescription="Use Set Half-Day / Special Duty to assign Morning Only, Afternoon Only, or Full Day schedules."
          />
        )}

        {activeTab === "corrections" && (
          <>
            {selectedCorrectionIds.length > 0 && (
              <div className="mx-3.5 mt-2.5 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3.5 py-2 text-xs">
                <span className="font-medium text-foreground tabular-nums">
                  {selectedCorrectionIds.length} pending request
                  {selectedCorrectionIds.length === 1 ? "" : "s"} selected
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={bulkApproveMutation.isPending}
                    onClick={() =>
                      bulkApproveMutation.mutate(selectedCorrectionIds)
                    }
                    className="h-7 cursor-pointer px-2.5 text-xs disabled:cursor-not-allowed"
                  >
                    {bulkApproveMutation.isPending
                      ? "Approving..."
                      : `Approve Selected (${selectedCorrectionIds.length})`}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={bulkApproveMutation.isPending}
                    onClick={() => setSelectedCorrectionIds([])}
                    className="h-7 cursor-pointer px-2.5 text-xs disabled:cursor-not-allowed"
                  >
                    Clear
                  </Button>
                </div>
              </div>
            )}
            <DataTable
              columns={correctionColumns}
              data={correctionRequests}
              rowKey={(item) => item.id}
              density="compact"
              fillHeight
              isLoading={correctionRequestsQuery.isPending}
              error={
                correctionRequestsQuery.isError
                  ? getApiErrorMessage(
                      correctionRequestsQuery.error,
                      "Unable to load correction requests.",
                    )
                  : null
              }
              onRetry={() => void correctionRequestsQuery.refetch()}
              pagination={correctionMeta}
              onPageChange={setCorrectionPage}
              perPage={correctionPerPage}
              onPerPageChange={(nextPerPage) => {
                setCorrectionPerPage(nextPerPage);
                setCorrectionPage(1);
              }}
              skeletonRows={8}
              emptyTitle="No correction requests found"
              emptyDescription="No correction requests match the current filter."
            />
          </>
        )}

        {activeTab === "photos" && (
          <DataTable
            columns={photoColumns}
            data={scanPhotos}
            rowKey={(item) => item.scan_id}
            density="compact"
            fillHeight
            isLoading={scanPhotosQuery.isPending}
            error={
              scanPhotosQuery.isError
                ? getApiErrorMessage(
                    scanPhotosQuery.error,
                    "Unable to load scan photos.",
                  )
                : null
            }
            onRetry={() => void scanPhotosQuery.refetch()}
            pagination={scanPhotosMeta}
            onPageChange={setPhotoPage}
            perPage={photoPerPage}
            onPerPageChange={(nextPerPage) => {
              setPhotoPerPage(nextPerPage);
              setPhotoPage(1);
            }}
            skeletonRows={8}
            emptyTitle="No scan photos found"
            emptyDescription="QR attendance scans matching your current filters will appear here."
          />
        )}
      </section>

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
