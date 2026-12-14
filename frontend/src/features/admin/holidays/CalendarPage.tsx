import type { EventInput } from "@fullcalendar/react";
import { CalendarDays, ChevronRight } from "lucide-react";
import { useMemo } from "react";
import {
  EventCalendar,
  type EventCalendarProps,
} from "@/components/event-calendar";
import { Badge } from "@/components/ui/badge";
import {
  HOLIDAY_TYPE_BADGE,
  PENDING_CANDIDATE_COLOR,
} from "@/features/admin/holidays/holidayBadges";
import {
  getVisibleReferenceHolidays,
  type ReferenceHoliday,
} from "@/features/admin/holidays/phReferenceHolidays";
import { formatManilaWeekday, getManilaTodayIso } from "@/lib/date/manila";
import type { Holiday, HolidayCandidate, HolidayType } from "@/types/holiday";

const CALENDAR_VIEWS = ["dayGridMonth", "multiMonthYear", "listMonth"];

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const SHORT_MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const HOLIDAY_TYPE_ORDER: HolidayType[] = [
  "regular",
  "special_non_working",
  "special_working",
  "local",
  "office_suspension",
];

type HolidayEventProps =
  | { kind: "holiday"; holiday: Holiday }
  | { kind: "candidate"; candidate: HolidayCandidate }
  | { kind: "reference"; reference: ReferenceHoliday };

interface MonthHolidayItem {
  key: string;
  date: string;
  dayNumber: string;
  monthShort: string;
  weekday: string;
  name: string;
  type: HolidayType;
  status: "confirmed" | "disabled" | "pending" | "reference";
  onClick: () => void;
}

interface CalendarPageProps {
  selectedYear: number;
  selectedMonth: number;
  holidays: Holiday[];
  pendingCandidates: HolidayCandidate[];
  onDatesChange: (year: number, month: number) => void;
  onDateClick: (dateStr: string) => void;
  onEditHoliday: (holiday: Holiday) => void;
  onEditCandidate: (candidate: HolidayCandidate) => void;
  onAddReferenceHoliday: (reference: ReferenceHoliday) => void;
}

/* Compute whole-day difference between two YYYY-MM-DD dates in UTC */
function diffDaysIso(fromIso: string, toIso: string): number {
  const fromMs = Date.parse(`${fromIso}T00:00:00Z`);
  const toMs = Date.parse(`${toIso}T00:00:00Z`);
  return Math.round((toMs - fromMs) / 86_400_000);
}

/* Format relative countdown label for upcoming holidays */
function formatCountdownLabel(
  todayIso: string,
  holidayIso: string,
): string | null {
  const diff = diffDaysIso(todayIso, holidayIso);
  if (diff < 0) return null;
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  return `In ${diff}d`;
}

