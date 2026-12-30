import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarRange, X } from "lucide-react";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { arrangementsApi } from "@/lib/api/endpoints/arrangements";
import { internsApi } from "@/lib/api/endpoints/interns";
import { ApiError } from "@/lib/api/errors";
import { shakeInvalidFields } from "@/lib/formShake";
import type {
  AttendanceArrangementType,
  CreateArrangementPayload,
} from "@/types/schedule";

interface ArrangementDialogProps {
  open: boolean;
  onClose: () => void;
  onSaved: (count: number) => void;
}

type TargetMode = "intern" | "school";

const DUTY_SESSION_OPTIONS: Array<{
  value: AttendanceArrangementType;
  label: string;
  description: string;
}> = [
  {
    value: "full_day",
    label: "Full Day",
    description: "Regular full day (morning and afternoon)",
  },
  {
    value: "morning_only",
    label: "Morning Only",
    description: "Morning duty only — afternoon is excused",
  },
  {
    value: "afternoon_only",
    label: "Afternoon Only",
    description: "Afternoon duty only — morning is excused",
  },
];

function getTodayManilaDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function ArrangementDialog({
  open,
  onClose,
  onSaved,
}: ArrangementDialogProps) {
  const queryClient = useQueryClient();
  const [targetMode, setTargetMode] = useState<TargetMode>("intern");
  const [internProfileId, setInternProfileId] = useState("");
  const [selectedSchool, setSelectedSchool] = useState("");
  const [startDate, setStartDate] = useState(getTodayManilaDate);
  const [endDate, setEndDate] = useState("");
  const [arrangement, setArrangement] =
    useState<AttendanceArrangementType>("morning_only");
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

  const internsQuery = useQuery({
    queryKey: ["admin", "interns", "active-options"],
    queryFn: () => internsApi.list({ account_status: "active", per_page: 100 }),
    enabled: open,
  });

  const interns = useMemo(
    () =>
      (internsQuery.data?.data ?? []).filter(
        (user) => user.intern_profile !== null,
      ),
    [internsQuery.data?.data],
  );

  /* Group active interns by school so admins can apply a half-day schedule to an entire school */
  const schoolOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const user of interns) {
      const school = user.intern_profile?.school?.trim();
      if (!school) continue;
      counts.set(school, (counts.get(school) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [interns]);

  const mutation = useMutation({
    mutationFn: (payload: CreateArrangementPayload) =>
      arrangementsApi.set(payload),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({
        queryKey: ["admin", "arrangements"],
      });
      setError(null);
      setFieldErrors({});
      setReason("");
      setEndDate("");
      onSaved(saved.length);
      onClose();
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const firstFieldError = Object.values(err.errors ?? {})[0]?.[0];
        setError(firstFieldError ?? err.message);
        return;
      }
      setError("Failed to save duty schedule.");
    },
  });

  if (!open) return null;

  const handleClose = () => {
    setError(null);
    setFieldErrors({});
    onClose();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const nextErrors: Record<string, string> = {};
    if (targetMode === "intern" && !internProfileId) {
      nextErrors.intern = "Select an intern.";
    }
    if (targetMode === "school" && !selectedSchool) {
      nextErrors.school = "Select a school.";
    }
    if (!startDate) {
      nextErrors.startDate = "Select a start date.";
    }
    if (endDate && startDate && endDate < startDate) {
      nextErrors.endDate = "End date cannot be earlier than start date.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      shakeInvalidFields(formRef.current, { focusFirst: true });
      return;
    }

    setFieldErrors({});
    mutation.mutate({
      ...(targetMode === "intern"
        ? { intern_profile_id: Number(internProfileId) }
        : { school: selectedSchool }),
      start_date: startDate,
      end_date: endDate.trim() || null,
      arrangement,
      reason: reason.trim() || null,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="arrangement-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
    >
      {/* Compact landscape dialog for desktop screens */}
      <div className="w-full max-w-3xl rounded-xl border border-border bg-card shadow-xl">
        <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <CalendarRange className="size-4 shrink-0 text-primary" />
            <div>
              <h2
                id="arrangement-dialog-title"
                className="text-sm font-semibold text-foreground"
              >
                Set Half-Day / Special Duty
              </h2>
              <p className="text-xs text-muted-foreground">
                Assign a full day or half-day duty session for one intern or an
                entire school.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="cursor-pointer rounded-md p-1 text-muted-foreground hover:bg-muted"
            aria-label="Close dialog"
          >
            <X className="size-4" />
          </button>
        </div>

        <form ref={formRef} onSubmit={handleSubmit} noValidate>
          <div className="space-y-3 px-5 py-4">
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                {error}
              </div>
            )}

            <div className="grid gap-5 md:grid-cols-12">
              {/* Left column: target scope, date range, and reason */}
              <div className="space-y-3 md:col-span-7">
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground">
                      Apply To
                    </span>
                    <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setTargetMode("intern");
                          setError(null);
                          clearFieldError("school");
                        }}
                        className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                          targetMode === "intern"
                            ? "bg-card text-primary shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        One Intern
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTargetMode("school");
                          setError(null);
                          clearFieldError("intern");
                        }}
                        className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                          targetMode === "school"
                            ? "bg-card text-primary shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        By School
                      </button>
                    </div>
                  </div>

                  {targetMode === "intern" ? (
                    <>
                      <select
                        id="arrangement-intern"
                        aria-label="Intern"
                        aria-invalid={Boolean(fieldErrors.intern)}
                        aria-describedby={
                          fieldErrors.intern
                            ? "arrangement-intern-error"
                            : undefined
                        }
                        value={internProfileId}
                        onChange={(e) => {
                          setInternProfileId(e.target.value);
                          clearFieldError("intern");
                        }}
                        className="w-full cursor-pointer rounded-lg border border-border bg-background px-3 py-1.5 text-sm transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15"
                      >
                        <option value="">Select an active intern...</option>
                        {interns.map((user) => (
                          <option
                            key={user.intern_profile!.id}
                            value={user.intern_profile!.id}
                          >
                            {user.name}
                            {user.intern_profile?.intern_code
                              ? ` (${user.intern_profile.intern_code})`
                              : ""}
                          </option>
                        ))}
                      </select>
                      <FieldError
                        id="arrangement-intern-error"
                        message={fieldErrors.intern}
                      />
                    </>
                  ) : (
                    <>
                      <select
                        id="arrangement-school"
                        aria-label="School"
                        aria-invalid={Boolean(fieldErrors.school)}
                        aria-describedby={
                          fieldErrors.school
                            ? "arrangement-school-error"
                            : undefined
                        }
                        value={selectedSchool}
                        onChange={(e) => {
                          setSelectedSchool(e.target.value);
                          clearFieldError("school");
                        }}
                        className="w-full cursor-pointer rounded-lg border border-border bg-background px-3 py-1.5 text-sm transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15"
                      >
                        <option value="">Select a school...</option>
                        {schoolOptions.map((school) => (
                          <option key={school.name} value={school.name}>
                            {school.name} ({school.count}{" "}
                            {school.count === 1 ? "intern" : "interns"})
                          </option>
                        ))}
                      </select>
                      <FieldError
                        id="arrangement-school-error"
                        message={fieldErrors.school}
                      />
                    </>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="arrangement-start-date"
                      className="mb-1 block text-xs font-medium text-foreground"
                    >
                      Start Date
                    </label>
                    <input
                      id="arrangement-start-date"
                      type="date"
                      aria-invalid={Boolean(fieldErrors.startDate)}
                      aria-describedby={
                        fieldErrors.startDate
                          ? "arrangement-start-date-error"
                          : undefined
                      }
                      value={startDate}
                      onChange={(e) => {
                        setStartDate(e.target.value);
                        clearFieldError("startDate");
                        clearFieldError("endDate");
                      }}
                      className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15"
                    />
                    <FieldError
                      id="arrangement-start-date-error"
                      message={fieldErrors.startDate}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="arrangement-end-date"
                      className="mb-1 block text-xs font-medium text-foreground"
                    >
                      End Date (Optional)
                    </label>
                    <input
                      id="arrangement-end-date"
                      type="date"
                      min={startDate}
                      aria-invalid={Boolean(fieldErrors.endDate)}
                      aria-describedby={
                        fieldErrors.endDate
                          ? "arrangement-end-date-error"
                          : undefined
                      }
                      value={endDate}
                      onChange={(e) => {
                        setEndDate(e.target.value);
                        clearFieldError("endDate");
                      }}
                      className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15"
                    />
                    <FieldError
                      id="arrangement-end-date-error"
                      message={fieldErrors.endDate}
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="arrangement-reason"
                    className="mb-1 block text-xs font-medium text-foreground"
                  >
                    Reason (Optional)
                  </label>
                  <textarea
                    id="arrangement-reason"
                    rows={2}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="e.g., School seminar, exam week, or medical checkup"
                    className="w-full resize-none rounded-lg border border-border bg-background px-3 py-1.5 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              {/* Right column: compact duty session selector */}
              <div className="flex flex-col md:col-span-5">
                <span className="mb-1.5 block text-xs font-medium text-foreground">
                  Duty Session
                </span>
                <div className="grid flex-1 gap-2">
                  {DUTY_SESSION_OPTIONS.map((option) => {
                    const selected = arrangement === option.value;
                    return (
                      <label
                        key={option.value}
                        className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 transition-colors ${
                          selected
                            ? "border-primary bg-primary/5"
                            : "border-border bg-background hover:bg-muted/40"
                        }`}
                      >
                        <input
                          type="radio"
                          name="arrangement"
                          value={option.value}
                          checked={selected}
                          onChange={() => setArrangement(option.value)}
                          className="mt-0.5 cursor-pointer accent-primary"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-foreground">
                            {option.label}
                          </div>
                          <div className="text-[11px] leading-snug text-muted-foreground">
                            {option.description}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleClose}
              className="cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={mutation.isPending}
              className="cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed"
            >
              {mutation.isPending ? "Saving..." : "Save Duty Schedule"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
