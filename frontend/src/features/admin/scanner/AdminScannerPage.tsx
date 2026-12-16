import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertCircle,
  Check,
  CircleStop,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  Users,
  X,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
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
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  adminScannerRecentQueryOptions,
  scannerApi,
  scannerSessionQueryOptions,
} from "@/lib/api/endpoints/scanner";
import { ApiError } from "@/lib/api/errors";
import { formatManilaDateTime } from "@/lib/date/manila";
import { cn } from "@/lib/utils";
import type {
  AttendanceSession,
  ScannerSession,
  ScanResult,
  ScanResultState,
} from "@/types/scanner";

type DurationPreset = 1 | 4 | 7 | "custom" | "unlimited";
type ScanFilter = "all" | "recorded" | "late" | "issues";
type SessionFilter = "all" | AttendanceSession;

const SESSION_CATEGORIES: Array<{
  key: AttendanceSession;
  period: "Morning" | "Afternoon";
  label: string;
  shortLabel: string;
}> = [
  {
    key: "morning_in",
    period: "Morning",
    label: "Morning Time In",
    shortLabel: "Morning In",
  },
  {
    key: "morning_out",
    period: "Morning",
    label: "Morning Time Out",
    shortLabel: "Morning Out",
  },
  {
    key: "afternoon_in",
    period: "Afternoon",
    label: "Afternoon Time In",
    shortLabel: "Afternoon In",
  },
  {
    key: "afternoon_out",
    period: "Afternoon",
    label: "Afternoon Time Out",
    shortLabel: "Afternoon Out",
  },
];

const PRESET_OPTIONS: Array<{
  value: DurationPreset;
  label: string;
  hint: string;
}> = [
  { value: 1, label: "1 Day", hint: "Today" },
  { value: 4, label: "4 Days", hint: "Mon–Thu" },
  { value: 7, label: "7 Days", hint: "1 Week" },
  { value: "custom", label: "Custom", hint: "1–30 days" },
  {
    value: "unlimited",
    label: "No Expiry",
    hint: "Active until ended manually",
  },
];

/* Clamp custom duration days to the backend-enforced 1–30 day range */
function clampDays(raw: number): number {
  if (Number.isNaN(raw)) return 1;
  return Math.min(30, Math.max(1, Math.round(raw)));
}

/* Compute Asia/Manila 11:59 PM cutoff preview matching backend ScannerKioskService math */
function previewManilaExpiryLabel(days: number): string {
  const clamped = clampDays(days);
  const manilaParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const targetDate = new Date(`${manilaParts}T23:59:59+08:00`);
  targetDate.setTime(targetDate.getTime() + (clamped - 1) * 86_400_000);

  return new Intl.DateTimeFormat("en-PH", {
    timeZone: "Asia/Manila",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(targetDate);
}

/* Build unique public scanner activation URL using path segment */
function buildScannerActivationUrl(claimToken: string): string {
  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "http://localhost:5173";
  return `${origin}/scanner/${encodeURIComponent(claimToken)}`;
}

/* Compute human-readable remaining duration until kiosk session expiry */
function formatRemainingDuration(expiresAt: string | null): string {
  if (!expiresAt) return "—";
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (Number.isNaN(diffMs)) return "—";
  if (diffMs <= 0) return "Expired";

  const totalMinutes = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) return `${days}d ${hours}h remaining`;
  if (hours > 0) return `${hours}h ${minutes}m remaining`;
  return `${Math.max(1, minutes)}m remaining`;
}

/* Compute remaining session percentage for the visual time-left bar */
function computeRemainingPercent(
  createdAt: string | null,
  expiresAt: string | null,
): number {
  if (!createdAt || !expiresAt) return 0;
  const start = new Date(createdAt).getTime();
  const end = new Date(expiresAt).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 0;
  const remaining = Math.max(0, end - Date.now());
  return Math.min(100, Math.round((remaining / (end - start)) * 100));
}

/* Extract up to two initials for scan activity avatar chips */
function getInitials(name: string | null): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

/* Format scan state badge styles using semantic status tokens */
function getScanStateBadge(state: ScanResultState): {
  label: string;
  className: string;
} {
  switch (state) {
    case "success":
      return {
        label: "Recorded",
        className:
          "border-[var(--status-success)]/30 bg-[var(--status-success)]/10 text-[color-mix(in_srgb,var(--status-success)_80%,black)]",
      };
    case "duplicate":
      return {
        label: "Duplicate",
        className:
          "border-[var(--status-warning)]/35 bg-[var(--status-warning)]/12 text-[color-mix(in_srgb,var(--status-warning)_68%,black)]",
      };
    case "completed":
      return {
        label: "Completed",
        className:
          "border-[var(--status-info)]/30 bg-[var(--status-info)]/10 text-[var(--status-info)]",
      };
    case "not_approved":
      return {
        label: "Not Approved",
        className:
          "border-[var(--status-warning)]/35 bg-[var(--status-warning)]/12 text-[color-mix(in_srgb,var(--status-warning)_68%,black)]",
      };
    case "invalid_time":
      return {
        label: "Outside Window",
        className:
          "border-[var(--status-warning)]/40 bg-[var(--status-warning)]/15 text-[color-mix(in_srgb,var(--status-warning)_62%,black)]",
      };
    default:
      return {
        label: "Invalid QR",
        className: "border-destructive/30 bg-destructive/10 text-destructive",
      };
  }
}

/* Isolated 30-second countdown ticker so remaining-time updates don't re-render the full page */
function SessionRemainingIndicator({
  createdAt,
  expiresAt,
}: {
  createdAt: string | null;
  expiresAt: string | null;
}) {
  const [, setTick] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTick((prev) => prev + 1);
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const remainingLabel = expiresAt
    ? formatRemainingDuration(expiresAt)
    : "No expiry";
  const percent = expiresAt
    ? computeRemainingPercent(createdAt, expiresAt)
    : 100;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-muted-foreground">Time remaining</span>
        <span className="inline-flex items-center gap-1 font-medium tabular-nums text-foreground">
          <Clock className="size-3 text-primary" aria-hidden="true" />
          {remainingLabel}
        </span>
      </div>
      <Progress
        value={percent}
        aria-label={`Session time remaining: ${remainingLabel}`}
        className="h-1.5"
      />
    </div>
  );
}

