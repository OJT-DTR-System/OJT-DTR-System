import type { CameraDevice } from "html5-qrcode";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Maximize2,
  Minimize2,
  QrCode,
  RefreshCw,
  RotateCcw,
  WifiOff,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import dswdSquareLogo from "@/assets/dswd-ojt-dtr-logo.svg";
import {
  LoadingAnimation,
  LoadingWave,
} from "@/components/Loader/LoadingAnimation";
import { StatusErrorPage } from "@/components/status_code_errors/StatusErrorPage";
import { ApiError } from "@/lib/api/errors";
import { scannerApi } from "@/lib/api/endpoints/scanner";
import type { ScanResult, ScanResultState } from "@/types/scanner";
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
  getAnchoredServerDate,
  useKioskSession,
} from "./hooks/useKioskSession";
import {
  playCountdownTick,
  playScanFeedbackTone,
  playShutterCue,
  type FeedbackTone,
} from "./utils/feedbackAudio";

const AUTO_RESET_MS = 15_000;
const SAME_TOKEN_DEBOUNCE_MS = 2500;
const DEFAULT_PHOTO_COUNTDOWN_SECONDS = 3;
const DEFAULT_PHOTO_COUNTDOWN_TICK_MS = 1000;

type KioskStatus =
  | { kind: "ready" }
  | { kind: "processing" }
  | { kind: "result"; result: ScanResult }
  | { kind: "network_error"; message: string };

type PhotoCaptureState =
  | { phase: "idle" }
  | {
      phase: "countdown";
      secondsLeft: number;
      totalSeconds: number;
      scanId: number;
    }
  | { phase: "uploading"; scanId: number }
  | { phase: "captured" }
  | { phase: "missing"; reason: string };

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

/* Format remaining cooldown seconds into a compact wait label (e.g., "1m 30s", "2 min", "45 sec") */
function formatRetryWait(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins > 0 && secs > 0) return `${mins}m ${secs}s`;
  if (mins > 0) return `${mins} min`;
  return `${secs} sec`;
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
  /** Disable live camera initialization (useful for tests). */
  disableCamera?: boolean;
  /** Override 3-second photo capture countdown length (useful for tests). */
  photoCountdownSeconds?: number;
  /** Override per-second countdown tick duration in ms (useful for tests). */
  photoCountdownTickMs?: number;
  /** Override webcam frame capture function (useful for tests). */
  onCapturePhoto?: () => Promise<Blob | null>;
}

