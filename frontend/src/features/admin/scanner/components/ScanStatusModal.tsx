import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  RotateCcw,
  ShieldAlert,
  WifiOff,
  XCircle,
} from "lucide-react";
import { LoadingWave } from "@/components/Loader/LoadingAnimation";
import type { ScanResult, ScanResultState } from "@/types/scanner";

export type KioskStatus =
  | { kind: "ready" }
  | { kind: "processing" }
  | { kind: "result"; result: ScanResult }
  | { kind: "network_error"; message: string };

export interface ScanStatusModalProps {
  status: Exclude<KioskStatus, { kind: "ready" }>;
  autoResetMs: number;
  isPaused: boolean;
  onReset: () => void;
}

/* Visual theme tokens per scan result state */
const RESULT_STYLE_MAP: Record<
  ScanResultState,
  {
    container: string;
    iconWrap: string;
    title: string;
    subtitle: string;
    barTrack: string;
    barFill: string;
    icon: typeof CheckCircle2;
  }
> = {
  success: {
    container: "border-emerald-300 bg-emerald-50",
    iconWrap: "bg-emerald-600 text-white",
    title: "text-emerald-900",
    subtitle: "text-emerald-700",
    barTrack: "bg-emerald-200/70",
    barFill: "bg-emerald-500",
    icon: CheckCircle2,
  },
  duplicate: {
    container: "border-amber-300 bg-amber-50",
    iconWrap: "bg-amber-500 text-white",
    title: "text-amber-900",
    subtitle: "text-amber-800",
    barTrack: "bg-amber-200/70",
    barFill: "bg-amber-500",
    icon: AlertTriangle,
  },
  invalid_time: {
    container: "border-amber-300 bg-amber-50",
    iconWrap: "bg-amber-500 text-white",
    title: "text-amber-900",
    subtitle: "text-amber-800",
    barTrack: "bg-amber-200/70",
    barFill: "bg-amber-500",
    icon: Clock,
  },
  completed: {
    container: "border-blue-300 bg-blue-50",
    iconWrap: "bg-blue-600 text-white",
    title: "text-blue-900",
    subtitle: "text-blue-800",
    barTrack: "bg-blue-200/70",
    barFill: "bg-blue-500",
    icon: CheckCircle2,
  },
  invalid_qr: {
    container: "border-red-300 bg-red-50",
    iconWrap: "bg-red-600 text-white",
    title: "text-red-900",
    subtitle: "text-red-700",
    barTrack: "bg-red-200/70",
    barFill: "bg-red-500",
    icon: XCircle,
  },
  not_approved: {
    container: "border-red-300 bg-red-50",
    iconWrap: "bg-red-600 text-white",
    title: "text-red-900",
    subtitle: "text-red-700",
    barTrack: "bg-red-200/70",
    barFill: "bg-red-500",
    icon: ShieldAlert,
  },
};

/* High-contrast floating kiosk modal for processing, scan outcomes, and network errors */
export function ScanStatusModal({
  status,
  autoResetMs,
  isPaused,
  onReset,
}: ScanStatusModalProps) {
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
        className="animate-in fade-in zoom-in-95 relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-red-300 bg-red-50 p-6 text-center shadow-xl duration-150"
      >
        <div className="animate-scan-badge-pop flex size-12 items-center justify-center rounded-full bg-red-600 text-white">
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

        {/* GPU-composited auto-reset countdown bar */}
        <div className="absolute inset-x-0 bottom-0 h-1 bg-red-200/70">
          <div
            data-testid="scanner-countdown-bar"
            className="animate-scan-countdown h-full w-full bg-red-500"
            style={{
              animationDuration: `${autoResetMs}ms`,
              animationPlayState: isPaused ? "paused" : "running",
            }}
          />
        </div>
      </div>
    );
  }

  const { result } = status;
  const visual = RESULT_STYLE_MAP[result.state];
  const Icon = visual.icon;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="scanner-status-panel"
      data-state={result.state}
      className={`animate-in fade-in zoom-in-95 relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border p-6 text-center shadow-xl duration-150 ${visual.container}`}
    >
      <div className="relative flex size-12 items-center justify-center">
        {result.state === "success" && (
          <span
            aria-hidden="true"
            className="animate-scan-ring-pulse pointer-events-none absolute inset-0 rounded-full bg-emerald-400/50"
          />
        )}
        <div
          className={`animate-scan-badge-pop relative flex size-12 items-center justify-center rounded-full ${visual.iconWrap}`}
        >
          {result.state === "success" ? (
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              className="size-6"
            >
              <path
                d="M5 13l4 4L19 7"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="animate-scan-check-draw"
              />
            </svg>
          ) : (
            <Icon className="size-6" />
          )}
        </div>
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
              {result.credited_time ?? result.recorded_time ?? "—"}
            </p>
            {result.credited_at &&
              result.recorded_at &&
              result.credited_at !== result.recorded_at && (
                <p className="text-[10px] tabular-nums text-muted-foreground">
                  Scanned {result.recorded_time}
                </p>
              )}
          </div>
        </div>
      )}

      {result.state === "success" && result.is_late && (
        <span className="mt-2.5 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-300">
          <AlertTriangle className="size-3.5" />
          Marked Late
        </span>
      )}

      {result.state === "success" && result.is_late_out_scan && (
        <div
          data-testid="late-out-notice"
          className="mt-2.5 w-full rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-left text-xs text-amber-900"
        >
          <p className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="size-3.5 shrink-0 text-amber-600" />
            Late Morning Time-Out Scan
          </p>
          <p className="mt-0.5 text-[11px] text-amber-800">
            Counted until {result.credited_time ?? "12:00 PM"} (scanned{" "}
            {result.recorded_time}). Scan again to Time In for the afternoon.
          </p>
        </div>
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

      {isPaused && (
        <p className="mt-1.5 text-[10px] font-medium text-muted-foreground">
          Auto-reset paused
        </p>
      )}

      {/* GPU-composited auto-reset countdown bar */}
      <div className={`absolute inset-x-0 bottom-0 h-1 ${visual.barTrack}`}>
        <div
          data-testid="scanner-countdown-bar"
          className={`animate-scan-countdown h-full w-full ${visual.barFill}`}
          style={{
            animationDuration: `${autoResetMs}ms`,
            animationPlayState: isPaused ? "paused" : "running",
          }}
        />
      </div>
    </div>
  );
}
