import { useEffect, useState } from "react";
import type { WorkSchedule } from "@/types/schedule";
import {
  getAnchoredServerDate,
  type ServerTimeAnchor,
} from "../hooks/useKioskSession";

/* Types for session window display and weekday-to-ISO lookup (1 = Mon .. 7 = Sun) */
type SessionBannerTone = "open" | "late" | "out" | "closed";

interface SessionWindowStatus {
  label: string;
  qualifier?: string;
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

/* Hoisted Intl formatters avoid allocating new instances on every 1s clock tick */
const MANILA_TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Manila",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
  hour12: true,
});

const MANILA_DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Manila",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

const MANILA_HOUR_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Manila",
  hour: "2-digit",
  hourCycle: "h23",
});

const MANILA_SESSION_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Manila",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/* Split a Date into Asia/Manila hour:minute, seconds, and AM/PM parts for clock rendering */
function formatManilaTimeParts(date: Date): {
  hm: string;
  seconds: string;
  period: string;
} {
  const parts = MANILA_TIME_FORMATTER.formatToParts(date);

  const hour = parts.find((p) => p.type === "hour")?.value ?? "12";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  const seconds = parts.find((p) => p.type === "second")?.value ?? "00";
  const period = (
    parts.find((p) => p.type === "dayPeriod")?.value ?? ""
  ).toUpperCase();

  return { hm: `${hour}:${minute}`, seconds, period };
}

/* Convert an HH:MM:SS schedule string into total seconds since midnight */
function parseTimeToSeconds(time: string): number {
  const [h = 0, m = 0, s = 0] = time.split(":").map(Number);
  return h * 3600 + m * 60 + s;
}

/* Return a warm time-of-day greeting in Asia/Manila */
export function getManilaGreeting(date: Date = new Date()): string {
  const hour = Number.parseInt(MANILA_HOUR_FORMATTER.format(date), 10);
  if (hour < 12) return "Good Morning!";
  if (hour < 18) return "Good Afternoon!";
  return "Good Evening!";
}

/* Display-only indicator mirroring backend SessionResolver & LateCalculator windows */
function getDisplaySessionStatus(
  date: Date,
  schedule: WorkSchedule,
): SessionWindowStatus {
  const parts = MANILA_SESSION_FORMATTER.formatToParts(date);

  /* Check if today (in Manila time) is a scheduled working day */
  const weekdayStr = parts.find((p) => p.type === "weekday")?.value ?? "";
  const isoWeekday = ISO_WEEKDAY_MAP[weekdayStr] ?? 0;

  if (!schedule.working_days.includes(isoWeekday)) {
    return { label: "Non-Working Day", tone: "closed" };
  }

  /* Convert current Manila time and schedule cutoffs into seconds for range comparison */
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
  const pmStart = parseTimeToSeconds(
    schedule.afternoon_start ?? schedule.afternoon_in_opens,
  );
  const pmInDeadline =
    parseTimeToSeconds(schedule.afternoon_in_late_after) +
    schedule.grace_minutes * 60;
  const pmOutOpens = parseTimeToSeconds(schedule.afternoon_out_opens);
  const dayCloses = parseTimeToSeconds(schedule.day_closes);

  /* Resolve active attendance window (AM/PM In, Out, Lunch, or Outside Hours) */
  if (nowSec < amInOpens) {
    return { label: "AM Time In", qualifier: "Early", tone: "open" };
  }
  if (nowSec >= amInOpens && nowSec < amOutOpens) {
    return nowSec > amInDeadline
      ? { label: "AM Time In", qualifier: "Late", tone: "late" }
      : { label: "AM Time In", tone: "open" };
  }
  if (nowSec >= amOutOpens && nowSec < pmInOpens) {
    return {
      label: "Lunch Break",
      qualifier: "AM Out / PM In Open",
      tone: "out",
    };
  }
  if (nowSec >= pmInOpens && nowSec < pmOutOpens) {
    if (nowSec < pmStart) {
      return { label: "PM Time In", qualifier: "Early", tone: "open" };
    }
    return nowSec > pmInDeadline
      ? { label: "PM Time In", qualifier: "Late", tone: "late" }
      : { label: "PM Time In", tone: "open" };
  }
  if (nowSec >= pmOutOpens && nowSec <= dayCloses) {
    return { label: "PM Time Out", tone: "out" };
  }

  return { label: "Outside Hours", tone: "closed" };
}

