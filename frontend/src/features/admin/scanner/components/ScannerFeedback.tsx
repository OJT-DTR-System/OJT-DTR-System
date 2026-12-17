import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import type { ScanResultState } from "@/types/scanner";

/* Extract up to two initials for the intern avatar placeholder */
export function getInternInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/* Intern avatar: renders initials immediately and fades in photo on load, falling back cleanly on error */
export function InternScanAvatar({
  name,
  photoUrl,
  state,
}: {
  name: string;
  photoUrl?: string | null;
  state: ScanResultState;
}) {
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(photoUrl) && failedUrl !== photoUrl;
  const loaded = Boolean(photoUrl) && loadedUrl === photoUrl;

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
      className={`relative flex size-[clamp(7.5rem,20vmin,14.5rem)] items-center justify-center rounded-2xl border-[3px] bg-[var(--kiosk-avatar-from)] text-[clamp(2rem,5vmin,3.75rem)] font-bold tracking-wide text-white ${borderClass}`}
    >
      <span aria-hidden={showImage}>{getInternInitials(name)}</span>
      {showImage && (
        <img
          src={photoUrl!}
          alt={name}
          onLoad={() => setLoadedUrl(photoUrl ?? null)}
          onError={() => setFailedUrl(photoUrl ?? null)}
          className={`absolute inset-0 size-full rounded-[13px] object-cover transition-opacity duration-150 motion-reduce:duration-0 ${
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

/* Semantic outcome icon paired with scan status headers and avatar badge */
export function ResultStateIcon({ state }: { state: ScanResultState }) {
  if (state === "success") {
    return (
      <CheckCircle2
        className="size-4 shrink-0 text-[var(--kiosk-success-text)]"
        aria-hidden="true"
      />
    );
  }
  if (state === "completed") {
    return (
      <CheckCircle2
        className="size-4 shrink-0 text-[var(--kiosk-info-text)]"
        aria-hidden="true"
      />
    );
  }
  if (state === "duplicate") {
    return (
      <AlertTriangle
        className="size-4 shrink-0 text-[var(--kiosk-warning-text)]"
        aria-hidden="true"
      />
    );
  }
  if (state === "invalid_time") {
    return (
      <Clock
        className="size-4 shrink-0 text-[var(--kiosk-warning-text)]"
        aria-hidden="true"
      />
    );
  }
  if (state === "not_approved") {
    return (
      <ShieldAlert
        className="size-4 shrink-0 text-[var(--kiosk-danger-text)]"
        aria-hidden="true"
      />
    );
  }
  return (
    <XCircle
      className="size-4 shrink-0 text-[var(--kiosk-danger-text)]"
      aria-hidden="true"
    />
  );
}

/* Compact status pill for non-success scan states */
export function StatePill({ state }: { state: ScanResultState }) {
  const styles: Record<ScanResultState, string> = {
    success: "bg-[var(--status-success)]/20 text-[var(--kiosk-success-text)]",
    duplicate: "bg-[var(--status-warning)]/20 text-[var(--kiosk-warning-text)]",
    invalid_time:
      "bg-[var(--status-warning)]/20 text-[var(--kiosk-warning-text)]",
    completed: "bg-[var(--status-info)]/20 text-[var(--kiosk-info-text)]",
    invalid_qr: "bg-[var(--status-danger)]/20 text-[var(--kiosk-danger-text)]",
    not_approved:
      "bg-[var(--status-danger)]/20 text-[var(--kiosk-danger-text)]",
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
