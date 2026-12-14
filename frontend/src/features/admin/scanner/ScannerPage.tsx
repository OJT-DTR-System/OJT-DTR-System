import type { CameraDevice } from "html5-qrcode";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Keyboard,
  QrCode,
  RotateCcw,
  ShieldAlert,
  Volume2,
  VolumeX,
  WifiOff,
  XCircle,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link } from "react-router-dom";
import { LoadingWave } from "@/components/Loader/LoadingAnimation";
import { ApiError } from "@/lib/api/errors";
import { scannerApi } from "@/lib/api/endpoints/scanner";
import { schedulesApi } from "@/lib/api/endpoints/schedules";
import type { ScanResult, ScanResultState } from "@/types/scanner";
import type { WorkSchedule } from "@/types/schedule";
import { QrCameraScanner } from "./components/QrCameraScanner";
import { playScanFeedbackTone, type FeedbackTone } from "./utils/feedbackAudio";

const AUTO_RESET_MS = 4000;

type KioskStatus =
  | { kind: "ready" }
  | { kind: "processing" }
  | { kind: "result"; result: ScanResult }
  | { kind: "network_error"; message: string };

interface RecentScanEntry {
  id: string;
  state: ScanResultState;
  internName: string | null;
  internCode: string | null;
  sessionLabel: string | null;
  action: string | null;
  recordedTime: string | null;
  isLate: boolean;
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
  const pmInOpens = parseTimeToSeconds(schedule.afternoon_in_opens);
  const pmInDeadline =
    parseTimeToSeconds(schedule.afternoon_in_late_after) +
    schedule.grace_minutes * 60;
  const pmOutOpens = parseTimeToSeconds(schedule.afternoon_out_opens);
  const dayCloses = parseTimeToSeconds(schedule.day_closes);

  if (nowSec >= amInOpens && nowSec < amOutOpens) {
    return nowSec > amInDeadline
      ? { label: "AM Time In • Late", tone: "late" }
      : { label: "AM Time In", tone: "open" };
  }
  if (nowSec >= amOutOpens && nowSec < pmInOpens) {
    return { label: "AM Time Out", tone: "out" };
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
  /** Disable live camera initialization (useful for tests). */
  disableCamera?: boolean;
}

export function ScannerPage({
  autoResetMs = AUTO_RESET_MS,
  disableCamera = false,
}: ScannerPageProps) {
  const [status, setStatus] = useState<KioskStatus>({ kind: "ready" });
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [manualToken, setManualToken] = useState("");
  const [recentScans, setRecentScans] = useState<RecentScanEntry[]>([]);
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState("");
  const [activeSchedule, setActiveSchedule] = useState<WorkSchedule | null>(
    null,
  );

  const resetTimerRef = useRef<number | null>(null);
  const isBusyRef = useRef(false);

  /* Load active work schedule once for live top-center session window indicator */
  useEffect(() => {
    let cancelled = false;
    schedulesApi
      .list({ per_page: 25 })
      .then((res) => {
        if (cancelled) return;
        const current =
          res.data.find((s) => s.id === res.current_schedule_id) ??
          res.data[0] ??
          null;
        setActiveSchedule(current);
      })
      .catch(() => {
        // Non-blocking: scanner still works via backend even if schedule preview fails to load.
      });
    return () => {
      cancelled = true;
    };
  }, []);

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
  }, []);

  const resetToReady = useCallback(() => {
    clearResetTimer();
    isBusyRef.current = false;
    setStatus({ kind: "ready" });
  }, [clearResetTimer]);

  useEffect(() => {
    return () => clearResetTimer();
  }, [clearResetTimer]);

  const scheduleAutoReset = useCallback(() => {
    clearResetTimer();
    resetTimerRef.current = window.setTimeout(() => {
      isBusyRef.current = false;
      setStatus({ kind: "ready" });
    }, autoResetMs);
  }, [autoResetMs, clearResetTimer]);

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

        setRecentScans((prev) => [
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            state: result.state,
            internName: result.intern_name,
            internCode: result.intern_code,
            sessionLabel: result.session_label,
            action: result.action,
            recordedTime:
              result.recorded_time ?? formatManilaTimestamp(new Date()),
            isLate: Boolean(result.is_late),
            message: result.message,
          },
          ...prev.slice(0, 29),
        ]);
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
    [clearResetTimer, scheduleAutoReset, soundEnabled],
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
                      {entry.recordedTime && (
                        <span className="shrink-0 font-mono text-[11px] font-medium tabular-nums text-[#D2E2FA]">
                          {entry.recordedTime}
                        </span>
                      )}
                    </div>

                    {/* Bottom line: session (+ Late pill) or error message + status pill */}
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
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#051029]/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm">
            <ScanStatusModal status={status} onReset={resetToReady} />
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

