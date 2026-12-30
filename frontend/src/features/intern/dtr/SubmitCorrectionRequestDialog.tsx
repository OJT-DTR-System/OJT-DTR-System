import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Calendar, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { toast } from "@/components/ui/toast";
import { attendanceApi } from "@/lib/api/endpoints/attendance";
import { ApiError } from "@/lib/api/errors";
import {
  formatManilaDate,
  formatManilaWeekday,
  getManilaTodayIso,
} from "@/lib/date/manila";
import { shakeInvalidFields } from "@/lib/formShake";
import type {
  AttendanceCorrectionRequest,
  AttendanceSessionType,
  CorrectionRequestType,
  DtrRecord,
  DtrScanSlot,
} from "@/types/attendance";
import type { AttendanceArrangementType } from "@/types/schedule";

export interface CorrectionRequestPrefill {
  workDate: string;
  scanType?: AttendanceSessionType;
  currentTimeDisplay?: string | null;
  hasExistingScan?: boolean;
  record?: DtrRecord;
}

interface SubmitCorrectionRequestDialogProps {
  open: boolean;
  prefill?: CorrectionRequestPrefill | null;
  pendingSlots?: Set<string>;
  onClose: () => void;
  onSubmitted: (created?: AttendanceCorrectionRequest) => void;
}

const SESSION_OPTIONS: Array<{
  value: AttendanceSessionType;
  label: string;
  shortLabel: string;
  period: "am" | "pm";
  defaultTime: string;
}> = [
  {
    value: "morning_in",
    label: "Morning Time-In",
    shortLabel: "AM In",
    period: "am",
    defaultTime: "08:00",
  },
  {
    value: "morning_out",
    label: "Morning Time-Out",
    shortLabel: "AM Out",
    period: "am",
    defaultTime: "12:00",
  },
  {
    value: "afternoon_in",
    label: "Afternoon Time-In",
    shortLabel: "PM In",
    period: "pm",
    defaultTime: "13:00",
  },
  {
    value: "afternoon_out",
    label: "Afternoon Time-Out",
    shortLabel: "PM Out",
    period: "pm",
    defaultTime: "18:00",
  },
];

const QUICK_REASONS = [
  "Missed scan",
  "Accidental double scan",
  "Scanner error",
  "Forgot QR code",
] as const;

/* Check whether a session is excluded by a half-day arrangement */
function isSessionExcluded(
  arrangement: AttendanceArrangementType,
  period: "am" | "pm",
): boolean {
  return (
    (arrangement === "morning_only" && period === "pm") ||
    (arrangement === "afternoon_only" && period === "am")
  );
}

/* Convert a DtrScanSlot timestamp or 12-hour label into 24-hour HH:mm for <input type="time"> */
function formatSlotTimeTo24h(
  slot: DtrScanSlot | null,
  fallback: string,
): string {
  if (!slot) return fallback;

  if (slot.recorded_at) {
    const parsed = new Date(slot.recorded_at);
    if (!Number.isNaN(parsed.getTime())) {
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Manila",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).formatToParts(parsed);
      const rawHour = parts.find((p) => p.type === "hour")?.value ?? "00";
      const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
      const hour = rawHour === "24" ? "00" : rawHour;
      return `${hour}:${minute}`;
    }
  }

  const match = slot.recorded_time?.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (match) {
    let hours = Number(match[1]);
    const minutes = match[2];
    const meridiem = match[3].toUpperCase();
    if (meridiem === "AM" && hours === 12) hours = 0;
    if (meridiem === "PM" && hours < 12) hours += 12;
    return `${String(hours).padStart(2, "0")}:${minutes}`;
  }

  return fallback;
}

/* Pick the best default session when opening from a DTR row (first missing non-excluded non-pending slot) */
function pickDefaultSessionForRecord(
  record: DtrRecord,
  pendingSlots?: Set<string>,
): AttendanceSessionType {
  const selectable = SESSION_OPTIONS.filter(
    (opt) =>
      !isSessionExcluded(record.arrangement, opt.period) ||
      record[opt.value] !== null,
  );

  const firstMissing = selectable.find(
    (opt) =>
      record[opt.value] === null &&
      !pendingSlots?.has(`${record.work_date}:${opt.value}`),
  );
  if (firstMissing) return firstMissing.value;

  const firstNonPending = selectable.find(
    (opt) => !pendingSlots?.has(`${record.work_date}:${opt.value}`),
  );
  if (firstNonPending) return firstNonPending.value;

  return selectable[0]?.value ?? "afternoon_out";
}

