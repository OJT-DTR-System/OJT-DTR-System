import type { CameraDevice } from "html5-qrcode";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  Maximize2,
  Minimize2,
  QrCode,
  RotateCcw,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  WifiOff,
  XCircle,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import dswdSquareLogo from "@/assets/dswd-ojt-dtr-logo.svg";
import { LoadingWave } from "@/components/Loader/LoadingAnimation";
import { StatusErrorPage } from "@/components/status_code_errors/StatusErrorPage";
import { ApiError } from "@/lib/api/errors";
import {
  clearKioskToken,
  generateKioskSlug,
  getKioskSlug,
  getKioskToken,
  KIOSK_TOKEN_STORAGE_KEY,
  scannerApi,
  scannerBootstrapQueryOptions,
  setKioskSlug,
  setKioskToken,
} from "@/lib/api/endpoints/scanner";
import { formatManilaDateTime } from "@/lib/date/manila";
import type { ScanResult, ScanResultState } from "@/types/scanner";
import type { WorkSchedule } from "@/types/schedule";
import { QrCameraScanner } from "./components/QrCameraScanner";
import {
  ScanStatusModal,
  type KioskStatus,
} from "./components/ScanStatusModal";
import { playScanFeedbackTone, type FeedbackTone } from "./utils/feedbackAudio";

const AUTO_RESET_MS = 15_000;
const SAME_TOKEN_DEBOUNCE_MS = 2500;
const LATE_OUT_COOLDOWN_MS = 5000;
const DEFAULT_HEARTBEAT_MS = 5_000;
const MAX_TIMEOUT_MS = 2_147_483_647;

