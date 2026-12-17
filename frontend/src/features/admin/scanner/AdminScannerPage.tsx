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
import { RecentScansCard } from "@/features/admin/scanner/components/RecentScansCard";
import {
  adminScannerRecentQueryOptions,
  scannerApi,
  scannerSessionQueryOptions,
} from "@/lib/api/endpoints/scanner";
import { ApiError } from "@/lib/api/errors";
import { formatManilaDateTime } from "@/lib/date/manila";
import { cn } from "@/lib/utils";
import type { ScannerSession } from "@/types/scanner";

type DurationPreset = 1 | 4 | 7 | "custom" | "unlimited";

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

/* Admin QR Scanner page: kiosk URL generation, session lifecycle, revocation, and recent scan feed */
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

  /* Compute today's scan summary metrics for the top snapshot card */
  const scanSummary = useMemo(() => {
    let recorded = 0;
    let late = 0;
    let issues = 0;

    for (const scan of recentScans) {
      if (scan.state === "success") {
        recorded += 1;
        if (scan.is_late || scan.is_late_out_scan) late += 1;
      } else {
        issues += 1;
      }
    }

    return {
      total: recentScans.length,
      recorded,
      late,
      issues,
    };
  }, [recentScans]);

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

  /* Summary KPI items for the active-session snapshot card */
  const summaryStats = [
    {
      key: "total",
      label: "Total Scans",
      count: scanSummary.total,
      accentClass: "text-foreground",
    },
    {
      key: "recorded",
      label: "Recorded",
      count: scanSummary.recorded,
      accentClass:
        "text-[color-mix(in_srgb,var(--status-success)_68%,var(--dswd-navy))]",
    },
    {
      key: "late",
      label: "Late",
      count: scanSummary.late,
      accentClass:
        "text-[color-mix(in_srgb,var(--status-warning)_48%,var(--dswd-navy))]",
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
                <dl className="grid grid-cols-2 gap-2.5">
                  {summaryStats.map((stat) => (
                    <div
                      key={stat.key}
                      className="flex flex-col items-start rounded-lg border border-border bg-muted/25 p-3"
                    >
                      <dt className="text-xs text-muted-foreground">
                        {stat.label}
                      </dt>
                      <dd
                        className={cn(
                          "mt-1 text-lg font-semibold tabular-nums",
                          stat.accentClass,
                        )}
                      >
                        {stat.count}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Bottom section: Streamlined chronological recent scans feed */}
        <RecentScansCard
          scans={recentScans}
          isLoading={isRecentLoading}
          hasLiveSession={hasLiveSession}
          isSessionActive={session?.status === "active"}
        />
      </div>
    </div>
  );
}