export function SubmitCorrectionRequestDialog({
  open,
  prefill,
  pendingSlots,
  onClose,
  onSubmitted,
}: SubmitCorrectionRequestDialogProps) {
  const queryClient = useQueryClient();
  const todayIso = getManilaTodayIso();
  const [workDate, setWorkDate] = useState(todayIso);
  const [scanType, setScanType] =
    useState<AttendanceSessionType>("afternoon_out");
  const [requestType, setRequestType] =
    useState<CorrectionRequestType>("change");
  const [requestedTime, setRequestedTime] = useState("18:00");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const formRef = useRef<HTMLFormElement>(null);

  const clearFieldError = (field: string) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const lockedRecord = prefill?.record ?? null;
  const isRowLocked = lockedRecord !== null;

  useEffect(() => {
    if (!open) return;

    if (prefill?.record) {
      const record = prefill.record;
      const chosenSession =
        prefill.scanType ?? pickDefaultSessionForRecord(record, pendingSlots);
      const slot = record[chosenSession];
      const option = SESSION_OPTIONS.find(
        (item) => item.value === chosenSession,
      );
      const fallbackTime = option?.defaultTime ?? "18:00";

      setWorkDate(record.work_date);
      setScanType(chosenSession);
      setRequestType(slot !== null ? "change" : "add");
      setRequestedTime(formatSlotTimeTo24h(slot, fallbackTime));
    } else if (prefill) {
      const chosenSession = prefill.scanType ?? "afternoon_out";
      const option = SESSION_OPTIONS.find(
        (item) => item.value === chosenSession,
      );
      setWorkDate(prefill.workDate);
      setScanType(chosenSession);
      setRequestType(prefill.hasExistingScan ? "change" : "add");
      setRequestedTime(option?.defaultTime ?? "18:00");
    } else {
      setWorkDate(todayIso);
      setScanType("afternoon_out");
      setRequestType("change");
      setRequestedTime("18:00");
    }

    setReason("");
    setError(null);
    setFieldErrors({});
  }, [open, prefill, pendingSlots, todayIso]);

  const submitMutation = useMutation({
    mutationFn: () =>
      attendanceApi.submitCorrectionRequest({
        work_date: workDate,
        scan_type: scanType,
        request_type: requestType,
        requested_time: requestType === "void" ? null : requestedTime,
        reason: reason.trim(),
      }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({
        queryKey: ["intern", "me", "correction-requests"],
      });
      setReason("");
      setError(null);
      toast.success({
        title: "Correction request submitted",
        description: created.reference_number
          ? `Reference ${created.reference_number} is pending admin review.`
          : "Your request is pending admin review.",
      });
      onSubmitted(created);
      onClose();
    },
    onError: (err) => {
      const message =
        err instanceof ApiError
          ? (err.errors ? Object.values(err.errors)[0]?.[0] : undefined) ||
            err.message
          : "Unable to submit correction request. Please try again.";
      setError(message);
      toast.error({ title: "Submission failed", description: message });
    },
  });

  if (!open) {
    return null;
  }

  const selectedSlot = lockedRecord ? lockedRecord[scanType] : null;
  const currentTimeDisplay = lockedRecord
    ? (selectedSlot?.recorded_time ?? null)
    : (prefill?.currentTimeDisplay ?? null);

  function handleSessionChange(nextSession: AttendanceSessionType) {
    setScanType(nextSession);
    clearFieldError("requestedTime");
    const option = SESSION_OPTIONS.find((item) => item.value === nextSession);
    const fallbackTime = option?.defaultTime ?? "18:00";

    if (lockedRecord) {
      const nextSlot = lockedRecord[nextSession];
      setRequestType(nextSlot !== null ? "change" : "add");
      setRequestedTime(formatSlotTimeTo24h(nextSlot, fallbackTime));
    } else {
      setRequestedTime(fallbackTime);
    }
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const nextErrors: Record<string, string> = {};
    if (!workDate) {
      nextErrors.workDate = "Please select the attendance date.";
    }
    if (requestType !== "void" && !requestedTime) {
      nextErrors.requestedTime = "Please enter the requested time.";
    }
    if (reason.trim().length < 5) {
      nextErrors.reason = "Please provide a clear reason (at least 5 characters).";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      shakeInvalidFields(formRef.current, { focusFirst: true });
      return;
    }

    setFieldErrors({});
    submitMutation.mutate();
  }

  const weekdayLabel = formatManilaWeekday(workDate);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="submit-correction-request-title"
    >
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-lg">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="submit-correction-request-title"
              className="text-base font-semibold text-foreground"
            >
              Request Attendance Correction
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Submit a missed, wrong, or accidental scan for Admin review.
              Official DTR updates only after approval.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close correction request dialog"
            className="cursor-pointer rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <form ref={formRef} onSubmit={handleSubmit} className="mt-4 space-y-3.5" noValidate>
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {error}
            </div>
          )}

          {/* Row-locked mode: read-only date pill + 4-slot picker with auto-inferred action */}
          {isRowLocked ? (
            <>
              <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <Calendar
                    className="size-3.5 text-primary"
                    aria-hidden="true"
                  />
                  <span className="tabular-nums">
                    {formatManilaDate(workDate)}
                  </span>
                  {weekdayLabel && (
                    <span className="font-normal text-muted-foreground">
                      ({weekdayLabel})
                    </span>
                  )}
                </span>
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                  {requestType === "void"
                    ? "Remove / Void"
                    : requestType === "add"
                      ? "Add Missing"
                      : "Change Time"}
                </span>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-foreground">
                  Select Session to Correct
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {SESSION_OPTIONS.map((option) => {
                    const slot = lockedRecord[option.value];
                    const excluded =
                      isSessionExcluded(
                        lockedRecord.arrangement,
                        option.period,
                      ) && slot === null;
                    const isPending =
                      pendingSlots?.has(`${workDate}:${option.value}`) ?? false;
                    const isSelected = scanType === option.value;

                    return (
                      <button
                        key={option.value}
                        type="button"
                        disabled={excluded}
                        onClick={() => handleSessionChange(option.value)}
                        aria-pressed={isSelected}
                        className={`flex flex-col items-start rounded-lg border px-2.5 py-2 text-left transition-colors ${
                          excluded
                            ? "cursor-not-allowed border-border/60 bg-muted/30 text-muted-foreground opacity-60"
                            : isSelected
                              ? "cursor-pointer border-primary bg-primary/10 text-foreground"
                              : "cursor-pointer border-border bg-background text-foreground hover:border-primary/40 hover:bg-muted/30"
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="text-[11px] font-medium text-muted-foreground">
                            {option.shortLabel}
                          </span>
                          {isPending && (
                            <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-amber-800">
                              Pending
                            </span>
                          )}
                        </div>
                        <span className="mt-0.5 text-xs font-semibold tabular-nums">
                          {excluded
                            ? "N/A"
                            : slot
                              ? slot.recorded_time
                              : "Missing"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {requestType !== "void" ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="corr-req-time"
                      className="block text-xs font-medium text-foreground"
                    >
                      Requested Time
                    </label>
                    {currentTimeDisplay && (
                      <span className="text-[11px] tabular-nums text-muted-foreground">
                        Current:{" "}
                        <span className="font-medium text-foreground">
                          {currentTimeDisplay}
                        </span>
                      </span>
                    )}
                  </div>
                  <input
                    id="corr-req-time"
                    type="time"
                    aria-invalid={Boolean(fieldErrors.requestedTime)}
                    aria-describedby={
                      fieldErrors.requestedTime
                        ? "corr-req-time-error"
                        : undefined
                    }
                    value={requestedTime}
                    onChange={(event) => {
                      setRequestedTime(event.target.value);
                      clearFieldError("requestedTime");
                    }}
                    className="w-full cursor-pointer rounded-lg border border-border bg-background px-3 py-2 text-sm tabular-nums text-foreground transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15"
                  />
                  <FieldError
                    id="corr-req-time-error"
                    message={fieldErrors.requestedTime}
                  />
                </div>
              ) : (
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  Requesting to{" "}
                  <span className="font-semibold">remove / void</span> the
                  recorded scan (
                  <span className="font-semibold tabular-nums">
                    {currentTimeDisplay}
                  </span>
                  ).
                </div>
              )}

              {selectedSlot !== null && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setRequestType((prev) =>
                        prev === "void" ? "change" : "void",
                      );
                      clearFieldError("requestedTime");
                    }}
                    className="cursor-pointer text-[11px] font-medium text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground"
                  >
                    {requestType === "void"
                      ? "Change time instead"
                      : "Need to remove / void this scan instead?"}
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              {currentTimeDisplay && (
                <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                  Currently recorded:{" "}
                  <span className="font-semibold tabular-nums text-foreground">
                    {currentTimeDisplay}
                  </span>
                </div>
              )}

              {/* Fallback action type selector when opened without a DTR row */}
              <div className="space-y-1">
                <span className="block text-xs font-medium text-foreground">
                  Action
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { value: "add", label: "Add Missing" },
                      { value: "change", label: "Change Time" },
                      { value: "void", label: "Remove / Void" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => {
                        setRequestType(item.value);
                        clearFieldError("requestedTime");
                      }}
                      className={`cursor-pointer rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
                        requestType === item.value
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="corr-req-date"
                  className="block text-xs font-medium text-foreground"
                >
                  Attendance Date
                </label>
                <input
                  id="corr-req-date"
                  type="date"
                  max={todayIso}
                  aria-invalid={Boolean(fieldErrors.workDate)}
                  aria-describedby={
                    fieldErrors.workDate ? "corr-req-date-error" : undefined
                  }
                  value={workDate}
                  onChange={(event) => {
                    setWorkDate(event.target.value);
                    clearFieldError("workDate");
                  }}
                  className="w-full cursor-pointer rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15"
                />
                <FieldError
                  id="corr-req-date-error"
                  message={fieldErrors.workDate}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="corr-req-session"
                    className="block text-xs font-medium text-foreground"
                  >
                    Session
                  </label>
                  <select
                    id="corr-req-session"
                    value={scanType}
                    onChange={(event) =>
                      handleSessionChange(
                        event.target.value as AttendanceSessionType,
                      )
                    }
                    className="w-full cursor-pointer rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
                  >
                    {SESSION_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                {requestType !== "void" && (
                  <div className="space-y-1">
                    <label
                      htmlFor="corr-req-time"
                      className="block text-xs font-medium text-foreground"
                    >
                      Requested Time
                    </label>
                    <input
                      id="corr-req-time"
                      type="time"
                      aria-invalid={Boolean(fieldErrors.requestedTime)}
                      aria-describedby={
                        fieldErrors.requestedTime
                          ? "corr-req-time-error"
                          : undefined
                      }
                      value={requestedTime}
                      onChange={(event) => {
                        setRequestedTime(event.target.value);
                        clearFieldError("requestedTime");
                      }}
                      className="w-full cursor-pointer rounded-lg border border-border bg-background px-3 py-2 text-sm tabular-nums text-foreground transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15"
                    />
                    <FieldError
                      id="corr-req-time-error"
                      message={fieldErrors.requestedTime}
                    />
                  </div>
                )}
              </div>
            </>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="corr-req-reason"
              className="block text-xs font-medium text-foreground"
            >
              Reason / Explanation
            </label>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_REASONS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => {
                    setReason(chip);
                    clearFieldError("reason");
                  }}
                  className="cursor-pointer rounded-full border border-border bg-muted/50 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                >
                  {chip}
                </button>
              ))}
            </div>
            <textarea
              id="corr-req-reason"
              rows={3}
              maxLength={500}
              aria-invalid={Boolean(fieldErrors.reason)}
              aria-describedby={
                fieldErrors.reason ? "corr-req-reason-error" : undefined
              }
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                clearFieldError("reason");
              }}
              placeholder="Explain what happened..."
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15"
            />
            <FieldError
              id="corr-req-reason-error"
              message={fieldErrors.reason}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={submitMutation.isPending}
              className="cursor-pointer disabled:cursor-not-allowed"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submitMutation.isPending}
              className="cursor-pointer disabled:cursor-not-allowed"
            >
              {submitMutation.isPending ? "Submitting..." : "Submit Request"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