/* Derive the current timestamp anchored to server time rather than client clock */
function resolveDisplayNow(
  serverTimeAnchor: ServerTimeAnchor | null,
  _isBootstrapReady: boolean,
): Date | null {
  return getAnchoredServerDate(serverTimeAnchor);
}

/* Self-contained live Asia/Manila time + session window indicator anchored to server time */
export function ManilaClock({
  schedule,
  serverTimeAnchor = null,
  isBootstrapReady = true,
}: {
  schedule: WorkSchedule | null;
  serverTimeAnchor?: ServerTimeAnchor | null;
  isBootstrapReady?: boolean;
}) {
  /* Tick the server-anchored clock every second */
  const [now, setNow] = useState<Date | null>(() =>
    resolveDisplayNow(serverTimeAnchor, isBootstrapReady),
  );

  useEffect(() => {
    setNow(resolveDisplayNow(serverTimeAnchor, isBootstrapReady));
    const interval = window.setInterval(
      () => setNow(resolveDisplayNow(serverTimeAnchor, isBootstrapReady)),
      1000,
    );
    return () => window.clearInterval(interval);
  }, [serverTimeAnchor, isBootstrapReady]);

  /* Prepare formatted time segments, current session banner, and tone text classes */
  const { hm, seconds, period } = now
    ? formatManilaTimeParts(now)
    : { hm: "--:--", seconds: "--", period: "" };
  const sessionStatus =
    now && schedule ? getDisplaySessionStatus(now, schedule) : null;

  const qualifierStyles: Record<SessionBannerTone, string> = {
    open: "text-[var(--kiosk-success-text)]",
    late: "text-[var(--kiosk-warning-text)]",
    out: "text-[var(--kiosk-info-text)]",
    closed: "text-[var(--kiosk-text-muted)]",
  };

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 lg:gap-x-3">
      {/* Live digital time readout (HH:MM:SS AM/PM) */}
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

      {/* Active attendance window indicator (e.g., AM Time In - Late) */}
      {sessionStatus && (
        <>
          <span aria-hidden="true" className="h-3.5 w-px bg-white/15 sm:h-4" />
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-tight lg:text-sm 2xl:text-base">
            <span
              className={
                sessionStatus.tone === "closed"
                  ? "text-[var(--kiosk-text-muted)]"
                  : "text-[var(--kiosk-text-bright)]"
              }
            >
              {sessionStatus.label}
            </span>
            {sessionStatus.qualifier && (
              <>
                <span
                  aria-hidden="true"
                  className="text-[var(--kiosk-text-muted)]"
                >
                  -
                </span>
                <span className={qualifierStyles[sessionStatus.tone]}>
                  {sessionStatus.qualifier}
                </span>
              </>
            )}
          </span>
        </>
      )}
    </div>
  );
}

/* Isolated Manila date label on top-right anchored to server time */
export function ManilaDate({
  serverTimeAnchor = null,
  isBootstrapReady = true,
}: {
  serverTimeAnchor?: ServerTimeAnchor | null;
  isBootstrapReady?: boolean;
}) {
  /* Initialize and refresh formatted Manila date every minute */
  const [dateLabel, setDateLabel] = useState(() => {
    const current = resolveDisplayNow(serverTimeAnchor, isBootstrapReady);
    return current ? MANILA_DATE_FORMATTER.format(current) : "";
  });

  useEffect(() => {
    const updateLabel = () => {
      const current = resolveDisplayNow(serverTimeAnchor, isBootstrapReady);
      setDateLabel(current ? MANILA_DATE_FORMATTER.format(current) : "");
    };
    updateLabel();
    const interval = window.setInterval(updateLabel, 60_000);
    return () => window.clearInterval(interval);
  }, [serverTimeAnchor, isBootstrapReady]);

  return (
    <span className="hidden whitespace-nowrap pl-1.5 text-xs font-medium text-[var(--kiosk-text-muted)] md:inline 2xl:text-sm">
      {dateLabel}
    </span>
  );
}
