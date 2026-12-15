import type { CameraDevice } from "html5-qrcode";
import {
  ArrowLeft,
  Keyboard,
  QrCode,
  Volume2,
  VolumeX,
  WifiOff,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link } from "react-router-dom";
import { ApiError } from "@/lib/api/errors";
import {
  scannerApi,
  scannerBootstrapQueryOptions,
} from "@/lib/api/endpoints/scanner";
import type { ScanResult, ScanResultState } from "@/types/scanner";
import type { WorkSchedule } from "@/types/schedule";
import { QrCameraScanner } from "./components/QrCameraScanner";
import {
  ScanStatusModal,
  type KioskStatus,
} from "./components/ScanStatusModal";
import { playScanFeedbackTone, type FeedbackTone } from "./utils/feedbackAudio";

const AUTO_RESET_MS = 4000;

interface RecentScanEntry {
  id: string;
  state: ScanResultState;
  internName: string | null;
  internCode: string | null;
  sessionLabel: string | null;
  action: string | null;
  recordedTime: string | null;
  creditedTime: string | null;
  isLate: boolean;
  isLateOutScan: boolean;
  message: string;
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

function formatManilaTimestamp(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(date);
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

function toRecentScanEntry(result: ScanResult): RecentScanEntry {
  return {
    id:
      result.scan_id !== null
        ? `scan-${result.scan_id}`
        : `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    state: result.state,
    internName: result.intern_name,
    internCode: result.intern_code,
    sessionLabel: result.session_label,
    action: result.action,
    recordedTime: result.recorded_time ?? formatManilaTimestamp(new Date()),
    creditedTime: result.credited_time ?? null,
    isLate: Boolean(result.is_late),
    isLateOutScan: Boolean(result.is_late_out_scan),
    message: result.message,
  };
}

export interface ScannerPageProps {
  /** Override auto-reset duration in milliseconds (useful for tests). */
  autoResetMs?: number;
  /** Disable live camera initialization (useful for tests). */
  disableCamera?: boolean;
}

export function ScannerPage({
  autoResetMs = AUTO_RESET_MS,
  disableCamera = false,
}: ScannerPageProps) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<KioskStatus>({ kind: "ready" });
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [manualToken, setManualToken] = useState("");
  const [localScans, setLocalScans] = useState<RecentScanEntry[]>([]);
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState("");
  const [isCountdownPaused, setIsCountdownPaused] = useState(false);

  const resetTimerRef = useRef<number | null>(null);
  const resetDeadlineRef = useRef<number | null>(null);
  const remainingResetMsRef = useRef<number>(autoResetMs);
  const isBusyRef = useRef(false);

  /* Load active schedule and today's QR scans in one cached bootstrap request */
  const { data: bootstrapData } = useQuery(scannerBootstrapQueryOptions());
  const activeSchedule = bootstrapData?.active_schedule ?? null;

  /* Merge live session scans ahead of cached server scans without duplicate rows */
  const recentScans = useMemo(() => {
    const serverEntries = (bootstrapData?.recent_scans ?? []).map(
      toRecentScanEntry,
    );
    if (localScans.length === 0) return serverEntries.slice(0, 30);

    const seen = new Set(localScans.map((entry) => entry.id));
    return [
      ...localScans,
      ...serverEntries.filter((entry) => !seen.has(entry.id)),
    ].slice(0, 30);
  }, [bootstrapData?.recent_scans, localScans]);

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

  const clearResetTimer = useCallback(() => {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    resetDeadlineRef.current = null;
  }, []);

  const resetToReady = useCallback(() => {
    clearResetTimer();
    remainingResetMsRef.current = autoResetMs;
    setIsCountdownPaused(false);
    isBusyRef.current = false;
    setStatus({ kind: "ready" });
  }, [autoResetMs, clearResetTimer]);

  useEffect(() => {
    return () => clearResetTimer();
  }, [clearResetTimer]);

  /* Start or resume the auto-reset timeout while tracking remaining time for hover pause */
  const scheduleAutoReset = useCallback(
    (durationMs = autoResetMs) => {
      clearResetTimer();
      remainingResetMsRef.current = durationMs;
      resetDeadlineRef.current = Date.now() + durationMs;
      resetTimerRef.current = window.setTimeout(() => {
        resetToReady();
      }, durationMs);
    },
    [autoResetMs, clearResetTimer, resetToReady],
  );

  /* Pause auto-reset countdown while pointer hovers over result modal */
  const pauseAutoReset = useCallback(() => {
    if (resetTimerRef.current === null || resetDeadlineRef.current === null) {
      return;
    }
    const remaining = Math.max(0, resetDeadlineRef.current - Date.now());
    clearResetTimer();
    remainingResetMsRef.current = remaining;
    setIsCountdownPaused(true);
  }, [clearResetTimer]);

  /* Resume auto-reset countdown with remaining duration when pointer leaves modal */
  const resumeAutoReset = useCallback(() => {
    if (!isCountdownPaused) return;
    setIsCountdownPaused(false);
    scheduleAutoReset(Math.max(250, remainingResetMsRef.current));
  }, [isCountdownPaused, scheduleAutoReset]);

  /* Allow Esc / Space / Enter to dismiss result or error modal immediately */
  useEffect(() => {
    if (status.kind !== "result" && status.kind !== "network_error") return;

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
  }, [resetToReady, status.kind]);

  /* Submit scanned QR token to backend single-source-of-truth endpoint */
  const handleScanToken = useCallback(
    async (rawToken: string) => {
      const token = rawToken.trim();
      if (!token || isBusyRef.current) return;

      isBusyRef.current = true;
      clearResetTimer();
      setStatus({ kind: "processing" });

      try {
        const result = await scannerApi.scan(token);
        setStatus({ kind: "result", result });

        if (soundEnabled) {
          playScanFeedbackTone(toneForResultState(result.state));
        }

        // Do not clutter the Attendance Logs panel with duplicate scan attempts.
        if (result.state !== "duplicate") {
          setLocalScans((prev) => [
            toRecentScanEntry(result),
            ...prev.slice(0, 29),
          ]);

          // Keep the shared bootstrap cache warm so navigating away and back is instant.
          if (result.state === "success") {
            queryClient.setQueryData(
              scannerBootstrapQueryOptions().queryKey,
              (prev) => {
                if (!prev) return prev;
                const deduped = prev.recent_scans.filter(
                  (item) =>
                    result.scan_id === null || item.scan_id !== result.scan_id,
                );
                return {
                  ...prev,
                  recent_scans: [result, ...deduped].slice(0, 30),
                };
              },
            );
          }
        }
      } catch (err) {
        const message =
          err instanceof ApiError
            ? err.message
            : "Unable to reach the attendance server. Check your network connection and try again.";

        setStatus({ kind: "network_error", message });
        if (soundEnabled) {
          playScanFeedbackTone("error");
        }
      } finally {
        scheduleAutoReset();
      }
    },
    [clearResetTimer, queryClient, scheduleAutoReset, soundEnabled],
  );

  const handleManualSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!manualToken.trim()) return;
    const token = manualToken;
    setManualToken("");
    void handleScanToken(token);
  };

  const handleCamerasLoaded = useCallback((loaded: CameraDevice[]) => {
    setCameras(loaded);
  }, []);

  const handleCameraScan = useCallback(
    (token: string) => {
      void handleScanToken(token);
    },
    [handleScanToken],
  );

  const isPaused = status.kind !== "ready";

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#071738] text-white select-none">
      {/* Compact 3-zone top bar: left nav, center clock + session status, right controls */}
      <header className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <Link
            to="/admin"
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.06] px-2.5 text-xs font-medium text-white transition-colors hover:bg-white/12 focus:outline-none focus:ring-2 focus:ring-white/25"
          >
            <ArrowLeft className="size-3.5" />
            <span>Back</span>
          </Link>

          <h1 className="hidden text-sm font-semibold tracking-tight text-white md:block">
            QR Scanner
          </h1>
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

          {/* Camera selector when multiple cameras exist */}
          {cameras.length > 1 && (
            <select
              aria-label="Select camera"
              value={selectedCameraId || cameras[0]?.id || ""}
              onChange={(e) => setSelectedCameraId(e.target.value)}
              className="h-8 max-w-[180px] cursor-pointer truncate rounded-lg border border-white/10 bg-white/[0.06] px-2.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-white/25"
            >
              {cameras.map((cam, index) => (
                <option
                  key={cam.id}
                  value={cam.id}
                  className="bg-[#071738] text-white"
                >
                  {cam.label || `Camera ${index + 1}`}
                </option>
              ))}
            </select>
          )}

          {/* Icon-only sound toggle */}
          <button
            type="button"
            onClick={() => setSoundEnabled((prev) => !prev)}
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] text-white transition-colors hover:bg-white/12 focus:outline-none focus:ring-2 focus:ring-white/25"
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? "Mute sound" : "Enable sound"}
            title={
              soundEnabled
                ? "Sound on (click to mute)"
                : "Muted (click to enable)"
            }
          >
            {soundEnabled ? (
              <Volume2 className="size-4 text-white" />
            ) : (
              <VolumeX className="size-4 text-[#9BB5DF]" />
            )}
          </button>

          {/* Top-right Manila date */}
          <ManilaDate />
        </div>
      </header>

      {/* Main 2:1 scanner / attendance logs workspace */}
      <main className="grid min-h-0 flex-1 grid-cols-1 gap-4 px-4 pb-4 sm:px-6 sm:pb-5 lg:grid-cols-[2fr_1fr]">
        {/* Left column: Camera viewfinder + slim USB input */}
        <section className="flex min-h-0 flex-col gap-3">
          <div className="relative min-h-[280px] flex-1 overflow-hidden rounded-xl border border-white/10 bg-[#051029]">
            {disableCamera ? (
              <div className="flex h-full w-full flex-col items-center justify-center bg-[#051029] text-[#9BB5DF]">
                <QrCode className="size-10 opacity-40" />
                <p className="mt-2 text-xs">Camera Preview Disabled</p>
              </div>
            ) : (
              <QrCameraScanner
                isPaused={isPaused}
                onScan={handleCameraScan}
                onCamerasLoaded={handleCamerasLoaded}
                selectedCameraId={selectedCameraId}
              />
            )}

            {/* Single floating Ready status pill */}
            {status.kind === "ready" && (
              <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex justify-center">
                <div
                  data-testid="scanner-status-panel"
                  data-state="ready"
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#051029]/90 px-3.5 py-1.5 text-white"
                >
                  <span className="size-2 animate-pulse rounded-full bg-emerald-400" />
                  <span className="text-xs font-medium">Waiting for Scan</span>
                </div>
              </div>
            )}
          </div>

          {/* Slim USB scanner / manual token bar */}
          <form
            onSubmit={handleManualSubmit}
            className="flex h-10 shrink-0 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-3"
          >
            <label
              htmlFor="manual-qr-token"
              className="flex shrink-0 items-center text-[#9BB5DF]"
            >
              <Keyboard className="size-4" />
              <span className="sr-only">
                USB Scanner / Manual QR Token Input
              </span>
            </label>
            <input
              id="manual-qr-token"
              type="text"
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              placeholder="USB scanner or paste QR token..."
              disabled={isPaused}
              className="h-full flex-1 bg-transparent text-xs text-white placeholder:text-[#9BB5DF]/75 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={isPaused || !manualToken.trim()}
              className="inline-flex h-7 cursor-pointer items-center rounded-lg bg-white px-3 text-xs font-semibold text-[#071738] transition-colors hover:bg-[#E8F0FF] focus:outline-none focus:ring-2 focus:ring-white/30 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Submit Scan
            </button>
          </form>
        </section>

        {/* Right column: Soft-tiled live attendance logs with status accents */}
        <aside className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-white/10 bg-white/[0.04]">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
            <h2 className="text-xs font-semibold tracking-wide text-white">
              Attendance Logs
            </h2>
            {recentScans.length > 0 && (
              <LogSummaryCounts entries={recentScans} />
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2.5">
            {recentScans.length === 0 ? (
              <div className="flex h-full min-h-[160px] flex-col items-center justify-center gap-2 text-center text-[#9BB5DF]">
                <QrCode className="size-7 opacity-35" />
                <p className="text-xs">No scans yet</p>
              </div>
            ) : (
              <ul className="space-y-2">
                {recentScans.map((entry, index) => (
                  <li
                    key={entry.id}
                    className={`rounded-lg border-l-[3px] px-3 py-2.5 transition-colors ${logAccentClass(
                      entry.state,
                      entry.isLate,
                    )} ${
                      index === 0
                        ? "bg-white/[0.09] ring-1 ring-white/10"
                        : "bg-white/[0.04]"
                    }`}
                  >
                    {/* Top line: intern name + promoted Manila timestamp */}
                    <div className="flex items-center justify-between gap-2">
                      <p className="min-w-0 truncate text-xs font-semibold text-white">
                        {entry.internName ?? "Unrecognized QR"}
                      </p>
                      {(entry.creditedTime ?? entry.recordedTime) && (
                        <span className="shrink-0 font-mono text-[11px] font-medium tabular-nums text-[#D2E2FA]">
                          {entry.creditedTime ?? entry.recordedTime}
                        </span>
                      )}
                    </div>

                    {/* Bottom line: session (+ Late / Late Out pill) or error message + status pill */}
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <p className="min-w-0 truncate text-[11px] text-[#C5D8F6]">
                          {entry.state === "success"
                            ? (entry.sessionLabel ??
                              entry.action ??
                              "Attendance")
                            : entry.message}
                        </p>
                        {entry.state === "success" && entry.isLate && (
                          <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                            Late
                          </span>
                        )}
                        {entry.state === "success" && entry.isLateOutScan && (
                          <span
                            title={
                              entry.recordedTime
                                ? `Scanned late at ${entry.recordedTime}`
                                : undefined
                            }
                            className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300"
                          >
                            Late Out
                          </span>
                        )}
                      </div>
                      <div className="shrink-0">
                        <StatePill state={entry.state} />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </main>

      {/* Center modal overlay for processing / result / network error */}
      {status.kind !== "ready" && (
        <div
          data-testid="scanner-modal-backdrop"
          onClick={status.kind !== "processing" ? resetToReady : undefined}
          className={`absolute inset-0 z-30 flex items-center justify-center bg-[#051029]/75 p-4 backdrop-blur-xs ${
            status.kind !== "processing" ? "cursor-pointer" : ""
          }`}
        >
          <div
            className="w-full max-w-sm cursor-default"
            onClick={(event) => event.stopPropagation()}
            onMouseEnter={
              status.kind !== "processing" ? pauseAutoReset : undefined
            }
            onMouseLeave={
              status.kind !== "processing" ? resumeAutoReset : undefined
            }
          >
            <ScanStatusModal
              status={status}
              autoResetMs={autoResetMs}
              isPaused={isCountdownPaused}
              onReset={resetToReady}
            />
          </div>
        </div>
      )}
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
    closed: "text-[#D2E2FA]",
  };

  return (
    <div className="flex items-center justify-center gap-3">
      <div className="flex items-baseline font-mono leading-none tabular-nums tracking-tight">
        <span className="text-2xl font-bold text-white sm:text-3xl">{hm}</span>
        <span className="text-lg font-medium text-[#9BB5DF] sm:text-xl">
          :{seconds}
        </span>
        <span className="ml-1.5 text-xs font-semibold tracking-wider text-[#9BB5DF] sm:text-sm">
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
    <span className="hidden pl-1.5 text-xs font-medium text-[#9BB5DF] sm:inline">
      {dateLabel}
    </span>
  );
}

/* Left stripe color per scan outcome for rapid kiosk scanning */
function logAccentClass(state: ScanResultState, isLate: boolean): string {
  if (state === "success") {
    return isLate ? "border-l-amber-400" : "border-l-emerald-400";
  }
  if (state === "duplicate" || state === "invalid_time") {
    return "border-l-amber-400";
  }
  if (state === "completed") {
    return "border-l-sky-400";
  }
  return "border-l-red-400";
}

/* Compact ok / issue count summary in Attendance Logs header */
function LogSummaryCounts({ entries }: { entries: RecentScanEntry[] }) {
  const okCount = entries.filter((e) => e.state === "success").length;
  const issueCount = entries.length - okCount;

  return (
    <div className="flex items-center gap-1.5 text-[11px] font-medium tabular-nums">
      {okCount > 0 && (
        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
          {okCount} ok
        </span>
      )}
      {issueCount > 0 && (
        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-300">
          {issueCount} {issueCount === 1 ? "issue" : "issues"}
        </span>
      )}
    </div>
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