/* Parse `#k=<claim_token>` from either React Router location.hash or window.location.hash */
function extractClaimToken(routerHash: string): string | null {
  const rawHash =
    routerHash || (typeof window !== "undefined" ? window.location.hash : "");
  if (!rawHash) return null;
  const params = new URLSearchParams(rawHash.replace(/^#/, ""));
  const token = params.get("k")?.trim();
  return token ? token : null;
}

/* Strip any activation secret fragment from the browser address bar after claim attempt */
function stripUrlHash(): void {
  if (typeof window === "undefined" || !window.location.hash) return;
  window.history.replaceState(
    null,
    "",
    `${window.location.pathname}${window.location.search}`,
  );
}

function isUnauthorizedError(error: unknown): boolean {
  return (
    error instanceof ApiError && (error.status === 401 || error.status === 403)
  );
}

function formatManilaTimeParts(date: Date): {
  hm: string;
  seconds: string;
  period: string;
} {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).formatToParts(date);

  const hour = parts.find((p) => p.type === "hour")?.value ?? "12";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  const seconds = parts.find((p) => p.type === "second")?.value ?? "00";
  const period = (
    parts.find((p) => p.type === "dayPeriod")?.value ?? ""
  ).toUpperCase();

  return { hm: `${hour}:${minute}`, seconds, period };
}

function formatManilaDate(date: Date): string {
  return new Intl.DateTimeFormat("en-PH", {
    timeZone: "Asia/Manila",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(date);
}

/* Return a warm time-of-day greeting in Asia/Manila */
function getManilaGreeting(date: Date = new Date()): string {
  const hourStr = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    hour: "2-digit",
    hourCycle: "h23",
  }).format(date);
  const hour = Number.parseInt(hourStr, 10);
  if (hour < 12) return "Good Morning!";
  if (hour < 18) return "Good Afternoon!";
  return "Good Evening!";
}

/* Extract up to two initials for the intern avatar placeholder */
function getInternInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

type SessionBannerTone = "open" | "late" | "out" | "closed";

interface SessionWindowStatus {
  label: string;
  tone: SessionBannerTone;
}

const ISO_WEEKDAY_MAP: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

function parseTimeToSeconds(time: string): number {
  const [h = 0, m = 0, s = 0] = time.split(":").map(Number);
  return h * 3600 + m * 60 + s;
}

/* Display-only indicator mirroring backend SessionResolver & LateCalculator windows */
function getDisplaySessionStatus(
  date: Date,
  schedule: WorkSchedule,
): SessionWindowStatus {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const weekdayStr = parts.find((p) => p.type === "weekday")?.value ?? "";
  const isoWeekday = ISO_WEEKDAY_MAP[weekdayStr] ?? 0;

  if (!schedule.working_days.includes(isoWeekday)) {
    return { label: "Non-Working Day", tone: "closed" };
  }

  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const second = Number(parts.find((p) => p.type === "second")?.value ?? 0);
  const nowSec = hour * 3600 + minute * 60 + second;

  const amInOpens = parseTimeToSeconds(schedule.morning_in_opens);
  const amInDeadline =
    parseTimeToSeconds(schedule.morning_in_late_after) +
    schedule.grace_minutes * 60;
  const amOutOpens = parseTimeToSeconds(schedule.morning_out_opens);
  const amOutCloses = parseTimeToSeconds(schedule.morning_out_closes);
  const pmInOpens = parseTimeToSeconds(schedule.afternoon_in_opens);
  const pmInDeadline =
    parseTimeToSeconds(schedule.afternoon_in_late_after) +
    schedule.grace_minutes * 60;
  const pmOutOpens = parseTimeToSeconds(schedule.afternoon_out_opens);
  const dayCloses = parseTimeToSeconds(schedule.day_closes);

  if (nowSec < amInOpens) {
    return { label: "AM Time In • Early", tone: "open" };
  }
  if (nowSec >= amInOpens && nowSec < amOutOpens) {
    return nowSec > amInDeadline
      ? { label: "AM Time In • Late", tone: "late" }
      : { label: "AM Time In", tone: "open" };
  }
  if (nowSec >= amOutOpens && nowSec < amOutCloses) {
    return { label: "AM Time Out", tone: "out" };
  }
  if (nowSec >= amOutCloses && nowSec < pmInOpens) {
    return { label: "Lunch Break • AM Out Only", tone: "out" };
  }
  if (nowSec >= pmInOpens && nowSec < pmOutOpens) {
    return nowSec > pmInDeadline
      ? { label: "PM Time In • Late", tone: "late" }
      : { label: "PM Time In", tone: "open" };
  }
  if (nowSec >= pmOutOpens && nowSec <= dayCloses) {
    return { label: "PM Time Out", tone: "out" };
  }

  return { label: "Outside Hours", tone: "closed" };
}

function toneForResultState(state: ScanResultState): FeedbackTone {
  if (state === "success") return "success";
  if (
    state === "duplicate" ||
    state === "completed" ||
    state === "invalid_time"
  ) {
    return "warning";
  }
  return "error";
}

export interface ScannerPageProps {
  /** Override auto-reset duration in milliseconds (useful for tests). */
  autoResetMs?: number;
  /** Override late morning time-out cooldown duration in milliseconds (useful for tests). */
  lateOutCooldownMs?: number;
  /** Disable live camera initialization (useful for tests). */
  disableCamera?: boolean;
  /** Override periodic session heartbeat interval in milliseconds (useful for tests). */
  heartbeatIntervalMs?: number;
}

export function ScannerPage({
  autoResetMs = AUTO_RESET_MS,
  lateOutCooldownMs = LATE_OUT_COOLDOWN_MS,
  disableCamera = false,
  heartbeatIntervalMs,
}: ScannerPageProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { kioskKey } = useParams<{ kioskKey?: string }>();
  const queryClient = useQueryClient();

  const [consumedClaimToken, setConsumedClaimToken] = useState<string | null>(
    null,
  );
  const [isClaiming, setIsClaiming] = useState(false);
  const [isInvalidUrl, setIsInvalidUrl] = useState(false);
  const [sessionLockMessage, setSessionLockMessage] = useState<string | null>(
    null,
  );
  const [claimedExpiresAt, setClaimedExpiresAt] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const activeKioskToken = getKioskToken();
  const activeKioskSlug = getKioskSlug();
  const isSlugMismatch =
    Boolean(activeKioskToken && activeKioskSlug) &&
    kioskKey !== activeKioskSlug;

  const hashClaimToken = extractClaimToken(location.hash);
  const rawClaimToken = activeKioskToken
    ? null
    : kioskKey?.trim() || hashClaimToken;
  const pendingClaimToken =
    rawClaimToken && rawClaimToken !== consumedClaimToken
      ? rawClaimToken
      : null;

  const [status, setStatus] = useState<KioskStatus>({ kind: "ready" });
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState("");
  const [scanSeq, setScanSeq] = useState(0);
  const [lateOutRemainingSeconds, setLateOutRemainingSeconds] = useState(
    Math.ceil(lateOutCooldownMs / 1000),
  );

  const resetTimerRef = useRef<number | null>(null);
  const lateOutTickRef = useRef<number | null>(null);
  const resetDeadlineRef = useRef<number | null>(null);
  const isBusyRef = useRef(false);
  const lastScannedRef = useRef<{ token: string; at: number } | null>(null);

  const clearResetTimer = useCallback(() => {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    if (lateOutTickRef.current !== null) {
      window.clearInterval(lateOutTickRef.current);
      lateOutTickRef.current = null;
    }
    resetDeadlineRef.current = null;
  }, []);

  const lockScannerSession = useCallback(
    (message: string) => {
      clearResetTimer();
      clearKioskToken();
      isBusyRef.current = false;
      lastScannedRef.current = null;
      setStatus({ kind: "ready" });
      setSessionLockMessage(message);
    },
    [clearResetTimer],
  );

  /* Load active schedule and today's QR scans once device session is active */
  const {
    data: bootstrapData,
    error: bootstrapError,
    isSuccess: isBootstrapReady,
  } = useQuery({
    ...scannerBootstrapQueryOptions(),
    enabled: !pendingClaimToken && !sessionLockMessage,
  });

  const bootstrapLockMessage =
    !pendingClaimToken && bootstrapError && isUnauthorizedError(bootstrapError)
      ? "No active scanner session on this device. Open a valid scanner URL generated by your administrator."
      : null;

  const effectiveLockMessage = pendingClaimToken
    ? null
    : (sessionLockMessage ?? bootstrapLockMessage);

  useEffect(() => {
    if (bootstrapLockMessage) {
      clearKioskToken();
    }
  }, [bootstrapLockMessage]);

  const activeSchedule = bootstrapData?.active_schedule ?? null;
  const sessionExpiresAt =
    claimedExpiresAt ?? bootstrapData?.session_expires_at ?? null;

  /* Exchange one-time URL token for a device-bound scanner:kiosk token and unique URL slug */
  const handleActivateDevice = async () => {
    if (!pendingClaimToken || isClaiming) return;
    const tokenToClaim = pendingClaimToken;
    setIsClaiming(true);
    try {
      const claimed = await scannerApi.claim(tokenToClaim);
      const slug = generateKioskSlug();
      setKioskToken(claimed.token);
      setKioskSlug(slug);
      setClaimedExpiresAt(claimed.expires_at);
      setConsumedClaimToken(tokenToClaim);
      stripUrlHash();
      setSessionLockMessage(null);
      setIsInvalidUrl(false);
      navigate(`/scanner/${encodeURIComponent(slug)}`, { replace: true });
      await queryClient.invalidateQueries({
        queryKey: scannerBootstrapQueryOptions().queryKey,
      });
    } catch (error) {
      setConsumedClaimToken(tokenToClaim);
      stripUrlHash();
      if (
        error instanceof ApiError &&
        (error.status === 401 || error.status === 403 || error.status === 404)
      ) {
        clearKioskToken();
        setIsInvalidUrl(true);
      } else {
        lockScannerSession(
          error instanceof ApiError
            ? error.message
            : "This scanner activation link has already been used or has expired. Ask your administrator to generate a new scanner URL.",
        );
      }
    } finally {
      setIsClaiming(false);
    }
  };

  /* Instant cross-tab lock when admin clicks End Scanning in another tab of the same browser */
  useEffect(() => {
    if (pendingClaimToken || effectiveLockMessage) return;

    const handleStorage = (event: StorageEvent) => {
      if (event.key === KIOSK_TOKEN_STORAGE_KEY && !event.newValue) {
        lockScannerSession(
          "This scanner session has expired or was ended by the administrator.",
        );
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [effectiveLockMessage, lockScannerSession, pendingClaimToken]);

  /* Fast 5s heartbeat + focus/visibility re-check so remote revocation shuts off table laptop camera quickly */
  useEffect(() => {
    if (pendingClaimToken || effectiveLockMessage) return;
    const hasKioskToken = Boolean(getKioskToken());
    if (!hasKioskToken && heartbeatIntervalMs === undefined) return;

    const verifyStatus = async () => {
      if (heartbeatIntervalMs === undefined && !getKioskToken()) {
        lockScannerSession(
          "This scanner session has expired or was ended by the administrator.",
        );
        return;
      }

      try {
        const res = await scannerApi.status();
        if (res.expires_at) {
          setClaimedExpiresAt(res.expires_at);
        }
      } catch (error) {
        if (isUnauthorizedError(error)) {
          lockScannerSession(
            "This scanner session has expired or was ended by the administrator.",
          );
        }
      }
    };

    const intervalMs = heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_MS;
    const interval = window.setInterval(() => {
      void verifyStatus();
    }, intervalMs);

    const handleFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void verifyStatus();
      }
    };

    window.addEventListener("focus", handleFocusOrVisible);
    document.addEventListener("visibilitychange", handleFocusOrVisible);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", handleFocusOrVisible);
      document.removeEventListener("visibilitychange", handleFocusOrVisible);
    };
  }, [
    effectiveLockMessage,
    heartbeatIntervalMs,
    lockScannerSession,
    pendingClaimToken,
  ]);

  /* Exact cutoff timer for Asia/Manila end-of-day session expiration */
  useEffect(() => {
    if (!sessionExpiresAt || pendingClaimToken || effectiveLockMessage) return;
    const expiryMs = new Date(sessionExpiresAt).getTime();
    if (Number.isNaN(expiryMs)) return;

    const delayMs = Math.max(0, expiryMs - Date.now());
    const timer = window.setTimeout(
      () => {
        lockScannerSession(
          "This scanner session has reached its scheduled expiration.",
        );
      },
      Math.min(MAX_TIMEOUT_MS, delayMs),
    );

    return () => window.clearTimeout(timer);
  }, [
    effectiveLockMessage,
    lockScannerSession,
    pendingClaimToken,
    sessionExpiresAt,
  ]);

  /* Keep table laptop screen awake while scanner is active using the Screen Wake Lock API */
  useEffect(() => {
    if (pendingClaimToken || effectiveLockMessage) return;
    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) return;

    let wakeLock: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquireWakeLock = async () => {
      try {
        const sentinel = await navigator.wakeLock.request("screen");
        if (cancelled) {
          await sentinel.release();
          return;
        }
        wakeLock = sentinel;
      } catch {
        // Ignore when browser denies wake lock in background tabs or unsupported contexts.
      }
    };

    void acquireWakeLock();

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && !cancelled) {
        void acquireWakeLock();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (wakeLock) {
        void wakeLock.release().catch(() => undefined);
      }
    };
  }, [effectiveLockMessage, pendingClaimToken]);

  /* Track browser fullscreen changes for the kiosk header toggle */
  useEffect(() => {
    if (typeof document === "undefined") return;
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () =>
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  const handleToggleFullscreen = async () => {
    if (typeof document === "undefined") return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Ignore if fullscreen is blocked by browser policy.
    }
  };

  /* Browser online/offline status listener per Decision D8 */
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const resetToReady = useCallback(() => {
    clearResetTimer();
    isBusyRef.current = false;
    lastScannedRef.current = null;
    setStatus({ kind: "ready" });
  }, [clearResetTimer]);

  useEffect(() => {
    return () => clearResetTimer();
  }, [clearResetTimer]);

  /* Start the auto-reset timeout back to Ready state */
  const scheduleAutoReset = useCallback(
    (durationMs = autoResetMs) => {
      clearResetTimer();
      resetDeadlineRef.current = Date.now() + durationMs;
      resetTimerRef.current = window.setTimeout(() => {
        resetToReady();
      }, durationMs);
    },
    [autoResetMs, clearResetTimer, resetToReady],
  );

  const isLateOutModal =
    status.kind === "result" &&
    status.result.state === "success" &&
    Boolean(status.result.is_late_out_scan);

  /* Allow Esc / Space / Enter to dismiss normal result or error feedback immediately */
  useEffect(() => {
    if (
      (status.kind !== "result" && status.kind !== "network_error") ||
      isLateOutModal
    ) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" ||
        event.key === "Enter" ||
        event.key === " "
      ) {
        event.preventDefault();
        resetToReady();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isLateOutModal, resetToReady, status.kind]);

  /* Submit scanned QR token to backend single-source-of-truth endpoint */
  const handleScanToken = useCallback(
    async (rawToken: string) => {
      const token = rawToken.trim();
      if (!token || isBusyRef.current) return;

      const last = lastScannedRef.current;
      if (
        last &&
        last.token === token &&
        Date.now() - last.at < SAME_TOKEN_DEBOUNCE_MS
      ) {
        return;
      }

      isBusyRef.current = true;
      lastScannedRef.current = { token, at: Date.now() };
      clearResetTimer();
      setStatus({ kind: "processing" });

      try {
        const result = await scannerApi.scan(token);
        setScanSeq((seq) => seq + 1);
        setStatus({ kind: "result", result });
        playScanFeedbackTone(toneForResultState(result.state));

        if (result.state === "success" && result.is_late_out_scan) {
          const initialSeconds = Math.max(
            1,
            Math.ceil(lateOutCooldownMs / 1000),
          );
          setLateOutRemainingSeconds(initialSeconds);
          scheduleAutoReset(lateOutCooldownMs);
          lateOutTickRef.current = window.setInterval(() => {
            if (resetDeadlineRef.current === null) return;
            const remaining = Math.max(
              0,
              Math.ceil((resetDeadlineRef.current - Date.now()) / 1000),
            );
            setLateOutRemainingSeconds(remaining);
          }, 250);
        } else {
          // Allow another intern's QR to immediately replace the 15s profile card
          isBusyRef.current = false;
          scheduleAutoReset(autoResetMs);
        }
      } catch (err) {
        if (isUnauthorizedError(err)) {
          playScanFeedbackTone("error");
          lockScannerSession(
            "This scanner session has expired or was ended by the administrator.",
          );
          return;
        }

        const message =
          err instanceof ApiError
            ? err.message
            : "Unable to reach the attendance server. Check your network connection and try again.";

        isBusyRef.current = false;
        setScanSeq((seq) => seq + 1);
        setStatus({ kind: "network_error", message });
        playScanFeedbackTone("error");
        scheduleAutoReset(autoResetMs);
      }
    },
    [
      autoResetMs,
      clearResetTimer,
      lateOutCooldownMs,
      lockScannerSession,
      scheduleAutoReset,
    ],
  );

  const handleCamerasLoaded = useCallback((loaded: CameraDevice[]) => {
    setCameras(loaded);
  }, []);

  const handleCameraScan = useCallback(
    (token: string) => {
      void handleScanToken(token);
    },
    [handleScanToken],
  );

  /* Gate 0: Tampered or invalid unique scanner URL returns 404 Not Found */
  if (isSlugMismatch || isInvalidUrl) {
    return (
      <StatusErrorPage
        status={404}
        title="Invalid Scanner URL"
        description="This scanner link is invalid, modified, or has already been used. Ask your administrator for a valid scanner URL."
      />
    );
  }

  /* Gate 1: One-time activation prompt when `/scanner/<claim_token>` is opened on the table laptop */
  if (pendingClaimToken) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center bg-[var(--kiosk-bg)] p-6 text-white select-none">
        <div className="w-full max-w-md rounded-2xl border border-[var(--kiosk-border)] bg-[var(--kiosk-surface)] p-6 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--dswd-primary)]/35 text-sky-300 ring-1 ring-sky-400/25">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-white">
                Activate Attendance Scanner
              </h1>
              <p className="text-xs text-[var(--kiosk-text-muted)]">
                DSWD OJT Daily Time Record Kiosk
              </p>
            </div>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-[var(--kiosk-text-soft)]">
            Bind this scanner session to this dedicated device. Once activated,
            this URL cannot be reused on any other computer or phone.
          </p>

          <button
            type="button"
            disabled={isClaiming}
            onClick={() => void handleActivateDevice()}
            className="mt-5 inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--dswd-primary)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--kiosk-primary-hover)] focus:outline-none focus:ring-2 focus:ring-sky-400/50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <ScanLine className="size-4" aria-hidden="true" />
            <span>
              {isClaiming ? "Activating Device..." : "Activate on This Device"}
            </span>
          </button>
        </div>
      </div>
    );
  }

  /* Gate 2: Locked screen when no valid kiosk token exists, session expired, or admin revoked link */
  if (effectiveLockMessage) {
    return (
      <div
        data-testid="scanner-locked-screen"
        className="flex h-screen w-screen flex-col items-center justify-center bg-[var(--kiosk-bg)] p-6 text-white select-none"
      >
        <div className="w-full max-w-md rounded-2xl border border-[var(--kiosk-border)] bg-[var(--kiosk-surface)] p-6 text-center shadow-2xl">
          <div className="mx-auto flex size-11 items-center justify-center rounded-xl bg-[var(--status-danger)]/15 text-red-300 ring-1 ring-[var(--status-danger)]/35">
            <Lock className="size-5" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-base font-semibold tracking-tight text-white">
            Scanner Session Inactive
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[var(--kiosk-text-soft)]">
            {effectiveLockMessage}
          </p>
        </div>
      </div>
    );
  }

  const isPaused = status.kind === "processing" || isLateOutModal;
  const panelDataState =
    status.kind === "result" ? status.result.state : status.kind;

  const viewfinderRingClass =
    status.kind === "processing"
      ? "ring-2 ring-[var(--status-info)]/80 border-[var(--status-info)]/50"
      : status.kind === "network_error"
        ? "ring-2 ring-[var(--status-danger)]/80 border-[var(--status-danger)]/50"
        : status.kind === "result"
          ? status.result.state === "success"
            ? status.result.is_late_out_scan
              ? "ring-2 ring-[var(--status-warning)]/80 border-[var(--status-warning)]/50"
              : "ring-2 ring-[var(--status-success)]/80 border-[var(--status-success)]/50"
            : status.result.state === "completed"
              ? "ring-2 ring-[var(--status-info)]/80 border-[var(--status-info)]/50"
              : status.result.state === "duplicate" ||
                  status.result.state === "invalid_time"
                ? "ring-2 ring-[var(--status-warning)]/80 border-[var(--status-warning)]/50"
                : "ring-2 ring-[var(--status-danger)]/80 border-[var(--status-danger)]/50"
          : "border-[var(--kiosk-border)]";

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-[var(--kiosk-bg)] text-white select-none">
      {/* Compact 3-zone top bar: left kiosk identity (no admin Back link), center Manila clock, right controls */}
      <header className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <img
            src={dswdSquareLogo}
            alt="DSWD"
            className="size-7 shrink-0 rounded bg-white/95 p-0.5 object-contain"
          />
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold tracking-tight text-white">
              DSWD OJT Scanner
            </p>
            {sessionExpiresAt && (
              <p className="hidden truncate text-[10px] text-[var(--kiosk-text-muted)] tabular-nums md:block">
                Active until {formatManilaDateTime(sessionExpiresAt)}
              </p>
            )}
          </div>
        </div>

        {/* Center: isolated Asia/Manila clock + live session window badge */}
        <ManilaClock schedule={activeSchedule} />

        <div className="flex items-center justify-end gap-2">
          {/* Show connectivity badge only when offline */}
          {!isOnline && (
            <div className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-red-500/20 px-2.5 text-xs font-medium text-red-200 ring-1 ring-red-400/30">
              <WifiOff className="size-3.5" />
              <span className="hidden sm:inline">Offline</span>
            </div>
          )}

          {cameras.length > 1 && (
            <select
              aria-label="Select camera"
              value={selectedCameraId || cameras[0]?.id || ""}
              onChange={(e) => setSelectedCameraId(e.target.value)}
              className="h-8 max-w-[180px] cursor-pointer truncate rounded-lg border border-[var(--kiosk-border)] bg-[var(--kiosk-surface-elevated)] px-2.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-white/25"
            >
              {cameras.map((cam, index) => (
                <option
                  key={cam.id}
                  value={cam.id}
                  className="bg-[var(--kiosk-bg)] text-white"
                >
                  {cam.label || `Camera ${index + 1}`}
                </option>
              ))}
            </select>
          )}

          {/* Top-right Manila date + Fullscreen kiosk toggle */}
          <ManilaDate />

          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-[var(--kiosk-border)] bg-[var(--kiosk-surface-elevated)] text-[var(--kiosk-text-bright)] transition-colors hover:bg-white/12 hover:text-white focus:outline-none focus:ring-2 focus:ring-white/25"
          >
            {isFullscreen ? (
              <Minimize2 className="size-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="size-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Main 2:1 scanner / attendance logs workspace */}
      <main className="grid min-h-0 flex-1 grid-cols-1 gap-4 px-4 pb-4 sm:px-6 sm:pb-5 lg:grid-cols-[2fr_1fr]">
        {/* Left column: Full-height camera viewfinder */}
        <section className="flex min-h-0 flex-col">
          <div
            className={`relative min-h-[280px] flex-1 overflow-hidden rounded-xl border bg-[var(--kiosk-surface)] transition-all duration-200 ${viewfinderRingClass}`}
          >
            {disableCamera || !isBootstrapReady ? (
              <div className="flex h-full w-full flex-col items-center justify-center bg-[var(--kiosk-surface)] text-[var(--kiosk-text-muted)]">
                <QrCode className="size-10 opacity-40" />
                <p className="mt-2 text-xs">
                  {disableCamera
                    ? "Camera Preview Disabled"
                    : "Connecting Scanner..."}
                </p>
              </div>
            ) : (
              <QrCameraScanner
                isPaused={isPaused}
                onScan={handleCameraScan}
                onCamerasLoaded={handleCamerasLoaded}
                selectedCameraId={selectedCameraId}
              />
            )}

            {/* Floating viewfinder status pill */}
            {status.kind === "ready" && (
              <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex justify-center">
                <div className="inline-flex items-center gap-2 rounded-full border border-[var(--kiosk-border-strong)] bg-[var(--kiosk-surface)]/90 px-3.5 py-1.5 text-white">
                  <span className="size-2 animate-pulse rounded-full bg-[var(--status-success)]" />
                  <span className="text-xs font-medium">Waiting for Scan</span>
                </div>
              </div>
            )}

            {status.kind === "processing" && (
              <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex justify-center">
                <div className="inline-flex items-center gap-2 rounded-full border border-[var(--status-info)]/40 bg-[var(--kiosk-surface)]/90 px-3.5 py-1.5 text-sky-200">
                  <span className="size-2 animate-ping rounded-full bg-[var(--status-info)]" />
                  <span className="text-xs font-medium">Verifying QR...</span>
                </div>
              </div>
            )}

            {status.kind === "result" && !isLateOutModal && (
              <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex justify-center">
                <div className="inline-flex items-center gap-2 rounded-full border border-[var(--kiosk-border-strong)] bg-[var(--kiosk-surface)]/90 px-3.5 py-1.5 text-[var(--kiosk-text-bright)]">
                  <span className="size-2 animate-pulse rounded-full bg-[var(--status-success)]" />
                  <span className="text-xs font-medium">
                    Ready for Next Scan
                  </span>
                </div>
              </div>
            )}

            {/* Modal overlay shown ONLY for missed Morning Time-Out (synced to 5s backend cooldown) */}
            {isLateOutModal && status.kind === "result" && (
              <div
                data-testid="scanner-modal-backdrop"
                className="absolute inset-0 z-30 flex items-center justify-center bg-[var(--kiosk-surface)]/80 p-5 backdrop-blur-xs sm:p-8"
              >
                <div className="w-full max-w-lg">
                  <ScanStatusModal
                    result={status.result}
                    remainingSeconds={lateOutRemainingSeconds}
                    cooldownMs={lateOutCooldownMs}
                  />
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right column: Single source of truth for idle welcome and scan feedback */}
        <aside
          data-testid="scanner-status-panel"
          data-state={panelDataState}
          className="relative flex min-h-0 flex-col overflow-hidden rounded-xl border border-[var(--kiosk-border)] bg-[var(--kiosk-surface-soft)]"
        >
          {/* Top verdict band: state-tinted header carrying the live scan verdict */}
          <div
            className={`flex shrink-0 items-center justify-center gap-2 border-b px-5 py-3.5 text-center transition-colors ${
              status.kind === "processing"
                ? "border-[var(--status-info)]/30 bg-[var(--status-info)]/10 text-sky-200"
                : status.kind === "network_error"
                  ? "border-[var(--status-danger)]/35 bg-[var(--status-danger)]/15 text-red-200"
                  : status.kind === "result"
                    ? status.result.state === "success"
                      ? "border-[var(--status-success)]/30 bg-[var(--status-success)]/15 text-emerald-200"
                      : status.result.state === "completed"
                        ? "border-[var(--status-info)]/30 bg-[var(--status-info)]/15 text-sky-200"
                        : status.result.state === "duplicate" ||
                            status.result.state === "invalid_time"
                          ? "border-[var(--status-warning)]/35 bg-[var(--status-warning)]/15 text-amber-200"
                          : "border-[var(--status-danger)]/35 bg-[var(--status-danger)]/15 text-red-200"
                    : "border-[var(--kiosk-border)] text-white"
            }`}
          >
            {status.kind === "result" && (
              <ResultStateIcon state={status.result.state} />
            )}
            {status.kind === "network_error" && (
              <WifiOff
                className="size-4 shrink-0 text-red-300"
                aria-hidden="true"
              />
            )}
            <h2 className="truncate text-sm font-semibold tracking-tight">
              {status.kind === "ready"
                ? "Attendance Status"
                : status.kind === "processing"
                  ? "Verifying QR Code..."
                  : status.kind === "network_error"
                    ? "Server Unreachable"
                    : status.result.message}
            </h2>
          </div>

          {/* Scrollable panel body: identity + attendance receipt */}
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-6 text-center">
            {status.kind === "ready" && (
              <div className="flex max-w-xs flex-col items-center">
                <div className="flex size-24 items-center justify-center rounded-full border border-[var(--kiosk-border-strong)] bg-[var(--kiosk-surface-elevated)] text-[var(--kiosk-text-muted)]">
                  <QrCode className="size-10 opacity-80" aria-hidden="true" />
                </div>
                <h3 className="mt-5 text-lg font-semibold text-white">
                  Ready to Scan
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--kiosk-text-muted)]">
                  Hold your DSWD OJT QR ID steady in front of the camera to
                  record your attendance.
                </p>
              </div>
            )}

            {status.kind === "processing" && (
              <div
                role="status"
                aria-live="polite"
                data-testid="scanner-verifying-state"
                className="flex max-w-xs flex-col items-center"
              >
                <LoadingWave />
                <h3 className="mt-4 text-base font-semibold text-white">
                  Checking Attendance...
                </h3>
                <p className="mt-1.5 text-xs text-[var(--kiosk-text-muted)]">
                  Please hold still for a moment.
                </p>
              </div>
            )}

            {status.kind === "network_error" && (
              <div
                key={`err-${scanSeq}`}
                role="alert"
                className="animate-in fade-in zoom-in-95 flex w-full flex-col items-center duration-150"
              >
                <div className="flex size-24 items-center justify-center rounded-full border border-[var(--status-danger)]/35 bg-[var(--status-danger)]/15 text-red-300">
                  <WifiOff className="size-10" aria-hidden="true" />
                </div>
                <p className="mt-5 text-sm leading-relaxed text-[var(--kiosk-text-soft)]">
                  {status.message}
                </p>
              </div>
            )}

            {status.kind === "result" && status.result.intern_name && (
              <div
                key={`res-${scanSeq}`}
                role={
                  status.result.state === "success" ||
                  status.result.state === "completed"
                    ? "status"
                    : "alert"
                }
                aria-live={
                  status.result.state === "success" ||
                  status.result.state === "completed"
                    ? "polite"
                    : "assertive"
                }
                className="animate-in fade-in zoom-in-95 flex w-full flex-col items-center duration-150"
              >
                {/* Large intern profile photo with instant initials fallback & semantic outcome badge */}
                <InternScanAvatar
                  name={status.result.intern_name}
                  photoUrl={status.result.photo_url}
                  state={status.result.state}
                />

                {/* Intern identity */}
                <h3 className="mt-4 text-xl font-bold leading-snug tracking-tight text-white sm:text-2xl">
                  {status.result.intern_name}
                </h3>

                {status.result.state === "success" && (
                  <p className="mt-1 text-sm font-medium text-emerald-300">
                    {getManilaGreeting()}
                  </p>
                )}

                {/* Status badges */}
                {(status.result.state !== "success" ||
                  status.result.is_late ||
                  status.result.is_late_out_scan) && (
                  <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
                    {status.result.state !== "success" && (
                      <StatePill state={status.result.state} />
                    )}
                    {status.result.state === "success" &&
                      status.result.is_late && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-warning)]/20 px-2.5 py-0.5 text-xs font-semibold text-amber-300 ring-1 ring-[var(--status-warning)]/35">
                          <AlertTriangle
                            className="size-3"
                            aria-hidden="true"
                          />
                          Marked Late
                        </span>
                      )}
                    {status.result.state === "success" &&
                      status.result.is_late_out_scan && (
                        <span className="rounded-full bg-[var(--status-warning)]/20 px-2.5 py-0.5 text-xs font-semibold text-amber-300 ring-1 ring-[var(--status-warning)]/35">
                          Late Out
                        </span>
                      )}
                  </div>
                )}

                {/* Full-width 2-row attendance receipt */}
                {status.result.state === "success" && (
                  <div className="mt-5 w-full overflow-hidden rounded-xl border border-[var(--kiosk-border)] bg-[var(--kiosk-surface-elevated)]">
                    <div className="px-4 py-3 text-center">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--kiosk-text-muted)]">
                        Credited Time
                      </p>
                      <p className="mt-0.5 text-2xl font-bold tabular-nums tracking-tight text-white">
                        {status.result.credited_time ??
                          status.result.recorded_time ??
                          "—"}
                      </p>
                      {status.result.credited_at &&
                        status.result.recorded_at &&
                        status.result.credited_at !==
                          status.result.recorded_at && (
                          <p className="mt-0.5 text-xs tabular-nums text-[var(--kiosk-text-muted)]">
                            Scanned {status.result.recorded_time}
                          </p>
                        )}
                    </div>
                    <div className="grid grid-cols-2 divide-x divide-[var(--kiosk-border)] border-t border-[var(--kiosk-border)] text-left">
                      <div className="px-4 py-2.5">
                        <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--kiosk-text-muted)]">
                          Action
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-white">
                          {status.result.action ?? "—"}
                        </p>
                      </div>
                      <div className="px-4 py-2.5">
                        <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--kiosk-text-muted)]">
                          Session
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-white">
                          {status.result.session_label ?? "—"}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Duplicate cooldown guidance */}
                {status.result.state === "duplicate" &&
                  status.result.session_label && (
                    <p className="mt-4 w-full rounded-xl border border-[var(--status-warning)]/30 bg-[var(--status-warning)]/10 px-4 py-3 text-xs font-medium leading-relaxed text-amber-200">
                      {status.result.retry_after_seconds &&
                      status.result.retry_after_seconds > 0
                        ? `${status.result.session_label} already recorded. Please wait ${
                            status.result.retry_after_seconds >= 60
                              ? `${Math.ceil(status.result.retry_after_seconds / 60)} min`
                              : `${status.result.retry_after_seconds} sec`
                          } before scanning again.`
                        : `${status.result.session_label} already recorded today.`}
                    </p>
                  )}
              </div>
            )}

            {status.kind === "result" && !status.result.intern_name && (
              <div
                key={`anon-${scanSeq}`}
                role="alert"
                className="animate-in fade-in zoom-in-95 flex w-full flex-col items-center duration-150"
              >
                <div className="flex size-24 items-center justify-center rounded-full border border-[var(--status-danger)]/35 bg-[var(--status-danger)]/15 text-red-300">
                  <XCircle className="size-10" aria-hidden="true" />
                </div>
                <p className="mt-5 text-sm leading-relaxed text-[var(--kiosk-text-soft)]">
                  Please present a valid, active DSWD OJT QR ID card.
                </p>
              </div>
            )}
          </div>

          {/* Pinned footer action for normal results & errors */}
          {(status.kind === "result" || status.kind === "network_error") &&
            !isLateOutModal && (
              <div className="shrink-0 border-t border-[var(--kiosk-border)] px-5 py-3.5">
                <button
                  type="button"
                  onClick={resetToReady}
                  className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--kiosk-border-strong)] bg-white/10 px-4 text-sm font-medium text-white transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                >
                  <RotateCcw className="size-4" aria-hidden="true" />
                  {status.kind === "network_error"
                    ? "Return to Ready"
                    : "Scan Next Now"}
                </button>
              </div>
            )}

          {/* Bottom auto-reset countdown bar on the right panel for normal results & errors */}
          {(status.kind === "result" || status.kind === "network_error") &&
            !isLateOutModal && (
              <div className="absolute inset-x-0 bottom-0 h-1 bg-[var(--kiosk-border)]">
                <div
                  key={`bar-${scanSeq}`}
                  data-testid="scanner-countdown-bar"
                  className={`animate-scan-countdown h-full w-full ${
                    status.kind === "network_error"
                      ? "bg-[var(--status-danger)]"
                      : status.result.state === "success"
                        ? "bg-[var(--status-success)]"
                        : status.result.state === "completed"
                          ? "bg-[var(--status-info)]"
                          : status.result.state === "duplicate" ||
                              status.result.state === "invalid_time"
                            ? "bg-[var(--status-warning)]"
                            : "bg-[var(--status-danger)]"
                  }`}
                  style={{
                    animationDuration: `${autoResetMs}ms`,
                  }}
                />
              </div>
            )}
        </aside>
      </main>
    </div>
  );
}

