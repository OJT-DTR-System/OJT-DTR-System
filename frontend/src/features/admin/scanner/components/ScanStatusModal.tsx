import { AlertTriangle, ScanLine } from "lucide-react";
import type { ScanResult } from "@/types/scanner";

export type KioskStatus =
  | { kind: "ready" }
  | { kind: "processing" }
  | { kind: "result"; result: ScanResult }
  | { kind: "network_error"; message: string };

export interface ScanStatusModalProps {
  result: ScanResult;
  remainingSeconds: number;
  cooldownMs: number;
}

/* High-visibility kiosk modal shown only when a missed Morning Time-Out is recorded in the afternoon */
export function ScanStatusModal({
  result,
  remainingSeconds,
  cooldownMs,
}: ScanStatusModalProps) {
  const secondsDisplay = Math.max(1, remainingSeconds);
  const creditedTime = result.credited_time ?? "12:00 PM";

  return (
    <div
      role="alertdialog"
      aria-live="assertive"
      aria-labelledby="late-out-modal-title"
      data-testid="late-out-modal"
      className="animate-in fade-in zoom-in-95 relative flex w-full flex-col items-center overflow-hidden rounded-2xl border-2 border-amber-400 bg-amber-50 p-7 text-center shadow-2xl duration-150 sm:p-8"
    >
      <div className="animate-scan-badge-pop flex size-16 items-center justify-center rounded-full bg-amber-500 text-white shadow-md">
        <AlertTriangle className="size-8" aria-hidden="true" />
      </div>

      <h2
        id="late-out-modal-title"
        className="mt-5 text-2xl font-bold tracking-tight text-amber-950 sm:text-[26px]"
      >
        Morning Time-Out Recorded ({creditedTime})
      </h2>

      {result.intern_name && (
        <p className="mt-2 text-lg font-semibold text-[#172554]">
          {result.intern_name}
        </p>
      )}

      {result.recorded_time && (
        <p className="mt-1 text-sm font-medium text-amber-900/80 tabular-nums">
          Scanned at {result.recorded_time} · Counted until {creditedTime}
        </p>
      )}

      <div
        data-testid="late-out-notice"
        className="mt-6 flex w-full flex-col items-center gap-2 rounded-xl border border-[#003DA5]/25 bg-[#EFF6FF] px-5 py-4 text-[#172554]"
      >
        <div className="flex items-center gap-2 text-base font-bold text-[#003DA5] sm:text-lg">
          <ScanLine className="size-5 shrink-0" aria-hidden="true" />
          <span>Hold on — scan again in {secondsDisplay}s for Afternoon Time-In.</span>
        </div>
        <p className="text-xs font-medium text-[#1E3A8A]/85 sm:text-sm">
          Scanner will unlock automatically when ready.
        </p>
      </div>

      {/* GPU-composited countdown bar synced to backend 5s inter-session cooldown */}
      <div className="absolute inset-x-0 bottom-0 h-1.5 bg-amber-200/80">
        <div
          data-testid="late-out-countdown-bar"
          className="animate-scan-countdown h-full w-full bg-[#003DA5]"
          style={{
            animationDuration: `${cooldownMs}ms`,
            animationPlayState: "running",
          }}
        />
      </div>
    </div>
  );
}
