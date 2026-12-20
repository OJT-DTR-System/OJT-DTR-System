import { ArrowLeft, Compass, LockKeyhole, ScanLine, ServerCrash, ClockAlert } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import dswdLogo from "@/assets/dswd-ojt-dtr-logo.svg";
import { Button } from "@/components/ui/button";
import {
  clearKioskLock,
  getKioskScannerPath,
  hasSavedKioskScannerPath,
  isKioskLocked,
} from "@/lib/api/endpoints/scanner";

export type ErrorStatusCode = 403 | 404 | 410 | 500;

interface StatusErrorPageProps {
  status: ErrorStatusCode;
  title?: string;
  description?: string;
}

const STATUS_META: Record<
  ErrorStatusCode,
  {
    title: string;
    description: string;
    hint: string;
    accentClass: string;
    ringClass: string;
    icon: typeof LockKeyhole;
  }
> = {
  403: {
    title: "Access Forbidden",
    description:
      "This browser is locked to an active QR Scanner Kiosk session. Navigation to admin or intern pages is disabled until the administrator ends the session.",
    hint: "Return to the active scanner or ask an administrator to revoke the kiosk session.",
    accentClass: "text-[#CE1126] dark:text-red-400",
    ringClass: "border-[#CE1126]/20 bg-[#CE1126]/[0.06] dark:border-red-400/25 dark:bg-red-500/10",
    icon: LockKeyhole,
  },
  404: {
    title: "Page Not Found",
    description:
      "The URL you entered is invalid, modified, or does not exist in this system.",
    hint: "Verify the link character-by-character or return to your active workspace.",
    accentClass: "text-[#003DA5] dark:text-sky-400",
    ringClass: "border-[#003DA5]/20 bg-[#003DA5]/[0.06] dark:border-sky-400/25 dark:bg-sky-500/10",
    icon: Compass,
  },
  410: {
    title: "Link Expired",
    description:
      "This generated link has expired or was revoked by the administrator.",
    hint: "Request a newly generated link from your administrator.",
    accentClass: "text-amber-700 dark:text-amber-400",
    ringClass: "border-amber-500/25 bg-amber-500/[0.08] dark:border-amber-400/25 dark:bg-amber-500/10",
    icon: ClockAlert,
  },
  500: {
    title: "Server Error",
    description:
      "Something went wrong on our end while processing your request.",
    hint: "Please try again in a moment or contact the system administrator.",
    accentClass: "text-[#CE1126] dark:text-red-400",
    ringClass: "border-[#CE1126]/20 bg-[#CE1126]/[0.06] dark:border-red-400/25 dark:bg-red-500/10",
    icon: ServerCrash,
  },
};

/* Full-viewport DSWD-branded HTTP status error page with authored entrance motion */
export function StatusErrorPage({
  status,
  title,
  description,
}: StatusErrorPageProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const locked = isKioskLocked();
  const canReturnToScanner = locked && hasSavedKioskScannerPath();
  const meta = STATUS_META[status];
  const StatusIcon = meta.icon;

  const heading = title ?? meta.title;
  const message = description ?? meta.description;

  const handleAction = () => {
    if (canReturnToScanner) {
      navigate(getKioskScannerPath(), { replace: true });
      return;
    }
    if (locked) {
      clearKioskLock();
    }
    navigate("/", { replace: true });
  };

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-background text-foreground">
      {/* Subtle architectural grid backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.35] dark:opacity-[0.18]"
        style={{
          backgroundImage:
            "linear-gradient(to right, var(--border) 1px, transparent 1px), linear-gradient(to bottom, var(--border) 1px, transparent 1px)",
          backgroundSize: "64px 64px",
          maskImage:
            "radial-gradient(ellipse 70% 60% at 50% 45%, black 15%, transparent 80%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 70% 60% at 50% 45%, black 15%, transparent 80%)",
        }}
      />

      {/* Top-left DSWD institutional brand header */}
      <header className="relative z-10 flex items-center justify-between px-6 py-5 sm:px-10">
        <div className="flex items-center gap-3">
          <img
            src={dswdLogo}
            alt="DSWD OJT DTR System"
            className="size-9 rounded-lg bg-white p-1 shadow-xs ring-1 ring-border/70 object-contain"
          />
          <div className="leading-tight">
            <p className="text-sm font-semibold tracking-tight text-foreground">
              DSWD OJT DTR
            </p>
            <p className="text-xs text-muted-foreground">
              Attendance &amp; Timekeeping System
            </p>
          </div>
        </div>
      </header>

      {/* Main editorial error stage */}
      <main className="relative z-10 flex flex-1 items-center justify-center px-6 pb-16 pt-6 sm:px-10">
        <div className="grid w-full max-w-4xl items-center gap-10 md:grid-cols-[auto_1fr] md:gap-14 animate-in fade-in slide-in-from-bottom-3 duration-500 ease-out motion-reduce:animate-none">
          {/* Sculptural status code numeral with subtle ambient icon */}
          <div className="flex flex-col items-start md:items-end">
            <div className="relative flex items-center gap-4">
              <div
                className={`flex size-14 shrink-0 items-center justify-center rounded-2xl border transition-transform duration-500 ${meta.ringClass} ${meta.accentClass}`}
              >
                <StatusIcon className="size-7 stroke-[1.75]" aria-hidden="true" />
              </div>
              <span
                className={`select-none text-7xl font-extrabold leading-none tracking-[-0.04em] tabular-nums sm:text-8xl ${meta.accentClass}`}
              >
                {status}
              </span>
            </div>
          </div>

          {/* Message, requested path, and recovery action */}
          <div className="border-t border-border pt-8 md:border-l md:border-t-0 md:pl-12 md:pt-0">
            <h1 className="text-balance text-3xl font-bold tracking-[-0.03em] text-foreground sm:text-4xl">
              {heading}
            </h1>

            <p className="mt-4 max-w-[60ch] text-base leading-relaxed text-muted-foreground">
              {message}
            </p>

            <div className="mt-5 inline-flex max-w-full items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-1.5 text-xs text-muted-foreground">
              <span className="font-medium text-foreground/80">Path:</span>
              <code className="truncate font-mono text-foreground">
                {location.pathname}
              </code>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Button
                type="button"
                size="lg"
                onClick={handleAction}
                className="cursor-pointer gap-2 shadow-sm transition-transform duration-200 hover:-translate-y-0.5 active:translate-y-0"
              >
                {canReturnToScanner ? (
                  <>
                    <ScanLine className="size-4" aria-hidden="true" />
                    Return to Scanner
                  </>
                ) : (
                  <>
                    <ArrowLeft className="size-4" aria-hidden="true" />
                    Return Home
                  </>
                )}
              </Button>
              <p className="text-xs text-muted-foreground">{meta.hint}</p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