/* Self-contained live Asia/Manila time + session window indicator */
function ManilaClock({ schedule }: { schedule: WorkSchedule | null }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  const { hm, seconds, period } = formatManilaTimeParts(now);
  const sessionStatus = schedule
    ? getDisplaySessionStatus(now, schedule)
    : null;

  const labelStyles: Record<SessionBannerTone, string> = {
    open: "text-emerald-300",
    late: "text-amber-300",
    out: "text-sky-300",
    closed: "text-[var(--kiosk-text-bright)]",
  };

  return (
    <div className="flex items-center justify-center gap-3">
      <div className="flex items-baseline font-mono leading-none tabular-nums tracking-tight">
        <span className="text-2xl font-bold text-white sm:text-3xl">{hm}</span>
        <span className="text-lg font-medium text-[var(--kiosk-text-muted)] sm:text-xl">
          :{seconds}
        </span>
        <span className="ml-1.5 text-xs font-semibold tracking-wider text-[var(--kiosk-text-muted)] sm:text-sm">
          {period}
        </span>
      </div>

      {sessionStatus && (
        <>
          <span aria-hidden="true" className="h-4 w-px bg-white/15" />
          <span
            className={`text-xs font-semibold tracking-tight sm:text-sm ${labelStyles[sessionStatus.tone]}`}
          >
            {sessionStatus.label}
          </span>
        </>
      )}
    </div>
  );
}

