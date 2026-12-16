import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  IdCard,
  Loader2,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useParams } from "react-router-dom";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { EmptyState } from "@/components/common/EmptyState";
import { StatusBadge } from "@/components/common/StatusBadge";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import {
  editInternSchema,
  type EditInternFormInput,
  type EditInternFormValues,
} from "@/features/admin/interns/schemas";
import { internsApi } from "@/lib/api/endpoints/interns";
import { ApiError } from "@/lib/api/errors";
import { formatManilaDate, formatManilaDateTime } from "@/lib/date/manila";
import { cn } from "@/lib/utils";
import type { User } from "@/types/auth";
import type { UpdateInternPayload } from "@/types/intern";

const FIELD_CLASS =
  "h-9 w-full rounded-lg border border-input bg-card px-3 text-[13px] text-foreground placeholder:text-muted-foreground/70 transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-60";

const FIELD_ERROR_CLASS =
  "border-destructive focus:border-destructive focus:ring-destructive/15";

function toFormDefaults(intern: User): EditInternFormInput {
  const profile = intern.intern_profile;
  return {
    first_name: profile?.first_name ?? "",
    middle_name: profile?.middle_name ?? "",
    last_name: profile?.last_name ?? "",
    school: profile?.school ?? "",
    course: profile?.course ?? "",
    contact_number: profile?.contact_number ?? "",
    required_hours: profile ? Math.round(profile.required_hours) : 480,
    start_date: profile?.start_date ?? "",
    expected_end_date: profile?.expected_end_date ?? "",
    reason: "",
  };
}