export function CalendarPage({
  selectedYear,
  selectedMonth,
  holidays,
  pendingCandidates,
  onDatesChange,
  onDateClick,
  onEditHoliday,
  onEditCandidate,
  onAddReferenceHoliday,
}: CalendarPageProps) {
  const todayIso = useMemo(() => getManilaTodayIso(), []);

  /* Compute non-duplicate PH reference holidays for the viewed year and adjacent Dec/Jan spillover */
  const referenceHolidays = useMemo(
    () =>
      getVisibleReferenceHolidays(selectedYear, holidays, pendingCandidates),
    [selectedYear, holidays, pendingCandidates],
  );

  /* Map confirmed, pending, and reference PH holidays to FullCalendar v7 events */
  const calendarEvents = useMemo<EventInput[]>(() => {
    const confirmedEvents: EventInput[] = holidays.map((holiday) => {
      const isActive = holiday.is_active ?? true;
      return {
        id: `holiday-${holiday.id}`,
        title: holiday.name,
        start: holiday.holiday_date,
        allDay: true,
        color: isActive
          ? HOLIDAY_TYPE_BADGE[holiday.type].calendarColor
          : "#94A3B8",
        contrastColor: "#172554",
        className: isActive
          ? "cursor-pointer !rounded-md !border !border-[color-mix(in_oklab,var(--fc-event-color)_22%,transparent)] !bg-[color-mix(in_oklab,var(--fc-event-color)_10%,white)] transition-colors hover:!bg-[color-mix(in_oklab,var(--fc-event-color)_16%,white)]"
          : "cursor-pointer !rounded-md !border !border-slate-200 !bg-slate-100/80 opacity-65 transition-opacity hover:opacity-90",
        extendedProps: { kind: "holiday", holiday } satisfies HolidayEventProps,
      };
    });

    const candidateEvents: EventInput[] = pendingCandidates.map(
      (candidate) => ({
        id: `candidate-${candidate.id}`,
        title: candidate.name,
        start: candidate.holiday_date,
        allDay: true,
        color: PENDING_CANDIDATE_COLOR,
        contrastColor: "#92400E",
        className:
          "cursor-pointer !rounded-md !border !border-dashed !border-amber-400/90 !bg-amber-50/90 transition-colors hover:!bg-amber-100/80",
        extendedProps: {
          kind: "candidate",
          candidate,
        } satisfies HolidayEventProps,
      }),
    );

    const referenceEvents: EventInput[] = referenceHolidays.map(
      (reference) => ({
        id: reference.id,
        title: reference.name,
        start: reference.holiday_date,
        allDay: true,
        color: HOLIDAY_TYPE_BADGE[reference.type].calendarColor,
        contrastColor: "#334155",
        className:
          "cursor-pointer !rounded-md !border !border-dashed !border-slate-300 !bg-white transition-colors hover:!border-slate-400 hover:!bg-slate-50",
        extendedProps: {
          kind: "reference",
          reference,
        } satisfies HolidayEventProps,
      }),
    );

    return [...confirmedEvents, ...candidateEvents, ...referenceEvents];
  }, [holidays, pendingCandidates, referenceHolidays]);

  /* Collect all holidays in the currently viewed month for the section below the calendar */
  const { upcomingInMonth, pastInMonth, monthLegend } = useMemo(() => {
    const monthPrefix = `${selectedYear}-${String(selectedMonth + 1).padStart(2, "0")}-`;
    const monthShort = SHORT_MONTH_NAMES[selectedMonth] ?? "";
    const items: MonthHolidayItem[] = [];
    const activeTypes = new Set<HolidayType>();
    let hasPending = false;
    let hasReference = false;

    for (const holiday of holidays) {
      if (!holiday.holiday_date.startsWith(monthPrefix)) continue;
      activeTypes.add(holiday.type);
      items.push({
        key: `holiday-${holiday.id}`,
        date: holiday.holiday_date,
        dayNumber: String(Number(holiday.holiday_date.slice(8, 10))),
        monthShort,
        weekday: formatManilaWeekday(holiday.holiday_date),
        name: holiday.name,
        type: holiday.type,
        status: (holiday.is_active ?? true) ? "confirmed" : "disabled",
        onClick: () => onEditHoliday(holiday),
      });
    }

    for (const candidate of pendingCandidates) {
      if (!candidate.holiday_date.startsWith(monthPrefix)) continue;
      hasPending = true;
      items.push({
        key: `candidate-${candidate.id}`,
        date: candidate.holiday_date,
        dayNumber: String(Number(candidate.holiday_date.slice(8, 10))),
        monthShort,
        weekday: formatManilaWeekday(candidate.holiday_date),
        name: candidate.name,
        type: candidate.suggested_type,
        status: "pending",
        onClick: () => onEditCandidate(candidate),
      });
    }

    for (const reference of referenceHolidays) {
      if (!reference.holiday_date.startsWith(monthPrefix)) continue;
      activeTypes.add(reference.type);
      hasReference = true;
      items.push({
        key: reference.id,
        date: reference.holiday_date,
        dayNumber: String(Number(reference.holiday_date.slice(8, 10))),
        monthShort,
        weekday: formatManilaWeekday(reference.holiday_date),
        name: reference.name,
        type: reference.type,
        status: "reference",
        onClick: () => onAddReferenceHoliday(reference),
      });
    }

    items.sort(
      (a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name),
    );

    return {
      upcomingInMonth: items.filter((item) => item.date >= todayIso),
      pastInMonth: items.filter((item) => item.date < todayIso),
      monthLegend: {
        types: HOLIDAY_TYPE_ORDER.filter((type) => activeTypes.has(type)),
        hasPending,
        hasReference,
      },
    };
  }, [
    selectedYear,
    selectedMonth,
    holidays,
    pendingCandidates,
    referenceHolidays,
    todayIso,
    onEditHoliday,
    onEditCandidate,
    onAddReferenceHoliday,
  ]);

  const viewedMonthLabel = `${MONTH_NAMES[selectedMonth] ?? ""} ${selectedYear}`;
  const hasLegendItems =
    monthLegend.types.length > 0 ||
    monthLegend.hasPending ||
    monthLegend.hasReference;

  /* Render holiday title, status cue, and hover tooltip across month, year, and list views */
  const renderEventContent: NonNullable<EventCalendarProps["eventContent"]> = (
    info,
  ) => {
    const props = info.event.extendedProps as HolidayEventProps | undefined;

    if (props?.kind === "holiday") {
      const { holiday } = props;
      const typeMeta = HOLIDAY_TYPE_BADGE[holiday.type];
      const isActive = holiday.is_active ?? true;
      const rulesSummary = isActive
        ? `${holiday.attendance_required ? "Attendance required" : "Exempt"} · ${
            holiday.counts_toward_hours
              ? "OJT hours credited"
              : "OJT hours excluded"
          }`
        : "Disabled · Regular working day";
      const tooltip = `${holiday.name} — ${typeMeta.label} (${isActive ? "Confirmed" : "Disabled"}) · ${rulesSummary}`;

      if (info.view.type === "listMonth") {
        return (
          <div
            title={tooltip}
            className="flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`font-medium text-[#172554] ${isActive ? "" : "line-through opacity-70"}`}
              >
                {holiday.name}
              </span>
              <Badge className={typeMeta.className}>
                {typeMeta.shortLabel}
              </Badge>
              {!isActive && (
                <Badge className="bg-slate-200 text-slate-700 hover:bg-slate-200">
                  Disabled
                </Badge>
              )}
            </div>
            <span className="text-[11px] text-[#64748B]">{rulesSummary}</span>
          </div>
        );
      }

      return (
        <div
          title={tooltip}
          className="flex min-w-0 items-center gap-1 px-1.5 py-px text-[11px] leading-tight text-[#172554]"
        >
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{
              backgroundColor: isActive ? typeMeta.calendarColor : "#94A3B8",
            }}
          />
          <span
            className={`truncate font-medium ${isActive ? "" : "line-through text-slate-500"}`}
          >
            {holiday.name}
          </span>
        </div>
      );
    }

    if (props?.kind === "candidate") {
      const { candidate } = props;
      const typeMeta = HOLIDAY_TYPE_BADGE[candidate.suggested_type];
      const tooltip = `${candidate.name} — ${typeMeta.label} (Pending confirmation)`;

      if (info.view.type === "listMonth") {
        return (
          <div
            title={tooltip}
            className="flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-medium text-[#172554]">
                {candidate.name}
              </span>
              <Badge className={typeMeta.className}>
                {typeMeta.shortLabel}
              </Badge>
              <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">
                Pending
              </Badge>
            </div>
            <span className="text-[11px] text-[#92400E]">
              Awaiting admin confirmation
            </span>
          </div>
        );
      }

      return (
        <div
          title={tooltip}
          className="flex min-w-0 items-center gap-1 px-1.5 py-px text-[11px] leading-tight text-[#92400E]"
        >
          <span className="h-1.5 w-1.5 shrink-0 rounded-full border-[1.5px] border-amber-600 bg-amber-50" />
          <span className="truncate font-medium">{candidate.name}</span>
          <span className="ml-auto shrink-0 text-[9px] font-medium uppercase tracking-tight opacity-75">
            Pending
          </span>
        </div>
      );
    }

    if (props?.kind === "reference") {
      const { reference } = props;
      const typeMeta = HOLIDAY_TYPE_BADGE[reference.type];
      const tooltip = `${reference.name} — ${typeMeta.label} (PH reference · click to add)`;

      if (info.view.type === "listMonth") {
        return (
          <div
            title={tooltip}
            className="flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-medium text-[#172554]">
                {reference.name}
              </span>
              <Badge className={typeMeta.className}>
                {typeMeta.shortLabel}
              </Badge>
              <Badge className="bg-slate-100 text-slate-700 hover:bg-slate-100">
                Reference
              </Badge>
            </div>
            <span className="text-[11px] text-[#64748B]">
              Click to add to official calendar
            </span>
          </div>
        );
      }

      return (
        <div
          title={tooltip}
          className="flex min-w-0 items-center gap-1 px-1.5 py-px text-[11px] leading-tight text-[#334155]"
        >
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full border-[1.5px] bg-white"
            style={{ borderColor: typeMeta.calendarColor }}
          />
          <span className="truncate font-medium">{reference.name}</span>
          <span className="ml-auto shrink-0 text-[9px] font-medium uppercase tracking-tight text-[#64748B]">
            Ref
          </span>
        </div>
      );
    }

    return <div className="truncate px-1 font-medium">{info.event.title}</div>;
  };

  /* Route calendar event clicks to edit holiday, confirm candidate, or prefill add dialog */
  const handleCalendarEventClick: NonNullable<
    EventCalendarProps["eventClick"]
  > = (arg) => {
    const props = arg.event.extendedProps as HolidayEventProps | undefined;

    if (props?.kind === "holiday") {
      onEditHoliday(props.holiday);
    } else if (props?.kind === "candidate") {
      onEditCandidate(props.candidate);
    } else if (props?.kind === "reference") {
      onAddReferenceHoliday(props.reference);
    }
  };

  const handleCalendarDateClick: NonNullable<
    EventCalendarProps["dateClick"]
  > = (arg) => {
    onDateClick(arg.dateStr);
  };

  /* Render a compact holiday card with date badge container inside the section below the calendar */
  const renderUpcomingHolidayCard = (
    item: MonthHolidayItem,
    isPast: boolean,
  ) => {
    const typeMeta = HOLIDAY_TYPE_BADGE[item.type];
    const countdown = isPast ? null : formatCountdownLabel(todayIso, item.date);

    return (
      <button
        key={item.key}
        type="button"
        title={`${item.name} (${item.monthShort} ${item.dayNumber})`}
        onClick={item.onClick}
        className={`group flex w-full cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#003DA5]/30 disabled:cursor-not-allowed ${
          isPast
            ? "border-slate-200/80 bg-slate-50/70 opacity-75 hover:bg-slate-100/80"
            : "border-slate-200 bg-white hover:border-[#003DA5]/40 hover:bg-[#F8FAFC]"
        }`}
      >
        <div
          className="flex w-13 shrink-0 flex-col items-center justify-center rounded-md border py-1.5 text-center"
          style={{
            borderColor: `${typeMeta.calendarColor}38`,
            backgroundColor: `${typeMeta.calendarColor}12`,
          }}
        >
          <span className="text-[10px] font-semibold uppercase leading-none text-[#475569]">
            {item.monthShort}
          </span>
          <span className="mt-0.5 text-sm font-bold leading-none tabular-nums text-[#172554]">
            {item.dayNumber}
          </span>
          <span className="mt-0.5 text-[10px] font-medium uppercase leading-none text-[#64748B]">
            {item.weekday}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`truncate text-sm font-semibold leading-snug text-[#172554] ${
                item.status === "disabled" ? "line-through opacity-70" : ""
              }`}
            >
              {item.name}
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#003DA5]" />
          </div>

          <div className="mt-1 flex items-center gap-2 text-xs">
            <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-[#475569]">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: typeMeta.calendarColor }}
              />
              <span className="truncate">{typeMeta.shortLabel}</span>
            </span>
            <span
              className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium leading-none ${
                item.status === "confirmed"
                  ? "bg-emerald-50 text-emerald-700"
                  : item.status === "disabled"
                    ? "bg-slate-200 text-slate-700"
                    : item.status === "pending"
                      ? "bg-amber-100 text-amber-800"
                      : "bg-slate-100 text-slate-600"
              }`}
            >
              {item.status === "confirmed"
                ? "Confirmed"
                : item.status === "disabled"
                  ? "Disabled"
                  : item.status === "pending"
                    ? "Pending"
                    : "Ref"}
            </span>
            {countdown && (
              <span className="ml-auto shrink-0 text-xs font-semibold tabular-nums text-[#003DA5]">
                {countdown}
              </span>
            )}
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-3">
      {/* Main Compact Bordered Interactive Holiday Calendar */}
      <div className="min-w-0 overflow-hidden rounded-xl border border-slate-300 bg-white shadow-xs">
        <EventCalendar
          className="w-full"
          borderless
          availableViews={CALENDAR_VIEWS}
          initialDate={`${selectedYear}-${String(selectedMonth + 1).padStart(2, "0")}-01`}
          height="auto"
          aspectRatio={2.05}
          fixedWeekCount={false}
          dayMaxEvents={false}
          dayHeaderRowClass="border-b border-slate-200 bg-[#F8FAFC]"
          dayRowClass="border-b border-slate-200"
          views={{
            dayGrid: {
              dayHeaderClass:
                "border-e border-slate-200 last:border-e-0 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#64748B]",
              dayCellClass:
                "border-e border-b border-slate-200 last:border-e-0",
            },
          }}
          events={calendarEvents}
          eventContent={renderEventContent}
          eventClick={handleCalendarEventClick}
          dateClick={handleCalendarDateClick}
          datesSet={(arg) => {
            const viewYear = arg.view.currentStart.getFullYear();
            const viewMonth = arg.view.currentStart.getMonth();
            if (arg.view.type === "multiMonthYear") {
              if (viewYear !== selectedYear) {
                onDatesChange(viewYear, selectedMonth);
              }
              return;
            }

            if (viewYear !== selectedYear || viewMonth !== selectedMonth) {
              onDatesChange(viewYear, viewMonth);
            }
          }}
        />

        {/* Dynamic 1-Line Key Showing Only Active Types/States in the Viewed Month */}
        {hasLegendItems && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-[11px] text-[#64748B]">
            {monthLegend.types.map((type) => (
              <span key={type} className="flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{
                    backgroundColor: HOLIDAY_TYPE_BADGE[type].calendarColor,
                  }}
                />
                {HOLIDAY_TYPE_BADGE[type].shortLabel}
              </span>
            ))}
            {monthLegend.hasPending && (
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full border border-dashed border-amber-600 bg-amber-100" />
                Pending
              </span>
            )}
            {monthLegend.hasReference && (
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full border border-dashed border-slate-500 bg-white" />
                Reference
              </span>
            )}
          </div>
        )}
      </div>

      {/* Upcoming Holidays Section Below Calendar */}
      <aside
        aria-label={`Upcoming holidays in ${viewedMonthLabel}`}
        className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-xs"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-[#F8FAFC] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-[#172554]">
              <CalendarDays className="h-4 w-4 shrink-0 text-[#003DA5]" />
              Upcoming Holidays
            </h2>
            <span className="text-xs text-[#64748B]">
              {viewedMonthLabel}
            </span>
          </div>
          <Badge className="h-5 min-w-5 bg-[#E8F0FF] px-2 text-xs font-semibold text-[#003DA5] hover:bg-[#E8F0FF]">
            {upcomingInMonth.length}
          </Badge>
        </div>

        <div className="space-y-3 p-3">
          {upcomingInMonth.length === 0 ? (
            <p className="py-3 text-center text-xs text-[#64748B]">
              No upcoming holidays in {viewedMonthLabel}.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {upcomingInMonth.map((item) =>
                renderUpcomingHolidayCard(item, false),
              )}
            </div>
          )}

          {pastInMonth.length > 0 && (
            <div className="space-y-2 border-t border-slate-200 pt-3">
              <p className="px-0.5 text-[11px] font-medium uppercase tracking-wide text-[#64748B]">
                Earlier in {MONTH_NAMES[selectedMonth]}
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {pastInMonth.map((item) =>
                  renderUpcomingHolidayCard(item, true),
                )}
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