/* High-contrast floating kiosk modal for processing, scan outcomes, and network errors */
function ScanStatusModal({
  status,
  onReset,
}: {
  status: Exclude<KioskStatus, { kind: "ready" }>;
  onReset: () => void;
}) {
  if (status.kind === "processing") {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="scanner-status-panel"
        data-state="processing"
        className="animate-in fade-in zoom-in-95 flex flex-col items-center justify-center rounded-2xl border border-border bg-white p-6 text-center shadow-xl duration-150"
      >
        <LoadingWave />
        <h2 className="mt-3.5 text-base font-semibold text-foreground">
          Validating QR Code...
        </h2>
      </div>
    );
  }

  if (status.kind === "network_error") {
    return (
      <div
        role="alert"
        data-testid="scanner-status-panel"
        data-state="network_error"
        className="animate-in fade-in zoom-in-95 flex flex-col items-center justify-center rounded-2xl border border-red-300 bg-red-50 p-6 text-center shadow-xl duration-150"
      >
        <div className="flex size-12 items-center justify-center rounded-full bg-red-600 text-white">
          <WifiOff className="size-6" />
        </div>
        <h2 className="mt-3.5 text-lg font-bold text-red-800">
          Server Unreachable
        </h2>
        <p className="mt-1 text-xs text-red-700">{status.message}</p>
        <button
          type="button"
          onClick={onReset}
          className="mt-4 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-100"
        >
          <RotateCcw className="size-3.5" />
          Return to Ready
        </button>
      </div>
    );
  }

  const { result } = status;
  const styleMap: Record<
    ScanResultState,
    {
      container: string;
      iconWrap: string;
      title: string;
      subtitle: string;
      icon: typeof CheckCircle2;
    }
  > = {
    success: {
      container: "border-emerald-300 bg-emerald-50",
      iconWrap: "bg-emerald-600 text-white",
      title: "text-emerald-900",
      subtitle: "text-emerald-700",
      icon: CheckCircle2,
    },
    duplicate: {
      container: "border-amber-300 bg-amber-50",
      iconWrap: "bg-amber-500 text-white",
      title: "text-amber-900",
      subtitle: "text-amber-800",
      icon: AlertTriangle,
    },
    invalid_time: {
      container: "border-amber-300 bg-amber-50",
      iconWrap: "bg-amber-500 text-white",
      title: "text-amber-900",
      subtitle: "text-amber-800",
      icon: Clock,
    },
    completed: {
      container: "border-blue-300 bg-blue-50",
      iconWrap: "bg-blue-600 text-white",
      title: "text-blue-900",
      subtitle: "text-blue-800",
      icon: CheckCircle2,
    },
    invalid_qr: {
      container: "border-red-300 bg-red-50",
      iconWrap: "bg-red-600 text-white",
      title: "text-red-900",
      subtitle: "text-red-700",
      icon: XCircle,
    },
    not_approved: {
      container: "border-red-300 bg-red-50",
      iconWrap: "bg-red-600 text-white",
      title: "text-red-900",
      subtitle: "text-red-700",
      icon: ShieldAlert,
    },
  };

  const visual = styleMap[result.state];
  const Icon = visual.icon;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="scanner-status-panel"
      data-state={result.state}
      className={`animate-in fade-in zoom-in-95 flex flex-col items-center justify-center rounded-2xl border p-6 text-center shadow-xl duration-150 ${visual.container}`}
    >
      <div
        className={`flex size-12 items-center justify-center rounded-full ${visual.iconWrap}`}
      >
        <Icon className="size-6" />
      </div>

      <h2 className={`mt-3.5 text-lg font-bold ${visual.title}`}>
        {result.message}
      </h2>

      {result.intern_name && (
        <div className="mt-1.5">
          <p className="text-base font-semibold text-foreground">
            {result.intern_name}
          </p>
          {result.intern_code && (
            <p className="text-xs font-medium text-muted-foreground">
              {result.intern_code}
            </p>
          )}
        </div>
      )}

      {result.state === "success" && (
        <div className="mt-3.5 grid w-full grid-cols-3 gap-2 rounded-lg border border-emerald-200 bg-white/95 p-2.5 text-left text-xs">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Action
            </p>
            <p className="mt-0.5 font-semibold text-foreground">
              {result.action ?? "—"}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Session
            </p>
            <p className="mt-0.5 font-semibold text-foreground">
              {result.session_label ?? "—"}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Time
            </p>
            <p className="mt-0.5 font-semibold tabular-nums text-foreground">
              {result.recorded_time ?? "—"}
            </p>
          </div>
        </div>
      )}

      {result.state === "success" && result.is_late && (
        <span className="mt-2.5 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-300">
          <AlertTriangle className="size-3.5" />
          Marked Late
        </span>
      )}

      {result.state === "duplicate" && result.session_label && (
        <p className={`mt-1.5 text-xs font-medium ${visual.subtitle}`}>
          {result.session_label} already recorded today.
        </p>
      )}

      <button
        type="button"
        onClick={onReset}
        className="mt-4 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-white px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
      >
        <RotateCcw className="size-3.5" />
        Scan Next Now
      </button>
    </div>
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