export function InternDetailPage() {
  const { id } = useParams<{ id: string }>();
  const internId = Number(id);
  const isValidId = Number.isInteger(internId) && internId > 0;
  const queryClient = useQueryClient();

  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusDialogMode, setStatusDialogMode] = useState<
    "disable" | "enable" | null
  >(null);
  const [statusReason, setStatusReason] = useState("");
  const [statusError, setStatusError] = useState<string | null>(null);

  const internQuery = useQuery({
    queryKey: ["admin", "interns", internId],
    queryFn: () => internsApi.get(internId),
    enabled: isValidId,
  });

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty },
  } = useForm<EditInternFormInput, unknown, EditInternFormValues>({
    resolver: zodResolver(editInternSchema),
  });

  useEffect(() => {
    if (internQuery.data) {
      reset(toFormDefaults(internQuery.data));
    }
  }, [internQuery.data, reset]);

  const updateMutation = useMutation({
    mutationFn: (payload: UpdateInternPayload) =>
      internsApi.update(internId, payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(["admin", "interns", internId], updated);
      void queryClient.invalidateQueries({ queryKey: ["admin", "interns"] });
      reset(toFormDefaults(updated));
      setFormError(null);
      setNotice("Intern profile updated.");
    },
    onError: (err) => {
      if (err instanceof ApiError && err.errors) {
        for (const [field, messages] of Object.entries(err.errors)) {
          const message = messages[0];
          if (message) {
            setError(field as keyof EditInternFormInput, {
              type: "server",
              message,
            });
          }
        }
        setFormError(err.message);
      } else {
        setFormError(
          err instanceof ApiError
            ? err.message
            : "Failed to update intern profile.",
        );
      }
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({
      nextStatus,
      reason,
    }: {
      nextStatus: "active" | "disabled";
      reason?: string;
    }) =>
      internsApi.updateStatus(internId, {
        account_status: nextStatus,
        reason: reason || null,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(["admin", "interns", internId], updated);
      void queryClient.invalidateQueries({ queryKey: ["admin", "interns"] });
      setStatusDialogMode(null);
      setStatusReason("");
      setStatusError(null);
      setNotice(
        updated.account_status === "disabled"
          ? "Intern account has been deactivated."
          : "Intern account has been reactivated.",
      );
    },
    onError: (err) => {
      setStatusError(
        err instanceof ApiError
          ? err.message
          : "Failed to update account status.",
      );
    },
  });

  const onSubmit = (values: EditInternFormValues) => {
    setFormError(null);
    setNotice(null);
    updateMutation.mutate({
      first_name: values.first_name,
      middle_name: values.middle_name || null,
      last_name: values.last_name,
      school: values.school,
      course: values.course,
      contact_number: values.contact_number || null,
      required_hours: values.required_hours,
      start_date: values.start_date,
      expected_end_date: values.expected_end_date || null,
      reason: values.reason || null,
    });
  };

  if (!isValidId) {
    return (
      <div className="rounded-xl border border-border bg-card shadow-surface">
        <EmptyState
          icon={AlertCircle}
          tone="error"
          title="Invalid intern record"
          description="The requested intern ID is not valid."
          action={
            <Link
              to="/admin/interns"
              className="text-xs font-medium text-primary hover:underline"
            >
              Back to Interns
            </Link>
          }
        />
      </div>
    );
  }

  if (internQuery.isPending) {
    return (
      <div className="space-y-5">
        <div className="space-y-2.5">
          <div className="h-4 w-28 animate-pulse rounded bg-muted" />
          <div className="h-8 w-72 animate-pulse rounded bg-muted" />
          <div className="h-4 w-56 animate-pulse rounded bg-muted" />
        </div>
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="h-[460px] animate-pulse rounded-xl border border-border bg-card lg:col-span-2" />
          <div className="space-y-4">
            <div className="h-44 animate-pulse rounded-xl border border-border bg-card" />
            <div className="h-36 animate-pulse rounded-xl border border-border bg-card" />
          </div>
        </div>
      </div>
    );
  }

  if (internQuery.isError || !internQuery.data) {
    return (
      <div className="space-y-3">
        <Link
          to="/admin/interns"
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="size-3.5" />
          Back to Interns
        </Link>
        <div className="rounded-xl border border-border bg-card shadow-surface">
          <EmptyState
            icon={AlertCircle}
            tone="error"
            title="Unable to load intern record"
            description={
              internQuery.error instanceof ApiError
                ? internQuery.error.message
                : "The intern record could not be retrieved."
            }
            action={
              <Button
                variant="outline"
                size="sm"
                className="cursor-pointer"
                onClick={() => void internQuery.refetch()}
              >
                <RefreshCw className="size-3.5" />
                Try again
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  const intern = internQuery.data;
  const profile = intern.intern_profile;
  const isDisabled = intern.account_status === "disabled";
  const canManageAccess =
    intern.account_status === "active" || intern.account_status === "disabled";

  return (
    <div className="space-y-6">
      {/* Header & primary identity */}
      <div className="space-y-3">
        <Link
          to="/admin/interns"
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="size-3.5" />
          Back to Interns
        </Link>

        <PageHeader
          title={
            <span className="inline-flex flex-wrap items-center gap-2.5">
              <span>{intern.name}</span>
              {profile?.intern_code && (
                <span className="rounded-md border border-border bg-muted/60 px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-muted-foreground">
                  {profile.intern_code}
                </span>
              )}
            </span>
          }
          description={
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={intern.account_status} />
              {profile && <StatusBadge status={profile.ojt_status} />}
              <span
                aria-hidden="true"
                className="hidden text-border sm:inline"
              >
                |
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <Mail className="size-3.5 shrink-0" />
                {intern.email}
              </span>
            </div>
          }
          actions={
            canManageAccess ? (
              <Link
                to={`/admin/interns/${intern.id}/id-card`}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-medium text-foreground shadow-xs transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <IdCard className="size-3.5 text-primary" />
                ID Card & QR
              </Link>
            ) : null
          }
        />
      </div>

      {/* Feedback notice */}
      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/90 px-3.5 py-2 text-xs text-emerald-900"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-emerald-700 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3 lg:items-start">
        {/* Editable profile & OJT details form */}
        <form
          onSubmit={handleSubmit(onSubmit)}
          noValidate
          className="overflow-hidden rounded-xl border border-border bg-card shadow-surface lg:col-span-2"
        >
          <div className="border-b border-border px-5 py-4">
            <h2 className="text-sm font-semibold text-foreground">
              Profile & OJT Details
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Changes to profile fields and required hours are recorded in the
              audit log.
            </p>
          </div>

          <div className="divide-y divide-border/70 px-5">
            {formError && (
              <div className="py-4">
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2.5 text-xs text-destructive"
                >
                  <AlertCircle className="size-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              </div>
            )}

            {/* Personal information */}
            <fieldset className="space-y-3.5 py-5">
              <legend className="text-xs font-semibold text-foreground">
                Personal Information
              </legend>

              <div className="grid gap-3.5 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="first_name"
                    className="block text-xs font-medium text-foreground"
                  >
                    First name <span className="text-destructive">*</span>
                  </label>
                  <input
                    id="first_name"
                    type="text"
                    aria-invalid={Boolean(errors.first_name)}
                    aria-describedby={
                      errors.first_name ? "first_name-error" : undefined
                    }
                    {...register("first_name")}
                    className={cn(
                      FIELD_CLASS,
                      errors.first_name && FIELD_ERROR_CLASS,
                    )}
                  />
                  {errors.first_name && (
                    <p
                      id="first_name-error"
                      className="text-xs text-destructive"
                    >
                      {errors.first_name.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="middle_name"
                    className="block text-xs font-medium text-foreground"
                  >
                    Middle name{" "}
                    <span className="font-normal text-muted-foreground">
                      (optional)
                    </span>
                  </label>
                  <input
                    id="middle_name"
                    type="text"
                    {...register("middle_name")}
                    className={FIELD_CLASS}
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="last_name"
                    className="block text-xs font-medium text-foreground"
                  >
                    Last name <span className="text-destructive">*</span>
                  </label>
                  <input
                    id="last_name"
                    type="text"
                    aria-invalid={Boolean(errors.last_name)}
                    aria-describedby={
                      errors.last_name ? "last_name-error" : undefined
                    }
                    {...register("last_name")}
                    className={cn(
                      FIELD_CLASS,
                      errors.last_name && FIELD_ERROR_CLASS,
                    )}
                  />
                  {errors.last_name && (
                    <p
                      id="last_name-error"
                      className="text-xs text-destructive"
                    >
                      {errors.last_name.message}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="contact_number"
                    className="block text-xs font-medium text-foreground"
                  >
                    Contact number
                  </label>
                  <input
                    id="contact_number"
                    type="tel"
                    placeholder="e.g. 0917 123 4567"
                    {...register("contact_number")}
                    className={FIELD_CLASS}
                  />
                </div>
              </div>
            </fieldset>

            {/* Academic details */}
            <fieldset className="space-y-3.5 py-5">
              <legend className="text-xs font-semibold text-foreground">
                Academic Details
              </legend>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="school"
                    className="block text-xs font-medium text-foreground"
                  >
                    School / University{" "}
                    <span className="text-destructive">*</span>
                  </label>
                  <input
                    id="school"
                    type="text"
                    aria-invalid={Boolean(errors.school)}
                    aria-describedby={
                      errors.school ? "school-error" : undefined
                    }
                    {...register("school")}
                    className={cn(
                      FIELD_CLASS,
                      errors.school && FIELD_ERROR_CLASS,
                    )}
                  />
                  {errors.school && (
                    <p id="school-error" className="text-xs text-destructive">
                      {errors.school.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="course"
                    className="block text-xs font-medium text-foreground"
                  >
                    Course / Program <span className="text-destructive">*</span>
                  </label>
                  <input
                    id="course"
                    type="text"
                    aria-invalid={Boolean(errors.course)}
                    aria-describedby={
                      errors.course ? "course-error" : undefined
                    }
                    {...register("course")}
                    className={cn(
                      FIELD_CLASS,
                      errors.course && FIELD_ERROR_CLASS,
                    )}
                  />
                  {errors.course && (
                    <p id="course-error" className="text-xs text-destructive">
                      {errors.course.message}
                    </p>
                  )}
                </div>
              </div>
            </fieldset>

            {/* OJT schedule & hours */}
            <fieldset className="space-y-3.5 py-5">
              <legend className="text-xs font-semibold text-foreground">
                OJT Program
              </legend>

              <div className="grid gap-3.5 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="required_hours"
                    className="block text-xs font-medium text-foreground"
                  >
                    Required OJT hours <span className="text-destructive">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="required_hours"
                      type="number"
                      min={1}
                      max={5000}
                      step={1}
                      aria-invalid={Boolean(errors.required_hours)}
                      aria-describedby={
                        errors.required_hours
                          ? "required_hours-error"
                          : undefined
                      }
                      {...register("required_hours")}
                      className={cn(
                        FIELD_CLASS,
                        "pr-11 tabular-nums",
                        errors.required_hours && FIELD_ERROR_CLASS,
                      )}
                    />
                    <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted-foreground">
                      hrs
                    </span>
                  </div>
                  {errors.required_hours && (
                    <p
                      id="required_hours-error"
                      className="text-xs text-destructive"
                    >
                      {errors.required_hours.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="start_date"
                    className="block text-xs font-medium text-foreground"
                  >
                    Start date <span className="text-destructive">*</span>
                  </label>
                  <input
                    id="start_date"
                    type="date"
                    aria-invalid={Boolean(errors.start_date)}
                    aria-describedby={
                      errors.start_date ? "start_date-error" : undefined
                    }
                    {...register("start_date")}
                    className={cn(
                      FIELD_CLASS,
                      "tabular-nums",
                      errors.start_date && FIELD_ERROR_CLASS,
                    )}
                  />
                  {errors.start_date && (
                    <p
                      id="start_date-error"
                      className="text-xs text-destructive"
                    >
                      {errors.start_date.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="expected_end_date"
                    className="block text-xs font-medium text-foreground"
                  >
                    Expected end date
                  </label>
                  <input
                    id="expected_end_date"
                    type="date"
                    aria-invalid={Boolean(errors.expected_end_date)}
                    aria-describedby={
                      errors.expected_end_date
                        ? "expected_end_date-error"
                        : undefined
                    }
                    {...register("expected_end_date")}
                    className={cn(
                      FIELD_CLASS,
                      "tabular-nums",
                      errors.expected_end_date && FIELD_ERROR_CLASS,
                    )}
                  />
                  {errors.expected_end_date && (
                    <p
                      id="expected_end_date-error"
                      className="text-xs text-destructive"
                    >
                      {errors.expected_end_date.message}
                    </p>
                  )}
                </div>
              </div>
            </fieldset>

            {/* Audit note */}
            <div className="space-y-1.5 py-5">
              <label
                htmlFor="reason"
                className="block text-xs font-medium text-foreground"
              >
                Audit note{" "}
                <span className="font-normal text-muted-foreground">
                  (optional)
                </span>
              </label>
              <input
                id="reason"
                type="text"
                placeholder="Reason for profile or required hours adjustment"
                {...register("reason")}
                className={FIELD_CLASS}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/40 px-5 py-3">
            <span className="text-xs text-muted-foreground">
              {isDirty ? "You have unsaved changes." : "All changes saved."}
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="cursor-pointer disabled:cursor-not-allowed"
                disabled={!isDirty || updateMutation.isPending}
                onClick={() => {
                  reset(toFormDefaults(intern));
                  setFormError(null);
                }}
              >
                Reset
              </Button>
              <Button
                type="submit"
                size="sm"
                className="cursor-pointer disabled:cursor-not-allowed"
                disabled={!isDirty || updateMutation.isPending}
              >
                {updateMutation.isPending && (
                  <Loader2 className="size-3.5 animate-spin" />
                )}
                Save changes
              </Button>
            </div>
          </div>
        </form>

        {/* Right rail: non-redundant timeline & account access */}
        <aside className="space-y-4">
          <section className="overflow-hidden rounded-xl border border-border bg-card shadow-surface">
            <div className="flex items-center gap-2 border-b border-border px-4 py-3">
              <CalendarClock className="size-4 text-muted-foreground" />
              <h2 className="text-sm font-semibold text-foreground">
                Record Timeline
              </h2>
            </div>
            <dl className="divide-y divide-border/70 px-4 text-xs">
              <div className="flex items-center justify-between gap-2 py-3">
                <dt className="text-muted-foreground">Registered</dt>
                <dd className="font-medium tabular-nums text-foreground">
                  {formatManilaDate(intern.created_at)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 py-3">
                <dt className="text-muted-foreground">Approved</dt>
                <dd className="font-medium tabular-nums text-foreground">
                  {formatManilaDateTime(profile?.approved_at)}
                </dd>
              </div>
              {profile?.completed_at && (
                <div className="flex items-center justify-between gap-2 py-3">
                  <dt className="text-muted-foreground">Completed</dt>
                  <dd className="font-medium tabular-nums text-foreground">
                    {formatManilaDateTime(profile.completed_at)}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          {canManageAccess && (
            <section className="overflow-hidden rounded-xl border border-border bg-card shadow-surface">
              <div className="border-b border-border px-4 py-3">
                <h2 className="text-sm font-semibold text-foreground">
                  Account Access
                </h2>
              </div>
              <div className="space-y-3 p-4">
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {isDisabled
                    ? "This account is currently deactivated. Reactivating restores portal login without altering past attendance records."
                    : "Deactivating blocks portal login while preserving all attendance logs and OJT history."}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className={cn(
                    "w-full cursor-pointer justify-center",
                    !isDisabled &&
                      "border-destructive/30 text-destructive hover:border-destructive/50 hover:bg-destructive/5 hover:text-destructive",
                  )}
                  onClick={() => {
                    setStatusError(null);
                    setStatusReason("");
                    setStatusDialogMode(isDisabled ? "enable" : "disable");
                  }}
                >
                  {isDisabled ? (
                    <>
                      <ShieldCheck className="size-3.5" />
                      Reactivate account
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="size-3.5" />
                      Deactivate account
                    </>
                  )}
                </Button>
              </div>
            </section>
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={statusDialogMode !== null}
        title={
          statusDialogMode === "disable"
            ? "Deactivate intern account"
            : "Reactivate intern account"
        }
        variant={statusDialogMode === "disable" ? "destructive" : "default"}
        description={
          statusDialogMode === "disable" ? (
            <>
              Deactivating{" "}
              <span className="font-medium text-foreground">{intern.name}</span>{" "}
              blocks portal login while preserving all attendance and OJT
              records.
            </>
          ) : (
            <>
              Reactivate{" "}
              <span className="font-medium text-foreground">{intern.name}</span>
              ? They will be able to sign in again.
            </>
          )
        }
        confirmLabel={
          statusDialogMode === "disable"
            ? "Deactivate account"
            : "Reactivate account"
        }
        isPending={statusMutation.isPending}
        error={statusError}
        reason={
          statusDialogMode === "disable"
            ? {
                label: "Reason for deactivation",
                placeholder: "Enter reason for audit log...",
                value: statusReason,
                onChange: setStatusReason,
                required: true,
                minLength: 5,
              }
            : undefined
        }
        onCancel={() => {
          setStatusDialogMode(null);
          setStatusReason("");
          setStatusError(null);
        }}
        onConfirm={() => {
          if (!statusDialogMode) return;
          statusMutation.mutate({
            nextStatus: statusDialogMode === "disable" ? "disabled" : "active",
            reason: statusReason.trim() || undefined,
          });
        }}
      />
    </div>
  );
}
