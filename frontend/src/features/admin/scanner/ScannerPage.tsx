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
      <div className="flex min-h-dvh w-full flex-col items-center justify-center bg-[var(--kiosk-bg)] p-4 text-white select-none sm:p-6">
        <div className="w-full max-w-md rounded-2xl border border-[var(--kiosk-border)] bg-[var(--kiosk-surface)] p-5 shadow-2xl sm:p-6 2xl:max-w-lg 2xl:p-8">
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--dswd-primary)]/35 text-sky-300 ring-1 ring-sky-400/25 2xl:size-12">
              <ShieldCheck className="size-5 2xl:size-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-white 2xl:text-lg">
                Activate Attendance Scanner
              </h1>
              <p className="text-xs text-[var(--kiosk-text-muted)] 2xl:text-sm">
                DSWD OJT Daily Time Record Kiosk
              </p>
            </div>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-[var(--kiosk-text-soft)] 2xl:text-sm">
            Bind this scanner session to this dedicated device. Once activated,
            this URL cannot be reused on any other computer or phone.
          </p>

          <button
            type="button"
            disabled={isClaiming}
            onClick={() => void handleActivateDevice()}
            className="mt-5 inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--dswd-primary)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--kiosk-primary-hover)] focus:outline-none focus:ring-2 focus:ring-sky-400/50 disabled:cursor-not-allowed disabled:opacity-60 2xl:h-11 2xl:text-sm"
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
        className="flex min-h-dvh w-full flex-col items-center justify-center bg-[var(--kiosk-bg)] p-4 text-white select-none sm:p-6"
      >
        <div className="w-full max-w-md rounded-2xl border border-[var(--kiosk-border)] bg-[var(--kiosk-surface)] p-5 text-center shadow-2xl sm:p-6 2xl:max-w-lg 2xl:p-8">
          <div className="mx-auto flex size-11 items-center justify-center rounded-xl bg-[var(--status-danger)]/15 text-red-300 ring-1 ring-[var(--status-danger)]/35 2xl:size-14">
            <Lock className="size-5 2xl:size-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-base font-semibold tracking-tight text-white 2xl:text-lg">
            Scanner Session Inactive
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[var(--kiosk-text-soft)] 2xl:text-sm">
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
    <div className="relative flex min-h-dvh w-full flex-col bg-[var(--kiosk-bg)] text-white select-none md:h-dvh md:overflow-hidden">
      {/* Responsive top bar: 2-row stack on mobile, 3-zone bar on medium and big screens */}
      <header className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-3 py-2.5 sm:px-5 sm:py-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:gap-3 lg:px-6 2xl:px-8 2xl:py-4">
        <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-2 sm:gap-2.5">
          <img
            src={dswdSquareLogo}
            alt="DSWD"
            className="size-7 shrink-0 rounded bg-white/95 p-0.5 object-contain 2xl:size-9"
          />
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold tracking-tight text-white sm:text-sm 2xl:text-base">
              DSWD OJT Scanner
            </p>
            {sessionExpiresAt && (
              <p className="hidden truncate text-[10px] text-[var(--kiosk-text-muted)] tabular-nums lg:block 2xl:text-xs">
                Active until {formatManilaDateTime(sessionExpiresAt)}
              </p>
            )}
          </div>
        </div>

        {/* Center: isolated Asia/Manila clock + live session window badge */}
        <div className="col-span-2 row-start-2 flex justify-center border-t border-[var(--kiosk-border)]/70 pt-2 md:col-span-1 md:col-start-2 md:row-start-1 md:border-t-0 md:pt-0">
          <ManilaClock schedule={activeSchedule} />
        </div>

        <div className="col-start-2 row-start-1 flex items-center justify-end gap-1.5 sm:gap-2 md:col-start-3">
          {/* Show connectivity badge only when offline */}
          {!isOnline && (
            <div className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-red-500/20 px-2 text-xs font-medium text-red-200 ring-1 ring-red-400/30 sm:px-2.5 2xl:h-9 2xl:text-sm">
              <WifiOff className="size-3.5 shrink-0" />
              <span className="hidden sm:inline">Offline</span>
            </div>
          )}

          {cameras.length > 1 && (
            <select
              aria-label="Select camera"
              value={selectedCameraId || cameras[0]?.id || ""}
              onChange={(e) => setSelectedCameraId(e.target.value)}
              className="h-8 max-w-[120px] cursor-pointer truncate rounded-lg border border-[var(--kiosk-border)] bg-[var(--kiosk-surface-elevated)] px-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-white/25 sm:max-w-[160px] sm:px-2.5 md:max-w-[135px] lg:max-w-[180px] 2xl:h-9 2xl:max-w-[220px] 2xl:text-sm"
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
            className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[var(--kiosk-border)] bg-[var(--kiosk-surface-elevated)] text-[var(--kiosk-text-bright)] transition-colors hover:bg-white/12 hover:text-white focus:outline-none focus:ring-2 focus:ring-white/25 2xl:size-9"
          >
            {isFullscreen ? (
              <Minimize2 className="size-3.5 2xl:size-4" aria-hidden="true" />
            ) : (
              <Maximize2 className="size-3.5 2xl:size-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Main responsive workspace: stacked on mobile, side-by-side split on medium & big screens */}
      <main className="grid flex-1 grid-cols-1 gap-3 px-3 pb-3 sm:gap-4 sm:px-5 sm:pb-5 md:min-h-0 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:px-6 2xl:gap-6 2xl:px-8 2xl:pb-7">
        {/* Left column: Responsive camera viewfinder */}
        <section className="flex flex-col md:min-h-0">
          <div
            className={`relative h-[44dvh] min-h-[240px] max-h-[420px] w-full overflow-hidden rounded-xl border bg-[var(--kiosk-surface)] transition-all duration-200 sm:h-[46dvh] sm:max-h-[480px] md:h-auto md:min-h-0 md:max-h-none md:flex-1 2xl:rounded-2xl ${viewfinderRingClass}`}
          >
            {disableCamera || !isBootstrapReady ? (
              <div className="flex h-full w-full flex-col items-center justify-center bg-[var(--kiosk-surface)] text-[var(--kiosk-text-muted)]">
                <QrCode className="size-10 opacity-40 2xl:size-12" />
                <p className="mt-2 text-xs 2xl:text-sm">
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
              <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center sm:bottom-4 2xl:bottom-6">
                <div className="inline-flex items-center gap-2 rounded-full border border-[var(--kiosk-border-strong)] bg-[var(--kiosk-surface)]/90 px-3 py-1 text-white sm:px-3.5 sm:py-1.5 lg:px-4 lg:py-2 2xl:px-5 2xl:py-2.5">
                  <span className="size-2 animate-pulse rounded-full bg-[var(--status-success)]" />
                  <span className="text-xs font-medium lg:text-sm 2xl:text-base">
                    Waiting for Scan
                  </span>
                </div>
              </div>
            )}

            {status.kind === "processing" && (
              <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center sm:bottom-4 2xl:bottom-6">
                <div className="inline-flex items-center gap-2 rounded-full border border-[var(--status-info)]/40 bg-[var(--kiosk-surface)]/90 px-3 py-1 text-sky-200 sm:px-3.5 sm:py-1.5 lg:px-4 lg:py-2 2xl:px-5 2xl:py-2.5">
                  <span className="size-2 animate-ping rounded-full bg-[var(--status-info)]" />
                  <span className="text-xs font-medium lg:text-sm 2xl:text-base">
                    Verifying QR...
                  </span>
                </div>
              </div>
            )}

            {status.kind === "result" && !isLateOutModal && (
              <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center sm:bottom-4 2xl:bottom-6">
                <div className="inline-flex items-center gap-2 rounded-full border border-[var(--kiosk-border-strong)] bg-[var(--kiosk-surface)]/90 px-3 py-1 text-[var(--kiosk-text-bright)] sm:px-3.5 sm:py-1.5 lg:px-4 lg:py-2 2xl:px-5 2xl:py-2.5">
                  <span className="size-2 animate-pulse rounded-full bg-[var(--status-success)]" />
                  <span className="text-xs font-medium lg:text-sm 2xl:text-base">
                    Ready for Next Scan
                  </span>
                </div>
              </div>
            )}

            {/* Modal overlay shown ONLY for missed Morning Time-Out (synced to 5s backend cooldown) */}
            {isLateOutModal && status.kind === "result" && (
              <div
                data-testid="scanner-modal-backdrop"
                className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[var(--kiosk-surface)]/85 p-4 backdrop-blur-xs sm:p-6 md:absolute md:z-30 md:bg-[var(--kiosk-surface)]/80 lg:p-8"
              >
                <div className="w-full max-w-md lg:max-w-lg 2xl:max-w-xl">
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
          className="relative flex flex-col overflow-hidden rounded-xl border border-[var(--kiosk-border)] bg-[var(--kiosk-surface-soft)] md:min-h-0 2xl:rounded-2xl"
        >
          {/* Top verdict band: state-tinted header carrying the live scan verdict */}
          <div
            className={`flex shrink-0 items-center justify-center gap-2 border-b px-4 py-2.5 text-center transition-colors sm:px-5 sm:py-3 2xl:px-6 2xl:py-4 ${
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
            <h2 className="line-clamp-2 text-[clamp(0.875rem,1.3vmin,1.375rem)] font-semibold leading-snug tracking-tight">
              {status.kind === "ready"
                ? "Attendance Status"
                : status.kind === "processing"
                  ? "Verifying QR Code..."
                  : status.kind === "network_error"
                    ? "Server Unreachable"
                    : status.result.message}
            </h2>
          </div>

          {/* Non-scrolling panel body: identity + compact attendance receipt */}
          <div className="flex flex-1 flex-col items-center justify-center overflow-hidden px-4 py-3 text-center sm:px-5 sm:py-4 md:min-h-0 2xl:px-7 2xl:py-6">
            {status.kind === "ready" && (
              <div className="flex max-w-sm flex-col items-center lg:max-w-md 2xl:max-w-xl">
                <div className="flex size-[clamp(4.5rem,10vmin,8.5rem)] items-center justify-center rounded-full border border-[var(--kiosk-border-strong)] bg-[var(--kiosk-surface-elevated)] text-[var(--kiosk-text-muted)]">
                  <QrCode
                    className="size-[clamp(2rem,4.5vmin,3.75rem)] opacity-80"
                    aria-hidden="true"
                  />
                </div>
                <h3 className="mt-4 text-[clamp(1.125rem,2.2vmin,2.25rem)] font-semibold text-white sm:mt-5">
                  Ready to Scan
                </h3>
                <p className="mt-2 text-[clamp(0.8125rem,1.25vmin,1.125rem)] leading-relaxed text-[var(--kiosk-text-muted)]">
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
                className="flex max-w-sm flex-col items-center lg:max-w-md 2xl:max-w-xl"
              >
                <LoadingWave />
                <h3 className="mt-4 text-[clamp(1rem,1.8vmin,1.75rem)] font-semibold text-white">
                  Checking Attendance...
                </h3>
                <p className="mt-1.5 text-[clamp(0.8125rem,1.2vmin,1.125rem)] text-[var(--kiosk-text-muted)]">
                  Please hold still for a moment.
                </p>
              </div>
            )}

            {status.kind === "network_error" && (
              <div
                key={`err-${scanSeq}`}
                role="alert"
                className="animate-in fade-in zoom-in-95 flex w-full max-w-sm flex-col items-center duration-150 lg:max-w-md 2xl:max-w-xl"
              >
                <div className="flex size-[clamp(4.5rem,10vmin,8.5rem)] items-center justify-center rounded-full border border-[var(--status-danger)]/35 bg-[var(--status-danger)]/15 text-red-300">
                  <WifiOff
                    className="size-[clamp(2rem,4.5vmin,3.75rem)]"
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-4 text-[clamp(0.8125rem,1.25vmin,1.125rem)] leading-relaxed text-[var(--kiosk-text-soft)] sm:mt-5">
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
                className="animate-in fade-in zoom-in-95 flex w-full max-w-sm flex-col items-center duration-150 lg:max-w-md 2xl:max-w-xl"
              >
                {/* Large intern profile photo with instant initials fallback & semantic outcome badge */}
                <InternScanAvatar
                  name={status.result.intern_name}
                  photoUrl={status.result.photo_url}
                  state={status.result.state}
                />

                {/* Intern identity */}
                <h3 className="mt-3 line-clamp-2 text-[clamp(1.375rem,3vmin,2.5rem)] font-extrabold leading-tight tracking-tight text-white">
                  {status.result.intern_name}
                </h3>

                {/* Greeting + status badges on one compact row */}
                <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2">
                  {status.result.state === "success" && (
                    <p className="text-xs font-medium text-emerald-300 sm:text-sm lg:text-base">
                      {getManilaGreeting()}
                    </p>
                  )}
                  {status.result.state !== "success" && (
                    <StatePill state={status.result.state} />
                  )}
                  {status.result.state === "success" &&
                    status.result.is_late && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-warning)]/20 px-2.5 py-0.5 text-xs font-semibold text-amber-300 ring-1 ring-[var(--status-warning)]/35 2xl:text-sm">
                        <AlertTriangle
                          className="size-3 2xl:size-3.5"
                          aria-hidden="true"
                        />
                        Marked Late
                      </span>
                    )}
                  {status.result.state === "success" &&
                    status.result.is_late_out_scan && (
                      <span className="rounded-full bg-[var(--status-warning)]/20 px-2.5 py-0.5 text-xs font-semibold text-amber-300 ring-1 ring-[var(--status-warning)]/35 2xl:text-sm">
                        Late Out
                      </span>
                    )}
                </div>

                {/* Compact 2-row attendance receipt */}
                {status.result.state === "success" && (
                  <div className="mt-3 w-full overflow-hidden rounded-xl border border-[var(--kiosk-border)] bg-[var(--kiosk-surface-elevated)] sm:mt-4">
                    <div className="px-3 py-2 text-center sm:px-4 sm:py-2.5 2xl:px-5 2xl:py-3.5">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--kiosk-text-muted)] xl:text-xs">
                        Credited Time
                      </p>
                      <p className="mt-0.5 text-[clamp(1.375rem,2.8vmin,2.75rem)] font-bold tabular-nums tracking-tight text-white">
                        {status.result.credited_time ??
                          status.result.recorded_time ??
                          "—"}
                      </p>
                      {status.result.credited_at &&
                        status.result.recorded_at &&
                        status.result.credited_at !==
                          status.result.recorded_at && (
                          <p className="text-xs tabular-nums text-[var(--kiosk-text-muted)] lg:text-sm">
                            Scanned {status.result.recorded_time}
                          </p>
                        )}
                    </div>
                    <div className="grid grid-cols-2 divide-x divide-[var(--kiosk-border)] border-t border-[var(--kiosk-border)] text-left">
                      <div className="px-3 py-2 sm:px-4 sm:py-2.5 2xl:px-5 2xl:py-3">
                        <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--kiosk-text-muted)] xl:text-xs">
                          Action
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-white lg:text-base 2xl:text-lg">
                          {status.result.action ?? "—"}
                        </p>
                      </div>
                      <div className="px-3 py-2 sm:px-4 sm:py-2.5 2xl:px-5 2xl:py-3">
                        <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--kiosk-text-muted)] xl:text-xs">
                          Session
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-white lg:text-base 2xl:text-lg">
                          {status.result.session_label ?? "—"}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Duplicate cooldown guidance */}
                {status.result.state === "duplicate" &&
                  status.result.session_label && (
                    <p className="mt-4 w-full rounded-xl border border-[var(--status-warning)]/30 bg-[var(--status-warning)]/10 px-4 py-3 text-xs font-medium leading-relaxed text-amber-200 2xl:text-sm">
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
                className="animate-in fade-in zoom-in-95 flex w-full max-w-sm flex-col items-center duration-150 lg:max-w-md 2xl:max-w-xl"
              >
                <div className="flex size-[clamp(4.5rem,10vmin,8.5rem)] items-center justify-center rounded-full border border-[var(--status-danger)]/35 bg-[var(--status-danger)]/15 text-red-300">
                  <XCircle
                    className="size-[clamp(2rem,4.5vmin,3.75rem)]"
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-4 text-[clamp(0.8125rem,1.25vmin,1.125rem)] leading-relaxed text-[var(--kiosk-text-soft)] sm:mt-5">
                  Please present a valid, active DSWD OJT QR ID card.
                </p>
              </div>
            )}
          </div>

          {/* Pinned footer action for normal results & errors */}
          {(status.kind === "result" || status.kind === "network_error") &&
            !isLateOutModal && (
              <div className="shrink-0 border-t border-[var(--kiosk-border)] px-4 py-2.5 sm:px-5 sm:py-3 2xl:px-6 2xl:py-3.5">
                <button
                  type="button"
                  onClick={resetToReady}
                  className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--kiosk-border-strong)] bg-white/10 px-4 text-xs font-medium text-white transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 sm:h-10 sm:text-sm xl:h-11 xl:text-base 2xl:h-12"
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
    <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 lg:gap-x-3">
      <div className="flex items-baseline font-mono leading-none tabular-nums tracking-tight">
        <span className="text-xl font-bold text-white sm:text-2xl lg:text-3xl 2xl:text-4xl">
          {hm}
        </span>
        <span className="text-base font-medium text-[var(--kiosk-text-muted)] sm:text-lg lg:text-xl 2xl:text-2xl">
          :{seconds}
        </span>
        <span className="ml-1 text-[11px] font-semibold tracking-wider text-[var(--kiosk-text-muted)] sm:ml-1.5 sm:text-xs lg:text-sm 2xl:text-base">
          {period}
        </span>
      </div>

      {sessionStatus && (
        <>
          <span aria-hidden="true" className="h-3.5 w-px bg-white/15 sm:h-4" />
          <span
            className={`text-xs font-semibold tracking-tight lg:text-sm 2xl:text-base ${labelStyles[sessionStatus.tone]}`}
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
    <span className="hidden whitespace-nowrap pl-1.5 text-xs font-medium text-[var(--kiosk-text-muted)] lg:inline 2xl:text-sm">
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

  const borderClass =
    state === "success"
      ? "border-[var(--status-success)]/80"
      : state === "completed"
        ? "border-[var(--status-info)]/80"
        : state === "duplicate" || state === "invalid_time"
          ? "border-[var(--status-warning)]/80"
          : "border-[var(--status-danger)]/80";

  return (
    <div
      role={showImage ? undefined : "img"}
      aria-label={showImage ? undefined : `${name} avatar`}
      className={`relative flex size-[clamp(7.5rem,20vmin,14.5rem)] items-center justify-center rounded-2xl border-[3px] bg-gradient-to-br from-[var(--kiosk-avatar-from)] to-[var(--kiosk-avatar-to)] text-[clamp(2rem,5vmin,3.75rem)] font-bold tracking-wide text-white ${borderClass}`}
    >
      <span aria-hidden={showImage}>{getInternInitials(name)}</span>
      {showImage && (
        <img
          src={photoUrl!}
          alt={name}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`absolute inset-0 size-full rounded-[13px] object-cover transition-opacity duration-150 ${
            loaded ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
      <span className="absolute -right-2.5 -bottom-2.5 z-10 flex size-[clamp(2rem,4vmin,3.25rem)] items-center justify-center rounded-xl border-2 border-[var(--kiosk-surface)] bg-[var(--kiosk-bg)]">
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