export function ScannerPage({
  autoResetMs = AUTO_RESET_MS,
  disableCamera = false,
  photoCountdownSeconds = DEFAULT_PHOTO_COUNTDOWN_SECONDS,
  photoCountdownTickMs = DEFAULT_PHOTO_COUNTDOWN_TICK_MS,
  onCapturePhoto,
}: ScannerPageProps) {
  const { code: kioskCode } = useParams<{ code?: string }>();
  const [status, setStatus] = useState<KioskStatus>({ kind: "ready" });
  const [photoCapture, setPhotoCapture] = useState<PhotoCaptureState>({
    phase: "idle",
  });
  const [showShutterFlash, setShowShutterFlash] = useState(false);
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState("");
  const [scanSeq, setScanSeq] = useState(0);

  const resetTimerRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const shutterTimerRef = useRef<number | null>(null);
  const photoRunIdRef = useRef(0);
  const cameraCaptureRef = useRef<(() => Promise<Blob | null>) | null>(null);
  const isBusyRef = useRef(false);
  const lastScannedRef = useRef<{ token: string; at: number } | null>(null);

  const clearPhotoTimers = useCallback(() => {
    photoRunIdRef.current += 1;
    if (countdownTimerRef.current !== null) {
      window.clearTimeout(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (shutterTimerRef.current !== null) {
      window.clearTimeout(shutterTimerRef.current);
      shutterTimerRef.current = null;
    }
    setShowShutterFlash(false);
  }, []);

  const clearResetTimer = useCallback(() => {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
  }, []);

  const resetToReady = useCallback(() => {
    clearResetTimer();
    clearPhotoTimers();
    isBusyRef.current = false;
    lastScannedRef.current = null;
    setPhotoCapture({ phase: "idle" });
    setStatus({ kind: "ready" });
  }, [clearPhotoTimers, clearResetTimer]);

  const {
    activeSchedule,
    clockAlert,
    handleToggleFullscreen,
    isBootstrapConnectionError,
    isBootstrapFetching,
    isBootstrapPending,
    isBootstrapReady,
    isFullscreen,
    isInvalidKioskCode,
    isOnline,
    refetchBootstrap,
    serverTimeAnchor,
  } = useKioskSession(kioskCode);

  useEffect(() => {
    return () => {
      clearResetTimer();
      clearPhotoTimers();
    };
  }, [clearPhotoTimers, clearResetTimer]);

  /* Start the auto-reset timeout back to Ready state */
  const scheduleAutoReset = useCallback(
    (durationMs = autoResetMs) => {
      clearResetTimer();
      resetTimerRef.current = window.setTimeout(() => {
        resetToReady();
      }, durationMs);
    },
    [autoResetMs, clearResetTimer, resetToReady],
  );

  /* Run the 3-second countdown, grab a compressed WebP/JPEG snapshot, and upload it for the scan */
  const startPhotoCaptureFlow = useCallback(
    (scanId: number) => {
      clearPhotoTimers();
      const runId = photoRunIdRef.current;
      const totalSeconds = Math.max(1, photoCountdownSeconds);

      const finishCapture = async () => {
        if (runId !== photoRunIdRef.current) return;

        playShutterCue();
        setShowShutterFlash(true);
        shutterTimerRef.current = window.setTimeout(() => {
          setShowShutterFlash(false);
        }, 180);
        setPhotoCapture({ phase: "uploading", scanId });

        try {
          const captureFn = onCapturePhoto ?? cameraCaptureRef.current;
          const blob = captureFn ? await captureFn() : null;
          if (runId !== photoRunIdRef.current) return;

          if (!blob) {
            await scannerApi
              .reportMissingPhoto(
                scanId,
                "Camera frame unavailable during capture.",
                kioskCode,
              )
              .catch(() => {});
            if (runId !== photoRunIdRef.current) return;
            setPhotoCapture({
              phase: "missing",
              reason: "Camera frame unavailable — attendance is still saved.",
            });
          } else {
            await scannerApi.uploadPhoto(scanId, blob, kioskCode);
            if (runId !== photoRunIdRef.current) return;
            setPhotoCapture({ phase: "captured" });
          }
        } catch {
          if (runId !== photoRunIdRef.current) return;
          await scannerApi
            .reportMissingPhoto(
              scanId,
              "Photo upload failed at kiosk.",
              kioskCode,
            )
            .catch(() => {});
          if (runId !== photoRunIdRef.current) return;
          setPhotoCapture({
            phase: "missing",
            reason: "Photo upload failed — attendance is still saved.",
          });
        } finally {
          if (runId === photoRunIdRef.current) {
            isBusyRef.current = false;
            scheduleAutoReset(autoResetMs);
          }
        }
      };

      const tick = (remaining: number) => {
        if (runId !== photoRunIdRef.current) return;

        if (remaining <= 0) {
          void finishCapture();
          return;
        }

        setPhotoCapture({
          phase: "countdown",
          secondsLeft: remaining,
          totalSeconds,
          scanId,
        });
        playCountdownTick();

        countdownTimerRef.current = window.setTimeout(() => {
          tick(remaining - 1);
        }, photoCountdownTickMs);
      };

      tick(totalSeconds);
    },
    [
      autoResetMs,
      clearPhotoTimers,
      kioskCode,
      onCapturePhoto,
      photoCountdownSeconds,
      photoCountdownTickMs,
      scheduleAutoReset,
    ],
  );

  /* Allow Esc (always) or Space/Enter (when not focused on a header control) to dismiss feedback */
  useEffect(() => {
    if (status.kind !== "result" && status.kind !== "network_error") {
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
  }, [resetToReady, status.kind]);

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
      clearPhotoTimers();
      setPhotoCapture({ phase: "idle" });
      setStatus({ kind: "processing" });

      try {
        const result = await scannerApi.scan(token, kioskCode);
        setScanSeq((seq) => seq + 1);
        setStatus({ kind: "result", result });
        playScanFeedbackTone(toneForResultState(result.state));

        const captureFn = onCapturePhoto ?? cameraCaptureRef.current;
        const shouldCapturePhoto =
          result.state === "success" &&
          typeof result.scan_id === "number" &&
          Boolean(captureFn);

        if (shouldCapturePhoto && result.scan_id !== null) {
          // Keep scanner paused during the 3-second photo countdown so the next intern doesn't scan early
          startPhotoCaptureFlow(result.scan_id);
        } else {
          // Allow another intern's QR to immediately replace the 15s profile card
          isBusyRef.current = false;
          scheduleAutoReset(autoResetMs);
        }
      } catch (err) {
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
      clearPhotoTimers,
      clearResetTimer,
      kioskCode,
      onCapturePhoto,
      scheduleAutoReset,
      startPhotoCaptureFlow,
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

  const isPhotoCaptureActive =
    photoCapture.phase === "countdown" || photoCapture.phase === "uploading";
  const isPaused =
    status.kind === "processing" ||
    isPhotoCaptureActive ||
    !isOnline ||
    clockAlert?.kind === "unavailable";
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
            ? status.result.warning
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

  /* Ambient status-reactive backdrop tint matching the live viewfinder tone */
  const ambientGlowClass =
    viewfinderTone === "success"
      ? "bg-[radial-gradient(ellipse_65%_55%_at_38%_52%,rgba(22,163,74,0.22),transparent_72%)]"
      : viewfinderTone === "warning"
        ? "bg-[radial-gradient(ellipse_65%_55%_at_38%_52%,rgba(245,158,11,0.20),transparent_72%)]"
        : viewfinderTone === "danger"
          ? "bg-[radial-gradient(ellipse_65%_55%_at_38%_52%,rgba(220,38,38,0.22),transparent_72%)]"
          : viewfinderTone === "processing" || viewfinderTone === "info"
            ? "bg-[radial-gradient(ellipse_65%_55%_at_38%_52%,rgba(37,99,235,0.26),transparent_72%)]"
            : "bg-[radial-gradient(ellipse_65%_55%_at_38%_52%,rgba(56,189,248,0.14),transparent_72%)]";

  /* Hold scanner UI and camera until a coded kiosk URL is verified by the backend */
  if (kioskCode && isBootstrapPending) {
    return <LoadingAnimation fullScreen label="Verifying scanner link..." />;
  }

  if (isInvalidKioskCode) {
    return (
      <StatusErrorPage
        status={403}
        title="Invalid Scanner Link"
        description="The scanner URL you entered is invalid or has been modified. Please ask your DSWD Administrator for the official scanner link."
      />
    );
  }

  return (
    <div className="relative flex min-h-dvh w-full flex-col overflow-x-hidden bg-[var(--kiosk-bg)] text-white select-none md:h-dvh md:overflow-hidden">
      {/* Futuristic static backdrop: radial depth spotlight, masked precision grid, and status-reactive ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        {/* Base radial spotlight pulling focus toward the scanner workspace */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_-10%,rgba(0,61,165,0.55),transparent_70%),radial-gradient(ellipse_55%_50%_at_85%_95%,rgba(37,99,235,0.18),transparent_70%)]" />
        {/* Smooth, subtle architectural grid with a gentle outer fade */}
        <div
          className="absolute inset-0 [mask-image:radial-gradient(ellipse_95%_90%_at_50%_45%,#000_45%,transparent_100%)]"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(155,181,223,0.10) 1px, transparent 1px), linear-gradient(to bottom, rgba(155,181,223,0.10) 1px, transparent 1px)",
            backgroundSize: "40px 40px",
          }}
        />
        {/* Status-reactive ambient halo behind the scanner and feedback cards */}
        <div
          className={`absolute inset-0 transition-all duration-500 ${ambientGlowClass}`}
        />
      </div>

      {/* Responsive top bar: 2-row stack on mobile, 3-zone bar on medium and big screens */}
      <header className="relative z-10 grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-3 py-2.5 sm:px-5 sm:py-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:gap-3 lg:px-6 2xl:px-8 2xl:py-4">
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
          </div>
        </div>

        {/* Center: isolated server-synced Asia/Manila clock + live session window badge */}
        <div className="col-span-2 row-start-2 flex justify-center border-t border-[var(--kiosk-border)]/70 pt-2 md:col-span-1 md:col-start-2 md:row-start-1 md:border-t-0 md:pt-0">
          <ManilaClock
            schedule={activeSchedule}
            serverTimeAnchor={serverTimeAnchor}
            isBootstrapReady={isBootstrapReady}
          />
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

          {/* Top-right server-synced Manila date + Fullscreen kiosk toggle */}
          <ManilaDate
            serverTimeAnchor={serverTimeAnchor}
            isBootstrapReady={isBootstrapReady}
          />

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

      {/* Technical alert banner when server clock is unavailable or out of sync (TC-179) */}
      {clockAlert && (
        <div
          role="alert"
          data-testid="scanner-clock-alert"
          className={`relative z-10 mx-3 mb-2 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium sm:mx-5 lg:mx-6 2xl:mx-8 ${
            clockAlert.kind === "unavailable"
              ? "border-[var(--status-danger)]/50 bg-[var(--status-danger)]/20 text-[var(--kiosk-danger-text)]"
              : "border-[var(--status-warning)]/50 bg-[var(--status-warning)]/20 text-[var(--kiosk-warning-text)]"
          }`}
        >
          <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
          <span>{clockAlert.message}</span>
        </div>
      )}

      {/* Main responsive workspace: stacked on mobile, side-by-side split on medium & big screens */}
      <main className="relative z-10 grid flex-1 grid-cols-1 gap-3 px-3 pb-3 sm:gap-4 sm:px-5 sm:pb-5 md:min-h-0 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:px-6 2xl:gap-6 2xl:px-8 2xl:pb-7">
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
                captureRef={cameraCaptureRef}
                hideViewfinder={isPhotoCaptureActive}
              />
            )}

            {/* Brief white shutter flash when webcam photo is captured */}
            {showShutterFlash && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-20 bg-white/75 transition-opacity duration-150"
              />
            )}

            {/* Standing-distance 3-second countdown overlay centered on the viewfinder */}
            {photoCapture.phase === "countdown" && (
              <div
                role="status"
                aria-live="assertive"
                data-testid="photo-countdown-overlay"
                className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-950/35 p-5 text-center backdrop-blur-[1px] sm:p-6"
              >
                <div className="flex size-28 items-center justify-center rounded-full border-4 border-emerald-400 bg-slate-950/80 shadow-[0_0_40px_rgba(16,185,129,0.45)] ring-4 ring-emerald-400/25 sm:size-36 2xl:size-40">
                  <span
                    data-testid="photo-countdown-number"
                    className="text-6xl font-black leading-none tabular-nums text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.85)] sm:text-7xl 2xl:text-8xl"
                  >
                    {photoCapture.secondsLeft}
                  </span>
                </div>
                <div className="mt-4 rounded-2xl border border-emerald-400/50 bg-slate-950/85 px-5 py-2.5 shadow-xl">
                  <p className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-200 sm:text-base">
                    <Camera className="size-4 shrink-0" aria-hidden="true" />
                    <span>Stay steady and look at the camera</span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-200 sm:text-sm">
                    Capturing photo in {photoCapture.secondsLeft}s...
                  </p>
                </div>
              </div>
            )}

            {photoCapture.phase === "uploading" && (
              <div
                role="status"
                aria-live="polite"
                data-testid="photo-uploading-overlay"
                className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-950/35 p-4 text-center"
              >
                <div className="inline-flex items-center gap-2 rounded-full border border-sky-400/50 bg-slate-950/90 px-4 py-2 text-sm font-semibold text-sky-200 shadow-lg">
                  <Camera className="size-4 animate-pulse" aria-hidden="true" />
                  <span>Saving photo...</span>
                </div>
              </div>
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

            {isOnline && status.kind === "result" && !isPhotoCaptureActive && (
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
          </div>
        </section>

        {/* Right column: Single source of truth for idle welcome and scan feedback */}
        <aside
          data-testid="scanner-status-panel"
          data-state={panelDataState}
          className="relative flex flex-col overflow-hidden rounded-xl border border-[var(--kiosk-border)] bg-[var(--kiosk-surface-soft)]/82 backdrop-blur-md md:min-h-0 2xl:rounded-2xl"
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
                      {getManilaGreeting(
                        status.result.recorded_at
                          ? new Date(status.result.recorded_at)
                          : (getAnchoredServerDate(serverTimeAnchor) ??
                              undefined),
                      )}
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
                </div>

                {/* Advisory warning banner for flagged scans (TC-62 / TC-64) */}
                {status.result.state === "success" && status.result.warning && (
                  <div
                    role="alert"
                    data-testid="scanner-warning-banner"
                    className="mt-3 flex w-full items-start gap-2 rounded-xl border border-[var(--status-warning)]/40 bg-[var(--status-warning)]/15 px-3 py-2 text-left text-xs leading-relaxed text-[var(--kiosk-warning-text)]"
                  >
                    <AlertTriangle
                      className="mt-0.5 size-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{status.result.warning}</span>
                  </div>
                )}

                {/* Live photo capture status pill (countdown -> saving -> captured / missing fallback) */}
                {status.result.state === "success" &&
                  photoCapture.phase !== "idle" && (
                    <div
                      data-testid="scanner-photo-status"
                      className={`mt-3 flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold sm:text-sm ${
                        photoCapture.phase === "captured"
                          ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                          : photoCapture.phase === "missing"
                            ? "border-amber-400/40 bg-amber-500/15 text-amber-200"
                            : "border-sky-400/40 bg-sky-500/15 text-sky-200"
                      }`}
                    >
                      {photoCapture.phase === "countdown" && (
                        <>
                          <Camera
                            className="size-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            Stay steady &amp; look at camera — Capturing in{" "}
                            {photoCapture.secondsLeft}s...
                          </span>
                        </>
                      )}
                      {photoCapture.phase === "uploading" && (
                        <>
                          <Camera
                            className="size-4 shrink-0 animate-pulse"
                            aria-hidden="true"
                          />
                          <span>Saving compressed photo...</span>
                        </>
                      )}
                      {photoCapture.phase === "captured" && (
                        <>
                          <CheckCircle2
                            className="size-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>Photo Captured ✓</span>
                        </>
                      )}
                      {photoCapture.phase === "missing" && (
                        <>
                          <AlertTriangle
                            className="size-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>Attendance Saved — Photo Missing</span>
                        </>
                      )}
                    </div>
                  )}

                {/* Compact 2-row attendance receipt */}
                {status.result.state === "success" && (
                  <div className="mt-3 w-full overflow-hidden rounded-xl border border-[var(--kiosk-border)] bg-[var(--kiosk-surface-elevated)] sm:mt-4">
                    <div className="px-3 py-2 text-center sm:px-4 sm:py-2.5 2xl:px-5 2xl:py-3.5">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--kiosk-text-muted)] xl:text-xs">
                        Recorded Time
                      </p>
                      <p className="mt-0.5 text-[clamp(1.375rem,2.8vmin,2.75rem)] font-bold tabular-nums tracking-tight text-white">
                        {status.result.recorded_time ??
                          status.result.credited_time ??
                          "—"}
                      </p>
                      {status.result.credited_time &&
                        status.result.recorded_time &&
                        status.result.credited_time !==
                          status.result.recorded_time && (
                          <p className="text-xs tabular-nums text-[var(--kiosk-text-muted)] lg:text-sm">
                            Counted as {status.result.credited_time}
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
                        ? status.result.session === "morning_out"
                          ? `AM Out just recorded. Wait ${formatRetryWait(status.result.retry_after_seconds)} before PM Time In.`
                          : `${status.result.session_label} already recorded. Please wait ${formatRetryWait(status.result.retry_after_seconds)} before scanning again.`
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
          {(status.kind === "result" || status.kind === "network_error") && (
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
          {(status.kind === "result" || status.kind === "network_error") && (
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