/* Isolated Manila date label on top-right */
function ManilaDate() {
  const [dateLabel, setDateLabel] = useState(() =>
    formatManilaDate(new Date()),
  );

  useEffect(() => {
    const interval = window.setInterval(
      () => setDateLabel(formatManilaDate(new Date())),
      60_000,
    );
    return () => window.clearInterval(interval);
  }, []);

  return (
    <span className="hidden pl-1.5 text-xs font-medium text-[var(--kiosk-text-muted)] sm:inline">
      {dateLabel}
    </span>
  );
}

/* Intern avatar: renders initials immediately and fades in photo on load, falling back cleanly on error */
function InternScanAvatar({
  name,
  photoUrl,
  state,
}: {
  name: string;
  photoUrl?: string | null;
  state: ScanResultState;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(photoUrl) && !failed;

  return (
    <div
      role={showImage ? undefined : "img"}
      aria-label={showImage ? undefined : `${name} avatar`}
      className={`relative flex size-32 items-center justify-center rounded-full border-[3px] bg-gradient-to-br from-[var(--kiosk-avatar-from)] to-[var(--kiosk-avatar-to)] text-4xl font-bold tracking-wide text-white shadow-lg sm:size-36 ${
        state === "success"
          ? "border-[var(--status-success)]/80"
          : state === "completed"
            ? "border-[var(--status-info)]/80"
            : state === "duplicate" || state === "invalid_time"
              ? "border-[var(--status-warning)]/80"
              : "border-[var(--status-danger)]/80"
      }`}
    >
      <span aria-hidden={showImage}>{getInternInitials(name)}</span>
      {showImage && (
        <img
          src={photoUrl!}
          alt={name}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`absolute inset-0 size-full rounded-full object-cover transition-opacity duration-150 ${
            loaded ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
      <span className="absolute right-0.5 bottom-0.5 z-10 flex size-9 items-center justify-center rounded-full border-2 border-[var(--kiosk-surface)] bg-[var(--kiosk-bg)] shadow-md">
        <ResultStateIcon state={state} />
      </span>
    </div>
  );
}

function ResultStateIcon({ state }: { state: ScanResultState }) {
  if (state === "success") {
    return (
      <CheckCircle2
        className="size-4 shrink-0 text-emerald-400"
        aria-hidden="true"
      />
    );
  }
  if (state === "completed") {
    return (
      <CheckCircle2
        className="size-4 shrink-0 text-sky-400"
        aria-hidden="true"
      />
    );
  }
  if (state === "duplicate") {
    return (
      <AlertTriangle
        className="size-4 shrink-0 text-amber-400"
        aria-hidden="true"
      />
    );
  }
  if (state === "invalid_time") {
    return (
      <Clock className="size-4 shrink-0 text-amber-400" aria-hidden="true" />
    );
  }
  if (state === "not_approved") {
    return (
      <ShieldAlert
        className="size-4 shrink-0 text-red-400"
        aria-hidden="true"
      />
    );
  }
  return (
    <XCircle className="size-4 shrink-0 text-red-400" aria-hidden="true" />
  );
}

function StatePill({ state }: { state: ScanResultState }) {
  const styles: Record<ScanResultState, string> = {
    success: "bg-emerald-500/20 text-emerald-300",
    duplicate: "bg-amber-500/20 text-amber-300",
    invalid_time: "bg-amber-500/20 text-amber-300",
    completed: "bg-blue-500/20 text-blue-300",
    invalid_qr: "bg-red-500/20 text-red-300",
    not_approved: "bg-red-500/20 text-red-300",
  };

  const labels: Record<ScanResultState, string> = {
    success: "Recorded",
    duplicate: "Duplicate",
    invalid_time: "Off Schedule",
    completed: "Completed",
    invalid_qr: "Invalid QR",
    not_approved: "Not Approved",
  };

  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${styles[state]}`}
    >
      {labels[state]}
    </span>
  );
}