/* Render streamlined 3-column table for a categorized group of QR attendance scans */
function ScanLogSection({
  title,
  period,
  scans,
}: {
  title: string;
  period: "Morning" | "Afternoon" | "Other";
  scans: ScanResult[];
}) {
  return (
    <section className="border-b border-border/70 last:border-b-0">
      <div className="flex items-center justify-between gap-2 bg-muted/35 px-4 py-2">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "inline-block size-2 rounded-full",
              period === "Morning"
                ? "bg-amber-500"
                : period === "Afternoon"
                  ? "bg-sky-500"
                  : "bg-destructive",
            )}
            aria-hidden="true"
          />
          <h3 className="text-xs font-semibold tracking-tight text-foreground">
            {title}
          </h3>
        </div>
        <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
          {scans.length} {scans.length === 1 ? "scan" : "scans"}
        </span>
      </div>

      {scans.length === 0 ? (
        <p className="px-4 py-3 text-xs text-muted-foreground">
          No scans recorded for {title.toLowerCase()}.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border/60 bg-muted/15 text-[11px] font-medium text-muted-foreground">
                <th className="px-4 py-2">Intern</th>
                <th className="w-40 px-3 py-2">Time</th>
                <th className="px-4 py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {scans.map((scan, index) => {
                const primaryTime = scan.credited_time ?? scan.recorded_time;
                const hasDistinctRecordedTime =
                  Boolean(scan.recorded_time) &&
                  Boolean(scan.credited_time) &&
                  scan.recorded_time !== scan.credited_time;

                const statusBadge =
                  scan.state === "success"
                    ? scan.is_late_out_scan
                      ? {
                          label: "Late Out",
                          className:
                            "border-[var(--status-warning)]/35 bg-[var(--status-warning)]/12 text-[color-mix(in_srgb,var(--status-warning)_68%,black)]",
                        }
                      : scan.is_late
                        ? {
                            label: "Late",
                            className:
                              "border-[var(--status-warning)]/35 bg-[var(--status-warning)]/12 text-[color-mix(in_srgb,var(--status-warning)_68%,black)]",
                          }
                        : {
                            label: "On Time",
                            className:
                              "border-[var(--status-success)]/30 bg-[var(--status-success)]/10 text-[color-mix(in_srgb,var(--status-success)_80%,black)]",
                          }
                    : getScanStateBadge(scan.state);

                return (
                  <tr
                    key={
                      scan.scan_id !== null
                        ? `scan-${scan.scan_id}`
                        : `${scan.intern_code ?? "unknown"}-${scan.recorded_at ?? index}`
                    }
                    className="transition-colors hover:bg-muted/25"
                  >
                    <td className="px-4 py-2.5 align-middle">
                      <div className="flex items-center gap-2.5">
                        {scan.photo_url ? (
                          <img
                            src={scan.photo_url}
                            alt=""
                            className="size-7 shrink-0 rounded-full object-cover"
                          />
                        ) : (
                          <div
                            aria-hidden="true"
                            className={cn(
                              "flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold",
                              scan.state === "success"
                                ? "bg-primary/10 text-primary"
                                : "bg-muted text-muted-foreground",
                            )}
                          >
                            {getInitials(scan.intern_name)}
                          </div>
                        )}
                        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="font-semibold text-foreground">
                            {scan.intern_name ?? "Unrecognized QR"}
                          </span>
                          {scan.intern_code && (
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {scan.intern_code}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="px-3 py-2.5 align-middle">
                      <p className="font-mono font-medium tabular-nums text-foreground">
                        {primaryTime ?? "—"}
                      </p>
                      {hasDistinctRecordedTime && (
                        <p className="font-mono text-[11px] tabular-nums text-muted-foreground">
                          Actual: {scan.recorded_time}
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-2.5 align-middle">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] font-medium",
                            statusBadge.className,
                          )}
                        >
                          {statusBadge.label}
                        </Badge>
                        {scan.state !== "success" && scan.message && (
                          <span className="text-[11px] text-muted-foreground">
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
      )}
    </section>
  );
}

/* Admin QR Scanner page: kiosk URL generation, session lifecycle, revocation, and interactive live attendance logs */
export function AdminScannerPage() {
  const durationLabelId = useId();
  const queryClient = useQueryClient();
  const radioRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [preset, setPreset] = useState<DurationPreset>(4);
  const [customDaysInput, setCustomDaysInput] = useState("4");
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);
  const [showQrCode, setShowQrCode] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showReplaceForm, setShowReplaceForm] = useState(false);
  const [confirmingRevoke, setConfirmingRevoke] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isRevoking, setIsRevoking] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [scanFilter, setScanFilter] = useState<ScanFilter>("all");
  const [sessionFilter, setSessionFilter] = useState<SessionFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  /* Load and auto-refresh kiosk session status while active or pending */
  const {
    data: session,
    isLoading: isSessionLoading,
    isFetching: isSessionFetching,
    error: sessionError,
    refetch: refetchSession,
  } = useQuery({
    ...scannerSessionQueryOptions(),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "active" || status === "pending" ? 5_000 : false;
    },
  });

  const hasLiveSession =
    session?.status === "active" || session?.status === "pending";

  /* Poll today's recent QR scans while a kiosk session is active or pending */
  const {
    data: recentScans = [],
    isLoading: isRecentLoading,
    isFetching: isRecentFetching,
    error: recentError,
    refetch: refetchRecent,
  } = useQuery({
    ...adminScannerRecentQueryOptions(),
    refetchInterval: hasLiveSession ? 5_000 : false,
  });

  /* Clear any stale generated link and confirmation state when backend reports session is inactive */
  useEffect(() => {
    if (session?.status === "inactive") {
      setGeneratedUrl(null);
      setShowQrCode(false);
      setConfirmingRevoke(false);
    }
  }, [session?.status]);

  const effectiveDays = useMemo<number | null>(() => {
    if (preset === "unlimited") return null;
    if (preset !== "custom") return preset;
    return clampDays(Number.parseInt(customDaysInput, 10));
  }, [customDaysInput, preset]);

  const expiryPreview = useMemo(
    () =>
      effectiveDays === null
        ? "No expiry (until ended manually)"
        : previewManilaExpiryLabel(effectiveDays),
    [effectiveDays],
  );

  /* Compute today's scan summary metrics from live scan logs */
  const scanSummary = useMemo(() => {
    let recorded = 0;
    let late = 0;
    let issues = 0;
    const uniqueInterns = new Set<string>();

    for (const scan of recentScans) {
      if (scan.state === "success") {
        recorded += 1;
        if (scan.is_late || scan.is_late_out_scan) late += 1;
      } else {
        issues += 1;
      }
      const key = scan.intern_code ?? scan.intern_name;
      if (key) uniqueInterns.add(key);
    }

    return {
      total: recentScans.length,
      recorded,
      late,
      issues,
      uniqueInterns: uniqueInterns.size,
    };
  }, [recentScans]);

  /* Filter live scans by active stat pill and intern name/code search */
  const filteredScans = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return recentScans.filter((scan) => {
      if (scanFilter === "recorded" && scan.state !== "success") return false;
      if (
        scanFilter === "late" &&
        !(scan.state === "success" && (scan.is_late || scan.is_late_out_scan))
      ) {
        return false;
      }
      if (scanFilter === "issues" && scan.state === "success") return false;

      if (query.length > 0) {
        const haystack = [
          scan.intern_name ?? "",
          scan.intern_code ?? "",
          scan.session_label ?? "",
          scan.message ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [recentScans, scanFilter, searchQuery]);

  /* Group filtered scans into Morning/Afternoon Time In & Time Out categories plus uncategorized issues */
  const categorizedScans = useMemo(() => {
    const groups: Record<AttendanceSession, ScanResult[]> = {
      morning_in: [],
      morning_out: [],
      afternoon_in: [],
      afternoon_out: [],
    };
    const other: ScanResult[] = [];

    for (const scan of filteredScans) {
      if (scan.session && scan.session in groups) {
        groups[scan.session].push(scan);
      } else {
        other.push(scan);
      }
    }

    return { groups, other };
  }, [filteredScans]);

  /* Refresh both session status and live scan logs on demand */
  const handleRefreshAll = useCallback(async () => {
    setActionError(null);
    await Promise.all([refetchSession(), refetchRecent()]);
  }, [refetchRecent, refetchSession]);

  /* Mint a single-use public /scanner#k=<token> link for the selected Manila day duration */
  const handleGenerateUrl = async () => {
    setIsGenerating(true);
    setActionError(null);
    setCopied(false);
    setConfirmingRevoke(false);
    try {
      const created = await scannerApi.createSession(effectiveDays);
      queryClient.setQueryData<ScannerSession>(
        scannerSessionQueryOptions().queryKey,
        created,
      );
      setShowReplaceForm(false);
      if (created.claim_token) {
        setGeneratedUrl(buildScannerActivationUrl(created.claim_token));
      }
      void refetchRecent();
    } catch (error) {
      setActionError(
        error instanceof ApiError
          ? error.message
          : "Failed to generate scanner link. Please try again.",
      );
    } finally {
      setIsGenerating(false);
    }
  };

  /* End scanning immediately by revoking any pending or device-claimed kiosk token */
  const handleRevokeUrl = async () => {
    setIsRevoking(true);
    setActionError(null);
    setCopied(false);
    try {
      const revoked = await scannerApi.revokeSession(
        "Ended by administrator from QR Scanner page",
      );
      queryClient.setQueryData<ScannerSession>(
        scannerSessionQueryOptions().queryKey,
        revoked,
      );
      setGeneratedUrl(null);
      setShowQrCode(false);
      setShowReplaceForm(false);
      setConfirmingRevoke(false);
    } catch (error) {
      setActionError(
        error instanceof ApiError
          ? error.message
          : "Failed to end scanning session. Please try again.",
      );
    } finally {
      setIsRevoking(false);
    }
  };

  /* Copy generated public scanner URL to clipboard with short visual confirmation */
  const handleCopyUrl = async () => {
    if (!generatedUrl) return;
    try {
      await navigator.clipboard.writeText(generatedUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setActionError(
        "Clipboard access blocked. Select and copy the link manually.",
      );
    }
  };

  /* Support Left/Right/Up/Down arrow navigation across duration radio options */
  const handlePresetKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    const nextKeys = ["ArrowRight", "ArrowDown"];
    const prevKeys = ["ArrowLeft", "ArrowUp"];
    if (!nextKeys.includes(event.key) && !prevKeys.includes(event.key)) return;

    event.preventDefault();
    const delta = nextKeys.includes(event.key) ? 1 : -1;
    const nextIndex =
      (index + delta + PRESET_OPTIONS.length) % PRESET_OPTIONS.length;
    const nextOption = PRESET_OPTIONS[nextIndex];
    setPreset(nextOption.value);
    if (typeof nextOption.value === "number") {
      setCustomDaysInput(String(nextOption.value));
    }
    radioRefs.current[nextIndex]?.focus();
  };

  const showGeneratorForm =
    !isSessionLoading && (!hasLiveSession || showReplaceForm);
  const displayError =
    actionError ??
    (sessionError instanceof ApiError
      ? sessionError.message
      : sessionError
        ? "Unable to load scanner session status."
        : null) ??
    (recentError instanceof ApiError
      ? recentError.message
      : recentError
        ? "Unable to load recent attendance scans."
        : null);

  /* Filter tabs backed by live scan summary counts */
  const filterTabs: Array<{
    key: ScanFilter;
    label: string;
    count: number;
    accentClass: string;
  }> = [
    {
      key: "all",
      label: "Total Scans",
      count: scanSummary.total,
      accentClass: "text-foreground",
    },
    {
      key: "recorded",
      label: "Recorded",
      count: scanSummary.recorded,
      accentClass: "text-[color-mix(in_srgb,var(--status-success)_82%,black)]",
    },
    {
      key: "late",
      label: "Late",
      count: scanSummary.late,
      accentClass: "text-[color-mix(in_srgb,var(--status-warning)_68%,black)]",
    },
    {
      key: "issues",
      label: "Issues",
      count: scanSummary.issues,
      accentClass: "text-destructive",
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="QR Scanner"
        className="items-center pb-3"
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => void handleRefreshAll()}
            disabled={isSessionFetching || isRecentFetching}
            className="h-10 cursor-pointer gap-1.5 px-3 text-xs sm:h-8 disabled:cursor-not-allowed"
          >
            <RefreshCw
              className={cn(
                "size-3.5",
                (isSessionFetching || isRecentFetching) &&
                  "animate-spin motion-reduce:animate-none",
              )}
              aria-hidden="true"
            />
            Refresh
          </Button>
        }
      />

      {/* Screen-reader live region for clipboard and session announcements */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {copied ? "Scanner activation link copied to clipboard." : ""}
      </div>

      {displayError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{displayError}</span>
        </div>
      )}

      {/* Single-column full-width admin scanner workspace */}
      <div className="space-y-4">
        {/* Top section: 2-column split separating Kiosk Session Status from Setup / Handoff */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left column: Live kiosk session status, countdown, and lifecycle controls */}
          <Card className="flex flex-col lg:col-span-6">
            <CardHeader className="border-b border-border/60 pb-3">
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <ScanLine className="size-4" aria-hidden="true" />
                  </div>
                  <div>
                    <CardTitle className="text-sm font-semibold">
                      Kiosk Scanner
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Live scanner session status &amp; controls
                    </CardDescription>
                  </div>
                </div>

                {session?.status === "active" && (
                  <Badge className="border-[var(--status-success)]/30 bg-[var(--status-success)]/10 text-[color-mix(in_srgb,var(--status-success)_80%,black)] hover:bg-[var(--status-success)]/10">
                    <span className="mr-1.5 inline-block size-1.5 rounded-full bg-[var(--status-success)]" />
                    Active
                  </Badge>
                )}
                {session?.status === "pending" && (
                  <Badge className="border-[var(--status-warning)]/35 bg-[var(--status-warning)]/12 text-[color-mix(in_srgb,var(--status-warning)_68%,black)] hover:bg-[var(--status-warning)]/12">
                    <span className="mr-1.5 inline-block size-1.5 rounded-full bg-[var(--status-warning)]" />
                    Pending Claim
                  </Badge>
                )}
                {!isSessionLoading &&
                  (!session || session.status === "inactive") && (
                    <Badge variant="secondary">Inactive</Badge>
                  )}
              </div>
            </CardHeader>

            <CardContent className="flex flex-1 flex-col justify-between space-y-3.5 pt-3.5">
              {isSessionLoading ? (
                <div
                  role="status"
                  aria-busy="true"
                  aria-label="Loading scanner session"
                  className="space-y-3"
                >
                  <Skeleton className="h-10 w-full rounded-lg" />
                  <div className="grid grid-cols-2 gap-2.5">
                    <Skeleton className="h-12 rounded-lg" />
                    <Skeleton className="h-12 rounded-lg" />
                  </div>
                  <Skeleton className="h-9 w-full rounded-md" />
                </div>
              ) : hasLiveSession && session ? (
                <div className="flex flex-1 flex-col justify-between space-y-3.5">
                  <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-3.5">
                    {/* Isolated countdown bar */}
                    <SessionRemainingIndicator
                      createdAt={session.created_at}
                      expiresAt={session.expires_at}
                    />

                    {/* Essential session details */}
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-border/60 pt-2.5 text-xs">
                      <div>
                        <dt className="text-muted-foreground">Expires</dt>
                        <dd className="mt-0.5 font-medium tabular-nums text-foreground">
                          {session.expires_at
                            ? formatManilaDateTime(session.expires_at)
                            : "No expiry"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Last Scan</dt>
                        <dd className="mt-0.5 font-medium tabular-nums text-foreground">
                          {session.last_used_at
                            ? formatManilaDateTime(session.last_used_at)
                            : "None yet"}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  {/* Session controls with two-step destructive confirmation */}
                  {confirmingRevoke ? (
                    <div
                      role="region"
                      aria-label="Confirm ending scanner session"
                      className="flex flex-col gap-2.5 rounded-lg border border-destructive/35 bg-destructive/8 p-3"
                    >
                      <div className="flex items-start gap-2">
                        <AlertCircle
                          className="mt-0.5 size-4 shrink-0 text-destructive"
                          aria-hidden="true"
                        />
                        <div className="space-y-0.5">
                          <p className="text-xs font-semibold text-destructive">
                            Disconnect the active kiosk device now?
                          </p>
                          <p className="text-xs text-muted-foreground">
                            The current scanner link will stop working
                            immediately.
                          </p>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setConfirmingRevoke(false)}
                          disabled={isRevoking}
                          className="h-9 cursor-pointer rounded-lg px-3 text-xs font-semibold disabled:cursor-not-allowed"
                        >
                          Cancel
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          onClick={() => void handleRevokeUrl()}
                          disabled={isRevoking}
                          className="h-9 cursor-pointer gap-1.5 rounded-lg bg-destructive px-3 text-xs font-semibold text-white shadow-xs transition-all hover:bg-destructive/90 hover:text-white hover:shadow-sm disabled:cursor-not-allowed"
                        >
                          <CircleStop className="size-3.5" aria-hidden="true" />
                          {isRevoking ? "Ending..." : "Confirm End"}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2 border-t border-border/70 pt-3 sm:grid-cols-2">
                      <Button
                        type="button"
                        variant="outline"
                        aria-expanded={showReplaceForm}
                        onClick={() => setShowReplaceForm((prev) => !prev)}
                        className={cn(
                          "h-9 w-full cursor-pointer gap-2 rounded-lg px-3 text-xs font-semibold shadow-xs transition-all",
                          showReplaceForm
                            ? "border-primary/50 bg-primary/10 text-primary hover:border-primary/60 hover:bg-primary/15 hover:text-primary aria-expanded:bg-primary/10 aria-expanded:text-primary"
                            : "border-border/80 bg-background text-foreground hover:border-primary/50 hover:bg-primary/8 hover:text-primary hover:shadow-sm",
                        )}
                      >
                        {showReplaceForm ? (
                          <>
                            <X className="size-3.5" aria-hidden="true" />
                            Hide Form
                          </>
                        ) : (
                          <>
                            <Link2 className="size-3.5" aria-hidden="true" />
                            New Link
                          </>
                        )}
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setConfirmingRevoke(true)}
                        disabled={isRevoking}
                        className="h-9 w-full cursor-pointer gap-2 rounded-lg border-destructive/35 bg-destructive/10 px-3 text-xs font-semibold text-destructive shadow-xs transition-all hover:border-destructive hover:bg-destructive hover:text-white hover:shadow-sm disabled:cursor-not-allowed"
                      >
                        <CircleStop className="size-3.5" aria-hidden="true" />
                        End Scanning
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-border bg-muted/20 px-4 py-6 text-center">
                  <div className="mb-2 flex size-9 items-center justify-center rounded-full bg-muted text-muted-foreground">
                    <ScanLine className="size-4" aria-hidden="true" />
                  </div>
                  <p className="text-xs font-semibold text-foreground">
                    No active kiosk session
                  </p>
                  <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                    Select a duration and generate a single-use scanner URL to
                    activate a kiosk device.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Right column: Contextual panel — Link Generator, Activation Handoff, or Today's Scan Snapshot */}
          <Card className="flex flex-col lg:col-span-6">
            <CardHeader className="border-b border-border/60 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  {generatedUrl && !showReplaceForm ? (
                    <QrCode className="size-4" aria-hidden="true" />
                  ) : showGeneratorForm ? (
                    <Link2 className="size-4" aria-hidden="true" />
                  ) : (
                    <Activity className="size-4" aria-hidden="true" />
                  )}
                </div>
                <div>
                  <CardTitle className="text-sm font-semibold">
                    {generatedUrl && !showReplaceForm
                      ? "Activation Link"
                      : showGeneratorForm
                        ? hasLiveSession
                          ? "Replace Scanner Link"
                          : "Generate Scanner Link"
                        : "Today's Scan Summary"}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {generatedUrl && !showReplaceForm
                      ? "Single-use link for the kiosk scanner device"
                      : showGeneratorForm
                        ? "Link expires at 11:59 PM (Asia/Manila) on the final day"
                        : "Live breakdown of today's recorded kiosk scans"}
                  </CardDescription>
                </div>
              </div>
            </CardHeader>

            <CardContent className="flex flex-1 flex-col justify-between space-y-3.5 pt-3.5">
              {isSessionLoading ? (
                <div
                  role="status"
                  aria-busy="true"
                  aria-label="Loading scanner controls"
                  className="space-y-3"
                >
                  <div className="grid grid-cols-2 gap-2">
                    <Skeleton className="h-12 rounded-lg" />
                    <Skeleton className="h-12 rounded-lg" />
                  </div>
                  <Skeleton className="h-9 w-full rounded-md" />
                </div>
              ) : generatedUrl && !showReplaceForm ? (
                /* One-time generated URL handoff panel */
                <div className="space-y-3">
                  <input
                    type="text"
                    readOnly
                    aria-label="Generated scanner URL"
                    value={generatedUrl}
                    onFocus={(event) => event.currentTarget.select()}
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 font-mono text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />

                  <div className="grid grid-cols-3 gap-2">
                    <Button
                      type="button"
                      onClick={() => void handleCopyUrl()}
                      className="h-9 cursor-pointer gap-1.5 px-2.5 text-xs"
                    >
                      {copied ? (
                        <>
                          <Check className="size-3.5" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="size-3.5" aria-hidden="true" />
                          Copy Link
                        </>
                      )}
                    </Button>

                    <a
                      href={generatedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-input bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                      Open
                    </a>

                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowQrCode((prev) => !prev)}
                      aria-expanded={showQrCode}
                      className="h-9 cursor-pointer gap-1.5 px-2.5 text-xs"
                    >
                      <QrCode className="size-3.5" aria-hidden="true" />
                      {showQrCode ? "Hide QR" : "Show QR"}
                    </Button>
                  </div>

                  {showQrCode && (
                    <div className="flex flex-col items-center gap-1.5 rounded-md border border-border bg-white p-3">
                      <QRCodeSVG
                        value={generatedUrl}
                        size={132}
                        level="M"
                        includeMargin={false}
                      />
                      <p className="text-xs font-medium text-muted-foreground">
                        Scan with kiosk tablet or phone camera to claim
                      </p>
                    </div>
                  )}
                </div>
              ) : showGeneratorForm ? (
                /* Duration selector & Generate Scanner URL form */
                <div className="flex flex-1 flex-col justify-between space-y-3">
                  <div className="space-y-3">
                    <p
                      id={durationLabelId}
                      className="text-xs font-semibold text-foreground"
                    >
                      Session Duration
                    </p>

                    <div
                      role="radiogroup"
                      aria-labelledby={durationLabelId}
                      className="grid grid-cols-2 gap-2"
                    >
                      {PRESET_OPTIONS.map((option, index) => {
                        const selected = preset === option.value;
                        return (
                          <button
                            key={String(option.value)}
                            ref={(el) => {
                              radioRefs.current[index] = el;
                            }}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            tabIndex={selected ? 0 : -1}
                            onClick={() => {
                              setPreset(option.value);
                              if (typeof option.value === "number") {
                                setCustomDaysInput(String(option.value));
                              }
                            }}
                            onKeyDown={(event) =>
                              handlePresetKeyDown(event, index)
                            }
                            className={cn(
                              "flex min-h-10 cursor-pointer flex-col items-start justify-center rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                              option.value === "unlimited" && "col-span-2",
                              selected
                                ? "border-primary bg-primary/8 text-primary"
                                : "border-border bg-background hover:bg-muted/60",
                            )}
                          >
                            <span className="text-xs font-semibold">
                              {option.label}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {option.hint}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {preset === "custom" && (
                      <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 px-3 py-2">
                        <label
                          htmlFor="custom-scanner-days"
                          className="text-xs font-medium text-foreground"
                        >
                          Number of days (1–30):
                        </label>
                        <input
                          id="custom-scanner-days"
                          type="number"
                          min={1}
                          max={30}
                          value={customDaysInput}
                          onChange={(event) =>
                            setCustomDaysInput(event.target.value)
                          }
                          className="h-9 w-20 rounded-md border border-input bg-background px-2.5 text-xs font-medium tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-8"
                        />
                      </div>
                    )}

                    <div className="flex items-center justify-between rounded-md bg-muted/40 px-3 py-2 text-xs">
                      <span className="text-muted-foreground">Expires:</span>
                      <span className="font-medium tabular-nums text-foreground">
                        {expiryPreview}
                      </span>
                    </div>
                  </div>

                  <Button
                    type="button"
                    onClick={() => void handleGenerateUrl()}
                    disabled={isGenerating}
                    className="h-9 w-full cursor-pointer gap-2 text-xs disabled:cursor-not-allowed"
                  >
                    <Link2 className="size-3.5" aria-hidden="true" />
                    {isGenerating
                      ? "Generating URL..."
                      : hasLiveSession
                        ? "Replace & Generate Scanner URL"
                        : "Generate Scanner URL"}
                  </Button>
                </div>
              ) : (
                /* Active session idle state: Today's Scan Summary metrics */
                <div className="flex flex-1 flex-col justify-between space-y-3">
                  <dl className="grid grid-cols-2 gap-2.5">
                    {filterTabs.map((tab) => (
                      <div
                        key={tab.key}
                        className="flex flex-col items-start rounded-lg border border-border bg-muted/25 p-3"
                      >
                        <dt className="text-xs text-muted-foreground">
                          {tab.label}
                        </dt>
                        <dd
                          className={cn(
                            "mt-1 text-lg font-semibold tabular-nums",
                            tab.accentClass,
                          )}
                        >
                          {tab.count}
                        </dd>
                      </div>
                    ))}
                  </dl>

                  <p className="text-xs text-muted-foreground">
                    Kiosk device is linked and recording scans. Use{" "}
                    <span className="font-medium text-foreground">
                      New Link
                    </span>{" "}
                    to rotate the device.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Bottom section: Full-width categorized live attendance logs */}
        <Card className="flex flex-col">
          <CardHeader className="shrink-0 space-y-3 border-b border-border/60 pb-3">
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div>
                <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                  Live Attendance Logs
                  {session?.status === "active" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-success)]/10 px-2 py-0.5 text-[11px] font-medium text-[color-mix(in_srgb,var(--status-success)_80%,black)] ring-1 ring-[var(--status-success)]/30">
                      <span className="size-1.5 animate-pulse rounded-full bg-[var(--status-success)] motion-reduce:animate-none" />
                      Live
                    </span>
                  )}
                </CardTitle>
                <CardDescription className="text-xs">
                  Today&apos;s QR scans from the activated kiosk device
                  (Asia/Manila)
                </CardDescription>
              </div>

              <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] font-medium tabular-nums text-foreground">
                <Users
                  className="size-3 text-muted-foreground"
                  aria-hidden="true"
                />
                {scanSummary.uniqueInterns}{" "}
                {scanSummary.uniqueInterns === 1 ? "intern" : "interns"}
              </span>
            </div>

            {/* Compact status filter pills and search toolbar */}
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div
                role="group"
                aria-label="Filter attendance logs by status"
                className="flex flex-wrap items-center gap-1.5"
              >
                {filterTabs.map((tab) => {
                  const active = scanFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setScanFilter(tab.key)}
                      className={cn(
                        "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "border-primary bg-primary/8 font-medium text-foreground"
                          : "border-border/70 bg-muted/25 text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                      )}
                    >
                      {tab.key === "all" && (
                        <Activity className="size-3" aria-hidden="true" />
                      )}
                      <span>{tab.label}</span>
                      <span
                        className={cn(
                          "font-semibold tabular-nums",
                          tab.accentClass,
                        )}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {recentScans.length > 0 && (
                <div className="relative w-full sm:w-64">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Search intern name or code..."
                    aria-label="Filter live attendance logs"
                    className="h-9 w-full rounded-md border border-input bg-background py-1 pr-9 pl-8 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-8"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Clear log filter"
                      className="absolute top-1/2 right-1 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground sm:size-6"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Session category filter tabs (Morning/Afternoon Time In & Out) */}
            {recentScans.length > 0 && (
              <div
                role="group"
                aria-label="Filter attendance logs by session"
                className="flex flex-wrap items-center gap-1.5 border-t border-border/50 pt-2.5"
              >
                <button
                  type="button"
                  aria-pressed={sessionFilter === "all"}
                  onClick={() => setSessionFilter("all")}
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    sessionFilter === "all"
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border/70 bg-background text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                  )}
                >
                  All Sessions
                  <span className="tabular-nums opacity-80">
                    {filteredScans.length}
                  </span>
                </button>
                {SESSION_CATEGORIES.map((category) => {
                  const active = sessionFilter === category.key;
                  const count = categorizedScans.groups[category.key].length;
                  return (
                    <button
                      key={category.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSessionFilter(category.key)}
                      className={cn(
                        "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border/70 bg-background text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                      )}
                    >
                      {category.shortLabel}
                      <span className="tabular-nums opacity-80">{count}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </CardHeader>

          <CardContent className="p-0">
            {isRecentLoading ? (
              <div
                role="status"
                aria-busy="true"
                className="divide-y divide-border/70"
                aria-label="Loading today's attendance logs"
              >
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-3 px-5 py-3.5"
                  >
                    <div className="flex items-center gap-3">
                      <Skeleton className="size-8 rounded-full" />
                      <div className="space-y-1.5">
                        <Skeleton className="h-3.5 w-36" />
                        <Skeleton className="h-3 w-24" />
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <Skeleton className="h-3.5 w-16" />
                      <Skeleton className="h-4 w-14 rounded-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : recentScans.length === 0 ? (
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
            ) : filteredScans.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
                <p className="text-sm font-medium text-foreground">
                  No matching scans
                </p>
                <p className="text-xs text-muted-foreground">
                  Try clearing your search or switching back to Total Scans.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setScanFilter("all");
                    setSessionFilter("all");
                    setSearchQuery("");
                  }}
                  className="mt-1 h-9 cursor-pointer"
                >
                  Reset Filters
                </Button>
              </div>
            ) : (
              <div>
                {SESSION_CATEGORIES.filter((category) =>
                  sessionFilter === "all"
                    ? categorizedScans.groups[category.key].length > 0
                    : category.key === sessionFilter,
                ).map((category) => (
                  <ScanLogSection
                    key={category.key}
                    title={category.label}
                    period={category.period}
                    scans={categorizedScans.groups[category.key]}
                  />
                ))}
                {sessionFilter === "all" &&
                  categorizedScans.other.length > 0 && (
                    <ScanLogSection
                      title="Other / Uncategorized Scans"
                      period="Other"
                      scans={categorizedScans.other}
                    />
                  )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
