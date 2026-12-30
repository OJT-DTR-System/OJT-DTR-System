import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  IdCard,
  KeyRound,
  Loader2,
  Pencil,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useParams } from "react-router-dom";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { EmptyState } from "@/components/common/EmptyState";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import {
  editInternSchema,
  type EditInternFormInput,
  type EditInternFormValues,
} from "@/features/admin/interns/schemas";
import { internsApi } from "@/lib/api/endpoints/interns";
import { officesApi } from "@/lib/api/endpoints/offices";
import { ApiError } from "@/lib/api/errors";
import { formatManilaDate, formatManilaDateTime } from "@/lib/date/manila";
import { shakeInvalidFields } from "@/lib/formShake";
import { cn } from "@/lib/utils";
import type { User } from "@/types/auth";
import type { UpdateInternPayload } from "@/types/intern";

const FIELD_CLASS =
  "h-9 w-full rounded-lg border border-input bg-card px-3 text-[13px] text-foreground placeholder:text-muted-foreground/70 transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15";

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
  const [officeDialogOpen, setOfficeDialogOpen] = useState(false);
  const [selectedOfficeId, setSelectedOfficeId] = useState<number>(0);
  const [sectionUnitInput, setSectionUnitInput] = useState("");
  const [officeReason, setOfficeReason] = useState("");
  const [officeError, setOfficeError] = useState<string | null>(null);
  const [officeFieldErrors, setOfficeFieldErrors] = useState<Record<string, string>>({});
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetMode, setResetMode] = useState<"generate" | "custom">("generate");
  const [resetCustomPassword, setResetCustomPassword] = useState("");
  const [resetReason, setResetReason] = useState("");
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetFieldErrors, setResetFieldErrors] = useState<Record<string, string>>({});
  const [issuedTempPassword, setIssuedTempPassword] = useState<string | null>(null);
  const [copiedTempPassword, setCopiedTempPassword] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const profileFormRef = useRef<HTMLFormElement>(null);
  const officeFormRef = useRef<HTMLFormElement>(null);
  const resetFormRef = useRef<HTMLFormElement>(null);

  /* Allow dismissing pre-submission Reset Password modal via Escape */
  useEffect(() => {
    if (!resetDialogOpen || issuedTempPassword) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setResetDialogOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [resetDialogOpen, issuedTempPassword]);

  /* Copy text with Clipboard API plus textarea fallback for non-HTTPS office LAN origins */
  async function handleCopyTempPassword(value: string) {
    setCopyError(false);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        setCopiedTempPassword(true);
        return;
      }
    } catch {
      // Fall through to legacy execCommand fallback below.
    }

    try {
      const textarea = document.createElement("textarea");
      textarea.value = value;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      document.body.removeChild(textarea);
      if (copied) {
        setCopiedTempPassword(true);
        return;
      }
    } catch {
      // Ignore fallback exception and surface manual copy hint.
    }

    setCopiedTempPassword(false);
    setCopyError(true);
  }

  const internQuery = useQuery({
    queryKey: ["admin", "interns", internId],
    queryFn: () => internsApi.get(internId),
    enabled: isValidId,
  });

  const officesQuery = useQuery({
    queryKey: ["admin", "offices"],
    queryFn: () => officesApi.listAdmin(),
    staleTime: 5 * 60 * 1000,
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
        shakeInvalidFields(profileFormRef.current);
      } else {
        setFormError(
          err instanceof ApiError
            ? err.message
            : "Failed to update intern profile.",
        );
      }
    },
  });

  const photoMutation = useMutation({
    mutationFn: (file: File) => internsApi.updatePhoto(internId, file),
    onSuccess: (updated) => {
      queryClient.setQueryData(["admin", "interns", internId], updated);
      void queryClient.invalidateQueries({ queryKey: ["admin", "interns"] });
      void queryClient.invalidateQueries({
        queryKey: ["admin", "interns", internId, "id-card"],
      });
      if (photoInputRef.current) photoInputRef.current.value = "";
      setFormError(null);
      setNotice("Intern photo updated.");
    },
    onError: (err) => {
      if (photoInputRef.current) photoInputRef.current.value = "";
      setFormError(
        err instanceof ApiError
          ? err.message
          : "Failed to update intern photo.",
      );
    },
  });

  function handleAdminPhotoChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setFormError("Photo must be 2 MB or smaller (JPG, PNG, or WebP).");
      event.target.value = "";
      return;
    }
    photoMutation.mutate(file);
  }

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

  const officeMutation = useMutation({
    mutationFn: ({
      office_id,
      section_unit,
      reason,
    }: {
      office_id: number;
      section_unit: string | null;
      reason: string;
    }) =>
      internsApi.updateOffice(internId, {
        office_id,
        section_unit,
        reason,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(["admin", "interns", internId], updated);
      void queryClient.invalidateQueries({ queryKey: ["admin", "interns"] });
      setOfficeDialogOpen(false);
      setOfficeReason("");
      setOfficeError(null);
      setNotice("Office assignment updated.");
    },
    onError: (err) => {
      setOfficeError(
        err instanceof ApiError
          ? err.message
          : "Failed to update office assignment.",
      );
    },
  });

  /* Reset an intern's password to a temporary password and reveal it once for handoff */
  const resetPasswordMutation = useMutation({
    mutationFn: ({
      reason,
      password,
    }: {
      reason: string;
      password?: string | null;
    }) => internsApi.resetPassword(internId, { reason, password }),
    onSuccess: (response) => {
      queryClient.setQueryData(["admin", "interns", internId], response.user);
      void queryClient.invalidateQueries({ queryKey: ["admin", "interns"] });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      setIssuedTempPassword(response.temporary_password);
      setCopiedTempPassword(false);
      setCopyError(false);
      setResetError(null);
      setNotice("Intern password has been reset. Share the temporary password securely.");
    },
    onError: (err) => {
      setResetError(
        err instanceof ApiError
          ? err.message
          : "Failed to reset intern password.",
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
      <div className="space-y-4">
        <div className="h-5 w-28 animate-pulse rounded bg-muted" />
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="h-[520px] animate-pulse rounded-xl border border-border bg-card lg:col-span-2" />
          <div className="space-y-4">
            <div className="h-56 animate-pulse rounded-xl border border-border bg-card" />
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

  const internInitials =
    intern.name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0])
      .join("")
      .toUpperCase() || "?";

  return (
    <div className="space-y-4">
      {/* Back navigation */}
      <Link
        to="/admin/interns"
        className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeft className="size-3.5" />
        Back to Interns
      </Link>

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
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-emerald-700 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3 lg:items-start">
        {/* Editable profile & OJT details form */}
        <form
          ref={profileFormRef}
          onSubmit={(event) => {
            const form = event.currentTarget;
            void handleSubmit(onSubmit, () => shakeInvalidFields(form))(event);
          }}
          noValidate
          className="overflow-hidden rounded-xl border border-border bg-card shadow-surface lg:col-span-2"
        >
          {/* Merged intern identity header */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border px-5 py-4">
            <div className="flex min-w-0 items-center gap-4">
              <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-primary/10 text-lg font-semibold text-primary shadow-xs">
                {profile?.photo_url ? (
                  <img
                    src={profile.photo_url}
                    alt={intern.name}
                    className="size-full object-cover"
                  />
                ) : (
                  <span aria-hidden="true">{internInitials}</span>
                )}
              </span>
              <h1 className="min-w-0 truncate text-lg font-semibold tracking-tight text-foreground">
                {intern.name}
              </h1>
            </div>

            {canManageAccess && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleAdminPhotoChange}
                  className="hidden"
                  aria-label="Upload intern photo"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={photoMutation.isPending}
                  onClick={() => photoInputRef.current?.click()}
                  className="h-9 cursor-pointer text-xs disabled:cursor-not-allowed"
                >
                  {photoMutation.isPending ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Camera className="size-3.5 text-primary" />
                  )}
                  {profile?.photo_url ? "Replace Photo" : "Upload Photo"}
                </Button>
                <Link
                  to={`/admin/interns/${intern.id}/id-card`}
                  className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-medium text-foreground shadow-xs transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <IdCard className="size-3.5 text-primary" />
                  ID Card & QR
                </Link>
              </div>
            )}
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
            <fieldset className="py-5">
              <legend className="mb-3.5 text-xs font-semibold text-foreground">
                Personal Information
              </legend>

              <div className="space-y-3.5">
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
                    className={FIELD_CLASS}
                  />
                  <FieldError
                    id="first_name-error"
                    message={errors.first_name?.message}
                  />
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
                    aria-invalid={Boolean(errors.middle_name)}
                    aria-describedby={
                      errors.middle_name ? "middle_name-error" : undefined
                    }
                    {...register("middle_name")}
                    className={FIELD_CLASS}
                  />
                  <FieldError
                    id="middle_name-error"
                    message={errors.middle_name?.message}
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
                    className={FIELD_CLASS}
                  />
                  <FieldError
                    id="last_name-error"
                    message={errors.last_name?.message}
                  />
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
                      aria-invalid={Boolean(errors.contact_number)}
                      aria-describedby={
                        errors.contact_number
                          ? "contact_number-error"
                          : undefined
                      }
                      {...register("contact_number")}
                      className={FIELD_CLASS}
                    />
                    <FieldError
                      id="contact_number-error"
                      message={errors.contact_number?.message}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="email_readonly"
                      className="block text-xs font-medium text-foreground"
                    >
                      Email address
                    </label>
                    <input
                      id="email_readonly"
                      type="email"
                      value={intern.email}
                      disabled
                      readOnly
                      className={FIELD_CLASS}
                    />
                  </div>
                </div>
              </div>
            </fieldset>

            {/* Academic details */}
            <fieldset className="py-5">
              <legend className="mb-3.5 text-xs font-semibold text-foreground">
                Academic Details
              </legend>

              <div className="space-y-3.5">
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
                    className={FIELD_CLASS}
                  />
                  <FieldError
                    id="school-error"
                    message={errors.school?.message}
                  />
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
                    className={FIELD_CLASS}
                  />
                  <FieldError
                    id="course-error"
                    message={errors.course?.message}
                  />
                </div>
              </div>
            </fieldset>

            {/* OJT schedule & hours */}
            <fieldset className="py-5">
              <legend className="mb-3.5 text-xs font-semibold text-foreground">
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
                  <div data-shake-group="" className="relative">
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
                      className={cn(FIELD_CLASS, "pr-11 tabular-nums")}
                    />
                    <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted-foreground">
                      hrs
                    </span>
                  </div>
                  <FieldError
                    id="required_hours-error"
                    message={errors.required_hours?.message}
                  />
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
                    className={cn(FIELD_CLASS, "tabular-nums")}
                  />
                  <FieldError
                    id="start_date-error"
                    message={errors.start_date?.message}
                  />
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
                    className={cn(FIELD_CLASS, "tabular-nums")}
                  />
                  <FieldError
                    id="expected_end_date-error"
                    message={errors.expected_end_date?.message}
                  />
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
                aria-invalid={Boolean(errors.reason)}
                aria-describedby={errors.reason ? "reason-error" : undefined}
                {...register("reason")}
                className={FIELD_CLASS}
              />
              <FieldError id="reason-error" message={errors.reason?.message} />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/40 px-5 py-3">
            <div className="space-y-0.5">
              <p className="text-xs font-medium text-foreground">
                {isDirty ? "You have unsaved changes." : "All changes saved."}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Changes to profile fields and required hours are recorded in the
                audit log.
              </p>
            </div>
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

        {/* Right rail: OJT progress, office assignment, non-redundant timeline & account access */}
        <aside className="space-y-4">
          {profile && profile.completed_hours !== undefined && (() => {
            const percent = Math.min(100, Math.max(0, profile.progress_percent ?? 0));
            const isCompleted = profile.ojt_status === "completed" || percent >= 100;
            const remainingHours = profile.remaining_hours ?? 0;

            return (
              <section className="overflow-hidden rounded-xl border border-border bg-card shadow-surface">
                <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Clock className="size-4 text-muted-foreground" />
                    <h2 className="text-sm font-semibold text-foreground">
                      OJT Progress
                    </h2>
                  </div>
                  <span className="text-xs font-semibold tabular-nums text-foreground">
                    {Math.round(percent)}%
                  </span>
                </div>
                <div className="space-y-2.5 p-4">
                  <div
                    role="progressbar"
                    aria-label="OJT completion progress"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(percent)}
                    className="h-2.5 w-full overflow-hidden rounded-full bg-muted"
                  >
                    <div
                      style={{ width: `${percent}%` }}
                      className={cn(
                        "h-full rounded-full transition-[width] duration-300 ease-out",
                        isCompleted ? "bg-[var(--status-success)]" : "bg-primary",
                      )}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                    <span className="font-medium text-foreground">
                      {profile.completed_hours}/{profile.required_hours} hrs
                    </span>
                    <span className="text-muted-foreground">
                      {remainingHours} hrs left
                    </span>
                  </div>
                </div>
              </section>
            );
          })()}

          {profile && (
            <section className="overflow-hidden rounded-xl border border-border bg-card shadow-surface">
              <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
                <div className="flex items-center gap-2">
                  <Building2 className="size-4 text-muted-foreground" />
                  <h2 className="text-sm font-semibold text-foreground">
                    Office Assignment
                  </h2>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 cursor-pointer px-2.5 text-xs"
                  onClick={() => {
                    setOfficeError(null);
                    setOfficeFieldErrors({});
                    setSelectedOfficeId(profile.office_id ?? 0);
                    setSectionUnitInput(profile.section_unit ?? "");
                    setOfficeReason("");
                    setOfficeDialogOpen(true);
                  }}
                >
                  <Pencil className="size-3" />
                  Edit
                </Button>
              </div>
              <dl className="divide-y divide-border/70 px-4 text-xs">
                <div className="space-y-0.5 py-3">
                  <dt className="text-muted-foreground">Assigned Office / Division</dt>
                  <dd className="font-medium text-foreground">
                    {profile.office?.name ?? "Unassigned"}
                    {profile.office && !profile.office.is_active && (
                      <span className="ml-1.5 text-[11px] font-normal text-amber-700">
                        (Inactive)
                      </span>
                    )}
                  </dd>
                </div>
                <div className="space-y-0.5 py-3">
                  <dt className="text-muted-foreground">Section / Unit</dt>
                  <dd className="font-medium text-foreground">
                    {profile.section_unit?.trim() ? profile.section_unit : "Unassigned"}
                  </dd>
                </div>
              </dl>
            </section>
          )}

          <section className="overflow-hidden rounded-xl border border-border bg-card shadow-surface">
            <div className="flex items-center gap-2 border-b border-border px-4 py-3">
              <CalendarClock className="size-4 text-muted-foreground" />
              <h2 className="text-sm font-semibold text-foreground">
                Record Timeline
              </h2>
            </div>
            <dl className="divide-y divide-border/70 px-4 text-xs">
              <div className="flex items-center justify-between gap-2 py-3">
                <dt className="text-muted-foreground">Account</dt>
                <dd>
                  <StatusBadge status={intern.account_status} />
                </dd>
              </div>
              {profile && (
                <div className="flex items-center justify-between gap-2 py-3">
                  <dt className="text-muted-foreground">OJT Status</dt>
                  <dd>
                    <StatusBadge status={profile.ojt_status} />
                  </dd>
                </div>
              )}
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
                {intern.must_change_password && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    Temporary password active — intern must set a new password on next sign-in.
                  </div>
                )}
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {isDisabled
                    ? "This account is currently deactivated. Reactivating restores portal login without altering past attendance records."
                    : "Deactivating blocks portal login while preserving all attendance logs and OJT history."}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full cursor-pointer justify-center"
                  onClick={() => {
                    setResetError(null);
                    setResetFieldErrors({});
                    setResetMode("generate");
                    setResetCustomPassword("");
                    setResetReason("");
                    setIssuedTempPassword(null);
                    setCopiedTempPassword(false);
                    setCopyError(false);
                    setResetDialogOpen(true);
                  }}
                >
                  <KeyRound className="size-3.5" />
                  Reset password
                </Button>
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

      {/* Office & Section/Unit Assignment Dialog */}
      {officeDialogOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-office-assignment-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-xl">
            <h2
              id="edit-office-assignment-title"
              className="text-sm font-semibold text-foreground"
            >
              Update Office Assignment
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Changes to an intern&apos;s assigned office or section/unit require a reason and are recorded in the audit log.
            </p>
            <form
              ref={officeFormRef}
              className="mt-4 space-y-3"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                setOfficeError(null);

                const nextErrors: Record<string, string> = {};
                if (!selectedOfficeId) {
                  nextErrors.office = "Please select an assigned office.";
                }
                if (officeReason.trim().length < 3) {
                  nextErrors.reason = "Reason must be at least 3 characters.";
                }
                if (Object.keys(nextErrors).length > 0) {
                  setOfficeFieldErrors(nextErrors);
                  shakeInvalidFields(officeFormRef.current, { focusFirst: true });
                  return;
                }

                setOfficeFieldErrors({});
                officeMutation.mutate({
                  office_id: selectedOfficeId,
                  section_unit: sectionUnitInput.trim() || null,
                  reason: officeReason.trim(),
                });
              }}
            >
              <div>
                <label
                  htmlFor="assign-office-select"
                  className="mb-1 block text-xs font-medium text-foreground"
                >
                  Assigned Office / Division
                </label>
                <select
                  id="assign-office-select"
                  aria-invalid={Boolean(officeFieldErrors.office)}
                  aria-describedby={
                    officeFieldErrors.office ? "assign-office-select-error" : undefined
                  }
                  value={selectedOfficeId}
                  onChange={(e) => {
                    setSelectedOfficeId(Number(e.target.value));
                    setOfficeFieldErrors((prev) => {
                      if (!prev.office) return prev;
                      const next = { ...prev };
                      delete next.office;
                      return next;
                    });
                  }}
                  className={`${FIELD_CLASS} cursor-pointer`}
                >
                  <option value={0}>Select office / division...</option>
                  {(officesQuery.data ?? []).map((office) => (
                    <option key={office.id} value={office.id}>
                      {office.is_active ? office.name : `${office.name} (Inactive)`}
                    </option>
                  ))}
                </select>
                <FieldError
                  id="assign-office-select-error"
                  message={officeFieldErrors.office}
                />
              </div>
              <div>
                <label
                  htmlFor="assign-section-unit"
                  className="mb-1 block text-xs font-medium text-foreground"
                >
                  Section / Unit{" "}
                  <span className="font-normal text-muted-foreground">
                    (optional)
                  </span>
                </label>
                <input
                  id="assign-section-unit"
                  type="text"
                  value={sectionUnitInput}
                  onChange={(e) => setSectionUnitInput(e.target.value)}
                  placeholder="Leave blank if unassigned"
                  maxLength={255}
                  className={FIELD_CLASS}
                />
              </div>
              <div>
                <label
                  htmlFor="assign-office-reason"
                  className="mb-1 block text-xs font-medium text-foreground"
                >
                  Reason for change
                </label>
                <textarea
                  id="assign-office-reason"
                  rows={3}
                  aria-invalid={Boolean(officeFieldErrors.reason)}
                  aria-describedby={
                    officeFieldErrors.reason ? "assign-office-reason-error" : undefined
                  }
                  value={officeReason}
                  onChange={(e) => {
                    setOfficeReason(e.target.value);
                    setOfficeFieldErrors((prev) => {
                      if (!prev.reason) return prev;
                      const next = { ...prev };
                      delete next.reason;
                      return next;
                    });
                  }}
                  placeholder="Enter reason for audit log..."
                  maxLength={500}
                  className="w-full rounded-lg border border-input bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground/70 transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15"
                />
                <FieldError
                  id="assign-office-reason-error"
                  message={officeFieldErrors.reason}
                />
              </div>
              {officeError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs text-destructive"
                >
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                  <span>{officeError}</span>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="cursor-pointer"
                  onClick={() => setOfficeDialogOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={officeMutation.isPending}
                  className="cursor-pointer disabled:cursor-not-allowed"
                >
                  {officeMutation.isPending ? "Saving..." : "Save Assignment"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Intern Password Reset Dialog */}
      {resetDialogOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-intern-password-title"
          onClick={(e) => {
            if (
              e.target === e.currentTarget &&
              !issuedTempPassword &&
              !resetPasswordMutation.isPending
            ) {
              setResetDialogOpen(false);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-xl">
            <h2
              id="reset-intern-password-title"
              className="text-sm font-semibold text-foreground"
            >
              {issuedTempPassword
                ? "Temporary Password Issued"
                : "Reset Intern Password"}
            </h2>

            {issuedTempPassword ? (
              <div className="mt-3 space-y-3">
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Share this one-time temporary password directly with{" "}
                  <span className="font-medium text-foreground">{intern.name}</span>.
                  They will be required to choose a new password on their next sign-in.
                  This password will not be displayed again after closing.
                </p>
                {isDisabled && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    Note: this account is deactivated and must be reactivated before the intern can sign in.
                  </p>
                )}
                <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-2.5">
                  <code className="select-all font-mono text-sm font-semibold tracking-wider text-foreground">
                    {issuedTempPassword}
                  </code>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 cursor-pointer px-2.5 text-xs"
                    onClick={() => void handleCopyTempPassword(issuedTempPassword)}
                  >
                    {copiedTempPassword ? (
                      <>
                        <Check className="size-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="size-3.5" />
                        Copy
                      </>
                    )}
                  </Button>
                </div>
                {copyError && (
                  <p className="text-xs text-amber-800">
                    Automatic copy is unavailable on this browser — select and copy the password manually.
                  </p>
                )}
                <div className="flex justify-end pt-1">
                  <Button
                    type="button"
                    size="sm"
                    className="cursor-pointer"
                    onClick={() => {
                      setResetDialogOpen(false);
                      setIssuedTempPassword(null);
                      setCopiedTempPassword(false);
                      setCopyError(false);
                    }}
                  >
                    Done
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <p className="mt-1 text-xs text-muted-foreground">
                  Resetting{" "}
                  <span className="font-medium text-foreground">{intern.name}</span>
                  &apos;s password signs out all active sessions and requires a new
                  password on their next login.
                </p>
                {isDisabled && (
                  <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    This account is currently deactivated. You can still reset the password, but the intern cannot sign in until reactivated.
                  </p>
                )}
                <form
                  ref={resetFormRef}
                  className="mt-4 space-y-3"
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    setResetError(null);

                    const nextErrors: Record<string, string> = {};
                    if (resetMode === "custom" && resetCustomPassword.length < 8) {
                      nextErrors.password =
                        "Custom temporary password must be at least 8 characters.";
                    }
                    if (resetReason.trim().length < 5) {
                      nextErrors.reason = "Reason must be at least 5 characters.";
                    }
                    if (Object.keys(nextErrors).length > 0) {
                      setResetFieldErrors(nextErrors);
                      shakeInvalidFields(resetFormRef.current, { focusFirst: true });
                      return;
                    }

                    setResetFieldErrors({});
                    resetPasswordMutation.mutate({
                      reason: resetReason.trim(),
                      password: resetMode === "custom" ? resetCustomPassword : null,
                    });
                  }}
                >
                  <fieldset className="space-y-2">
                    <legend className="text-xs font-medium text-foreground">
                      Temporary password mode
                    </legend>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setResetMode("generate");
                          setResetFieldErrors((prev) => {
                            if (!prev.password) return prev;
                            const next = { ...prev };
                            delete next.password;
                            return next;
                          });
                        }}
                        className={cn(
                          "cursor-pointer rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors",
                          resetMode === "generate"
                            ? "border-primary bg-primary/5 text-primary"
                            : "border-input bg-card text-muted-foreground hover:text-foreground",
                        )}
                      >
                        Auto-generate (12 chars)
                      </button>
                      <button
                        type="button"
                        onClick={() => setResetMode("custom")}
                        className={cn(
                          "cursor-pointer rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors",
                          resetMode === "custom"
                            ? "border-primary bg-primary/5 text-primary"
                            : "border-input bg-card text-muted-foreground hover:text-foreground",
                        )}
                      >
                        Set custom password
                      </button>
                    </div>
                  </fieldset>

                  {resetMode === "custom" && (
                    <div>
                      <label
                        htmlFor="reset-custom-password"
                        className="mb-1 block text-xs font-medium text-foreground"
                      >
                        Custom temporary password
                      </label>
                      <input
                        id="reset-custom-password"
                        type="text"
                        autoComplete="new-password"
                        aria-invalid={Boolean(resetFieldErrors.password)}
                        aria-describedby={
                          resetFieldErrors.password
                            ? "reset-custom-password-error"
                            : undefined
                        }
                        value={resetCustomPassword}
                        onChange={(e) => {
                          setResetCustomPassword(e.target.value);
                          setResetFieldErrors((prev) => {
                            if (!prev.password) return prev;
                            const next = { ...prev };
                            delete next.password;
                            return next;
                          });
                        }}
                        placeholder="At least 8 characters"
                        maxLength={128}
                        className={FIELD_CLASS}
                      />
                      <FieldError
                        id="reset-custom-password-error"
                        message={resetFieldErrors.password}
                      />
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="reset-password-reason"
                      className="mb-1 block text-xs font-medium text-foreground"
                    >
                      Reason for reset
                    </label>
                    <textarea
                      id="reset-password-reason"
                      rows={3}
                      aria-invalid={Boolean(resetFieldErrors.reason)}
                      aria-describedby={
                        resetFieldErrors.reason
                          ? "reset-password-reason-error"
                          : undefined
                      }
                      value={resetReason}
                      onChange={(e) => {
                        setResetReason(e.target.value);
                        setResetFieldErrors((prev) => {
                          if (!prev.reason) return prev;
                          const next = { ...prev };
                          delete next.reason;
                          return next;
                        });
                      }}
                      placeholder="e.g., Intern forgot password and requested reset in person"
                      maxLength={500}
                      className="w-full rounded-lg border border-input bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground/70 transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15"
                    />
                    <FieldError
                      id="reset-password-reason-error"
                      message={resetFieldErrors.reason}
                    />
                  </div>

                  {resetError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs text-destructive"
                    >
                      <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                      <span>{resetError}</span>
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="cursor-pointer"
                      onClick={() => setResetDialogOpen(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={resetPasswordMutation.isPending}
                      className="cursor-pointer disabled:cursor-not-allowed"
                    >
                      {resetPasswordMutation.isPending
                        ? "Resetting..."
                        : "Reset Password"}
                    </Button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
