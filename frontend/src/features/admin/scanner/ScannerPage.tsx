import type { CameraDevice } from "html5-qrcode";
import {
  AlertTriangle,
  Lock,
  Maximize2,
  Minimize2,
  QrCode,
  RefreshCw,
  RotateCcw,
  ScanLine,
  ShieldCheck,
  WifiOff,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import dswdSquareLogo from "@/assets/dswd-ojt-dtr-logo.svg";
import { LoadingWave } from "@/components/Loader/LoadingAnimation";
import { StatusErrorPage } from "@/components/status_code_errors/StatusErrorPage";
import { ApiError } from "@/lib/api/errors";
import { scannerApi } from "@/lib/api/endpoints/scanner";
import { formatManilaDateTime } from "@/lib/date/manila";
import type { ScanResultState } from "@/types/scanner";
import {
  QrCameraScanner,
  type ViewfinderTone,
} from "./components/QrCameraScanner";
import {
  getManilaGreeting,
  ManilaClock,
  ManilaDate,
} from "./components/ScannerClock";
import {
  InternScanAvatar,
  ResultStateIcon,
  StatePill,
} from "./components/ScannerFeedback";
import {
  ScanStatusModal,
  type KioskStatus,
} from "./components/ScanStatusModal";
import { isUnauthorizedError, useKioskSession } from "./hooks/useKioskSession";
import { playScanFeedbackTone, type FeedbackTone } from "./utils/feedbackAudio";

const AUTO_RESET_MS = 15_000;
const SAME_TOKEN_DEBOUNCE_MS = 2500;
const LATE_OUT_COOLDOWN_MS = 5000;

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

/* Check whether a keyboard event originates from a focused interactive control */
function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest(
      'button, select, input, textarea, a, [role="button"], [contenteditable="true"]',
    ),
  );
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
  const [status, setStatus] = useState<KioskStatus>({ kind: "ready" });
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

  const resetToReady = useCallback(() => {
    clearResetTimer();
    isBusyRef.current = false;
    lastScannedRef.current = null;
    setStatus({ kind: "ready" });
  }, [clearResetTimer]);

  const {
    activeSchedule,
    effectiveLockMessage,
    handleActivateDevice,
    handleToggleFullscreen,
    isBootstrapConnectionError,
    isBootstrapFetching,
    isBootstrapReady,
    isClaiming,
    isFullscreen,
    isInvalidUrl,
    isOnline,
    isSlugMismatch,
    lockScannerSession,
    pendingClaimToken,
    refetchBootstrap,
    sessionExpiresAt,
  } = useKioskSession({
    heartbeatIntervalMs,
    onSessionLocked: resetToReady,
  });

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

  /* Allow Esc (always) or Space/Enter (when not focused on a header control) to dismiss feedback */
  useEffect(() => {
    if (
      (status.kind !== "result" && status.kind !== "network_error") ||
      isLateOutModal
    ) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        resetToReady();
        return;
      }

      if (
        (event.key === "Enter" || event.key === " ") &&
        !isInteractiveTarget(event.target)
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
        <div className="w-full max-w-md rounded-2xl border border-[var(--kiosk-border)] bg-[var(--kiosk-surface)] p-5 sm:p-6 2xl:max-w-lg 2xl:p-8">
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--dswd-primary)]/35 text-[var(--kiosk-info-text)] ring-1 ring-[var(--status-info)]/35 2xl:size-12">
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
            className="mt-5 inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--dswd-primary)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--kiosk-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50 disabled:cursor-not-allowed disabled:opacity-60 2xl:h-11 2xl:text-sm"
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
        className="flex min-h-dvh w-full flex-col items-center justify-center bg-[var(--kiosk-bg)] p-4 text-white sm:p-6"
      >
        <div className="w-full max-w-md rounded-2xl border border-[var(--kiosk-border)] bg-[var(--kiosk-surface)] p-5 text-center sm:p-6 2xl:max-w-lg 2xl:p-8">
          <div className="mx-auto flex size-11 items-center justify-center rounded-xl bg-[var(--status-danger)]/15 text-[var(--kiosk-danger-text)] ring-1 ring-[var(--status-danger)]/35 2xl:size-14">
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

  const isPaused = status.kind === "processing" || isLateOutModal || !isOnline;
  const panelDataState =
    status.kind === "result" ? status.result.state : status.kind;

  const viewfinderTone: ViewfinderTone = !isOnline
    ? "danger"
    : status.kind === "processing"
      ? "processing"
      : status.kind === "network_error"
        ? "danger"
        : status.kind === "result"
          ? status.result.state === "success"
            ? status.result.is_late_out_scan
              ? "warning"
              : "success"
            : status.result.state === "completed"
              ? "info"
              : status.result.state === "duplicate" ||
                  status.result.state === "invalid_time"
                ? "warning"
                : "danger"
          : "idle";

  const viewfinderRingClass =
    viewfinderTone === "processing" || viewfinderTone === "info"
      ? "ring-2 ring-[var(--status-info)]/80 border-[var(--status-info)]/50"
      : viewfinderTone === "danger"
        ? "ring-2 ring-[var(--status-danger)]/80 border-[var(--status-danger)]/50"
        : viewfinderTone === "warning"
          ? "ring-2 ring-[var(--status-warning)]/80 border-[var(--status-warning)]/50"
          : viewfinderTone === "success"
            ? "ring-2 ring-[var(--status-success)]/80 border-[var(--status-success)]/50"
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
            <h1 className="truncate text-xs font-semibold tracking-tight text-white sm:text-sm 2xl:text-base">
              DSWD OJT Scanner
            </h1>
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
            <div
              role="status"
              aria-live="assertive"
              aria-label="Offline — no network connection"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--status-danger)]/20 px-2.5 text-xs font-medium text-[var(--kiosk-danger-text)] ring-1 ring-[var(--status-danger)]/35 sm:px-3 2xl:h-11 2xl:text-sm"
            >
              <WifiOff className="size-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Offline</span>
            </div>
          )}

          {cameras.length > 1 && (
            <select
              aria-label="Select camera"
              value={selectedCameraId || cameras[0]?.id || ""}
              onChange={(e) => setSelectedCameraId(e.target.value)}
              className="h-10 max-w-[130px] cursor-pointer truncate rounded-lg border border-[var(--kiosk-border)] bg-[var(--kiosk-surface-elevated)] px-2.5 text-xs text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 sm:max-w-[165px] md:max-w-[140px] lg:max-w-[185px] 2xl:h-11 2xl:max-w-[220px] 2xl:text-sm"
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
            className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[var(--kiosk-border)] bg-[var(--kiosk-surface-elevated)] text-[var(--kiosk-text-bright)] transition-colors hover:bg-white/12 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 2xl:size-11"
          >
            {isFullscreen ? (
              <Minimize2 className="size-4" aria-hidden="true" />
            ) : (
              <Maximize2 className="size-4" aria-hidden="true" />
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
            {isBootstrapConnectionError ? (
              <div
                role="alert"
                data-testid="scanner-bootstrap-error"
                className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[var(--kiosk-surface)] p-6 text-center text-white"
              >
                <div className="flex size-12 items-center justify-center rounded-full bg-[var(--status-danger)]/15 text-[var(--kiosk-danger-text)]">
                  <WifiOff className="size-6" aria-hidden="true" />
                </div>
                <div className="max-w-sm space-y-1">
                  <p className="text-sm font-semibold">
                    Unable to Connect to Scanner Server
                  </p>
                  <p className="text-xs leading-relaxed text-[var(--kiosk-text-muted)]">
                    Check your network connection and retry to start live QR
                    scanning.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isBootstrapFetching}
                  onClick={() => void refetchBootstrap()}
                  className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--dswd-primary)] px-4 text-xs font-medium text-white transition-colors hover:bg-[var(--kiosk-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  {isBootstrapFetching ? "Retrying..." : "Retry Connection"}
                </button>
              </div>
            ) : disableCamera || !isBootstrapReady ? (
              <div className="flex h-full w-full flex-col items-center justify-center bg-[var(--kiosk-surface)] text-[var(--kiosk-text-muted)]">
                <QrCode
                  className="size-10 opacity-40 2xl:size-12"
                  aria-hidden="true"
                />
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
                feedbackTone={viewfinderTone}
              />
            )}

            {/* Floating viewfinder status pill */}
            {!isOnline && (
              <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center sm:bottom-4 2xl:bottom-6">
                <div className="inline-flex items-center gap-2 rounded-full border border-[var(--status-danger)]/40 bg-[var(--kiosk-surface)]/95 px-3 py-1 text-[var(--kiosk-danger-text)] sm:px-3.5 sm:py-1.5 lg:px-4 lg:py-2 2xl:px-5 2xl:py-2.5">
                  <WifiOff className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="text-xs font-medium lg:text-sm 2xl:text-base">
                    Offline — Scanning Paused
                  </span>
                </div>
              </div>
            )}

            {isOnline && status.kind === "ready" && (
              <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center sm:bottom-4 2xl:bottom-6">
                <div className="inline-flex items-center gap-2 rounded-full border border-[var(--kiosk-border-strong)] bg-[var(--kiosk-surface)]/90 px-3 py-1 text-white sm:px-3.5 sm:py-1.5 lg:px-4 lg:py-2 2xl:px-5 2xl:py-2.5">
                  <span
                    className="size-2 rounded-full bg-[var(--status-success)]"
                    aria-hidden="true"
                  />
                  <span className="text-xs font-medium lg:text-sm 2xl:text-base">
                    Waiting for Scan
                  </span>
                </div>
              </div>
            )}

            {isOnline && status.kind === "processing" && (
              <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center sm:bottom-4 2xl:bottom-6">
                <div className="inline-flex items-center gap-2 rounded-full border border-[var(--status-info)]/40 bg-[var(--kiosk-surface)]/90 px-3 py-1 text-[var(--kiosk-info-text)] sm:px-3.5 sm:py-1.5 lg:px-4 lg:py-2 2xl:px-5 2xl:py-2.5">
                  <span
                    className="size-2 animate-ping rounded-full bg-[var(--status-info)] motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                  <span className="text-xs font-medium lg:text-sm 2xl:text-base">
                    Verifying QR...
                  </span>
                </div>
              </div>
            )}

            {isOnline && status.kind === "result" && !isLateOutModal && (
              <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center sm:bottom-4 2xl:bottom-6">
                <div className="inline-flex items-center gap-2 rounded-full border border-[var(--kiosk-border-strong)] bg-[var(--kiosk-surface)]/90 px-3 py-1 text-[var(--kiosk-text-bright)] sm:px-3.5 sm:py-1.5 lg:px-4 lg:py-2 2xl:px-5 2xl:py-2.5">
                  <span
                    className="size-2 rounded-full bg-[var(--status-success)]"
                    aria-hidden="true"
                  />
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
                className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[var(--kiosk-surface)]/90 p-4 sm:p-6 md:absolute md:z-30 md:bg-[var(--kiosk-surface)]/85 lg:p-8"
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
          {/* Top verdict band: standing-distance state-tinted header carrying the live scan verdict */}
          <div
            className={`flex shrink-0 items-center justify-center gap-2 border-b px-4 py-2.5 text-center transition-colors sm:px-5 sm:py-3 2xl:px-6 2xl:py-4 ${
              status.kind === "processing"
                ? "border-[var(--status-info)]/40 bg-[var(--status-info)]/20 text-[var(--kiosk-info-text)]"
                : status.kind === "network_error"
                  ? "border-[var(--status-danger)]/45 bg-[var(--status-danger)]/22 text-[var(--kiosk-danger-text)]"
                  : status.kind === "result"
                    ? status.result.state === "success"
                      ? "border-[var(--status-success)]/45 bg-[var(--status-success)]/22 text-[var(--kiosk-success-text)]"
                      : status.result.state === "completed"
                        ? "border-[var(--status-info)]/40 bg-[var(--status-info)]/22 text-[var(--kiosk-info-text)]"
                        : status.result.state === "duplicate" ||
                            status.result.state === "invalid_time"
                          ? "border-[var(--status-warning)]/45 bg-[var(--status-warning)]/22 text-[var(--kiosk-warning-text)]"
                          : "border-[var(--status-danger)]/45 bg-[var(--status-danger)]/22 text-[var(--kiosk-danger-text)]"
                    : "border-[var(--kiosk-border)] text-white"
            }`}
          >
            {status.kind === "result" && (
              <ResultStateIcon state={status.result.state} />
            )}
            {status.kind === "network_error" && (
              <WifiOff
                className="size-4 shrink-0 text-[var(--kiosk-danger-text)]"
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

          {/* Scroll-safe panel body: centers cleanly when content fits, scrolls safely on 720p or 200% zoom */}
          <div className="flex flex-1 flex-col items-center overflow-y-auto px-4 py-3 text-center sm:px-5 sm:py-4 md:min-h-0 2xl:px-7 2xl:py-6">
            {status.kind === "ready" && (
              <div className="my-auto flex max-w-sm flex-col items-center lg:max-w-md 2xl:max-w-xl">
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
                className="my-auto flex max-w-sm flex-col items-center lg:max-w-md 2xl:max-w-xl"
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
                className="animate-in fade-in zoom-in-95 my-auto flex w-full max-w-sm flex-col items-center duration-150 motion-reduce:duration-0 lg:max-w-md 2xl:max-w-xl"
              >
                <div className="flex size-[clamp(4.5rem,10vmin,8.5rem)] items-center justify-center rounded-full border border-[var(--status-danger)]/35 bg-[var(--status-danger)]/15 text-[var(--kiosk-danger-text)]">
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
                className="animate-in fade-in zoom-in-95 my-auto flex w-full max-w-sm flex-col items-center duration-150 motion-reduce:duration-0 lg:max-w-md 2xl:max-w-xl"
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
                    <p className="text-xs font-medium text-[var(--kiosk-success-text)] sm:text-sm lg:text-base">
                      {getManilaGreeting()}
                    </p>
                  )}
                  {status.result.state !== "success" && (
                    <StatePill state={status.result.state} />
                  )}
                  {status.result.state === "success" &&
                    status.result.is_late && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-warning)]/20 px-2.5 py-0.5 text-xs font-semibold text-[var(--kiosk-warning-text)] ring-1 ring-[var(--status-warning)]/35 2xl:text-sm">
                        <AlertTriangle
                          className="size-3 2xl:size-3.5"
                          aria-hidden="true"
                        />
                        Marked Late
                      </span>
                    )}
                  {status.result.state === "success" &&
                    status.result.is_late_out_scan && (
                      <span className="rounded-full bg-[var(--status-warning)]/20 px-2.5 py-0.5 text-xs font-semibold text-[var(--kiosk-warning-text)] ring-1 ring-[var(--status-warning)]/35 2xl:text-sm">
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
                    <p className="mt-4 w-full rounded-xl border border-[var(--status-warning)]/30 bg-[var(--status-warning)]/12 px-4 py-3 text-xs font-medium leading-relaxed text-[var(--kiosk-warning-text)] 2xl:text-sm">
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
                className="animate-in fade-in zoom-in-95 my-auto flex w-full max-w-sm flex-col items-center duration-150 motion-reduce:duration-0 lg:max-w-md 2xl:max-w-xl"
              >
                <div className="flex size-[clamp(4.5rem,10vmin,8.5rem)] items-center justify-center rounded-full border border-[var(--status-danger)]/35 bg-[var(--status-danger)]/15 text-[var(--kiosk-danger-text)]">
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
                  className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--kiosk-border-strong)] bg-white/10 px-4 text-xs font-medium text-white transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 sm:text-sm xl:h-11 xl:text-base 2xl:h-12"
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
