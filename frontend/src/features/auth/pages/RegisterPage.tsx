import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Eye,
  EyeOff,
  Loader2,
  UserPlus,
  X,
} from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { type Control, Controller, useForm, useWatch } from "react-hook-form";
import { Link } from "react-router-dom";
import dswdLogo from "@/assets/dswd-ojt-dtr-horizontal-logo.svg";
import registerIllustration from "@/assets/images/register-illustration.svg";
import { LoadingAnimation } from "@/components/Loader/LoadingAnimation";
import { Button } from "@/components/ui/button";
import { PhoneInput } from "@/components/ui/phone-input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  COURSE_OPTIONS,
  SCHOOL_OPTIONS,
} from "@/features/auth/data/academicOptions";
import { PendingApproval } from "@/features/auth/pages/PendingApproval";
import {
  registerSchema,
  type RegisterFormValues,
} from "@/features/auth/schemas";
import { authApi } from "@/lib/api/endpoints/auth";
import { officesApi } from "@/lib/api/endpoints/offices";
import { ApiError } from "@/lib/api/errors";

const inputClass =
  "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground transition-colors placeholder:text-muted-foreground hover:border-slate-400 focus:border-primary focus:outline-none focus:ring-3 focus:ring-primary/15 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15";

const labelClass = "mb-1.5 block text-xs font-medium text-foreground";

const errorClass = "mt-1 text-xs font-medium text-destructive";

/* Isolated password checklist to avoid re-rendering the entire registration page on every keystroke */
function PasswordRequirements({
  control,
}: {
  control: Control<RegisterFormValues>;
}) {
  const [passwordValue = "", confirmPasswordValue = ""] = useWatch({
    control,
    name: ["password", "password_confirmation"],
  });

  const requirements = [
    {
      label: "At least 8 characters",
      met: passwordValue.length >= 8,
    },
    {
      label: "Passwords match",
      met: passwordValue.length > 0 && passwordValue === confirmPasswordValue,
    },
  ];

  return (
    <ul
      aria-label="Password requirements"
      className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs"
    >
      {requirements.map((req) => (
        <li
          key={req.label}
          data-met={req.met}
          className={`inline-flex items-center gap-1.5 transition-colors ${
            req.met ? "font-medium text-emerald-700" : "text-muted-foreground"
          }`}
        >
          {req.met ? (
            <Check
              aria-hidden="true"
              className="size-3.5 text-[var(--status-success)]"
              strokeWidth={2.5}
            />
          ) : (
            <span
              aria-hidden="true"
              className="size-3.5 rounded-full border border-input"
            />
          )}
          <span>{req.label}</span>
        </li>
      ))}
    </ul>
  );
}

type StepDefinition = {
  id: string;
  label: string;
  description: string;
  fields: (keyof RegisterFormValues)[];
};

const STEPS: StepDefinition[] = [
  {
    id: "profile",
    label: "Profile & Contact",
    description: "Enter your personal, school, and contact details.",
    fields: [
      "photo",
      "first_name",
      "middle_name",
      "last_name",
      "school",
      "course",
      "office_id",
      "contact_number",
    ],
  },
  {
    id: "account",
    label: "OJT & Account",
    description: "Set your OJT schedule and sign-in credentials.",
    fields: [
      "required_hours",
      "start_date",
      "expected_end_date",
      "email",
      "password",
      "password_confirmation",
    ],
  },
];

export function RegisterPage() {
  const [step, setStep] = useState(0);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const stepHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const hasChangedStepRef = useRef(false);

  const officesQuery = useQuery({
    queryKey: ["public", "offices"],
    queryFn: () => officesApi.listPublic(),
    staleTime: 5 * 60 * 1000,
  });

  const {
    control,
    register,
    handleSubmit,
    setError,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    mode: "onTouched",
    defaultValues: {
      first_name: "",
      middle_name: "",
      last_name: "",
      school: "",
      course: "",
      office_id: 0,
      contact_number: "",
      required_hours: 500,
      start_date: "",
      expected_end_date: "",
      email: "",
      password: "",
      password_confirmation: "",
    },
  });

  const selectedPhoto = useWatch({ control, name: "photo" });

  /* Maintain object URL preview for selected profile photo and revoke on change/unmount */
  useEffect(() => {
    if (!(selectedPhoto instanceof File)) {
      setPhotoPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedPhoto);
    setPhotoPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedPhoto]);

  /* Move focus to the step heading after step transitions for keyboard and screen-reader users */
  useEffect(() => {
    if (!hasChangedStepRef.current) return;
    stepHeadingRef.current?.focus();
  }, [step]);

  const handleNext = async () => {
    setServerError(null);
    const valid = await trigger(STEPS[step].fields);
    if (valid) {
      hasChangedStepRef.current = true;
      setStep((prev) => Math.min(prev + 1, STEPS.length - 1));
    }
  };

  const handleBack = () => {
    setServerError(null);
    hasChangedStepRef.current = true;
    setStep((prev) => Math.max(prev - 1, 0));
  };

  const onSubmit = async (values: RegisterFormValues) => {
    setServerError(null);
    try {
      await authApi.register({
        ...values,
        middle_name: values.middle_name || undefined,
        contact_number: values.contact_number || undefined,
        expected_end_date: values.expected_end_date || undefined,
      });
      setSubmittedEmail(values.email);
    } catch (error) {
      if (error instanceof ApiError) {
        let earliestErrorStep = step;
        if (error.errors) {
          for (const [field, messages] of Object.entries(error.errors)) {
            if (messages[0]) {
              const typedField = field as keyof RegisterFormValues;
              setError(typedField, { message: messages[0] });
              const fieldStep = STEPS.findIndex((s) =>
                s.fields.includes(typedField),
              );
              if (fieldStep !== -1 && fieldStep < earliestErrorStep) {
                earliestErrorStep = fieldStep;
              }
            }
          }
        }
        setStep(earliestErrorStep);
        setServerError(error.message);
      } else {
        setServerError("Unable to submit registration. Please try again.");
      }
    }
  };

  if (submittedEmail) {
    return <PendingApproval email={submittedEmail} />;
  }

  const currentStep = STEPS[step];

  return (
    <main className="flex min-h-screen flex-col bg-white lg:h-screen lg:flex-row lg:overflow-hidden">
      {isSubmitting && (
        <LoadingAnimation overlay label="Submitting registration..." />
      )}
      {/* Left 50% — Uncontainerized 2-Step Registration Form */}
      <section className="grid flex-1 grid-rows-[auto_1fr_auto] bg-white lg:h-full lg:w-1/2 lg:flex-none lg:overflow-y-auto">
        {/* Top bar with back link and official DSWD logo */}
        <header className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-6 pt-6 sm:px-8 lg:px-10">
          <Link
            to="/login"
            viewTransition
            aria-label="Back to sign in"
            className="inline-flex items-center gap-1.5 justify-self-start rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 sm:text-[13px]"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Back</span>
          </Link>
          <img
            src={dswdLogo}
            alt="Department of Social Welfare and Development"
            className="h-11 w-auto object-contain sm:h-12"
          />
        </header>

        <div className="flex w-full justify-center px-6 py-6 sm:px-8 lg:px-10">
          <div className="my-auto w-full max-w-[540px]">
            {/* Accessible step transition announcer */}
            <p className="sr-only" aria-live="polite">
              Step {step + 1} of {STEPS.length}: {currentStep.label}.{" "}
              {currentStep.description}
            </p>

            <div className="mb-4 lg:hidden">
              <h1 className="text-xl font-bold tracking-[-0.025em] text-foreground">
                Intern Registration
              </h1>
              <p className="mt-0.5 text-xs text-muted-foreground sm:text-[13px]">
                Step {step + 1} of {STEPS.length} — {currentStep.description}
              </p>
            </div>

            {/* 2-Step Stepper Indicator */}
            <nav
              aria-label="Registration steps"
              className="mx-auto mb-6 max-w-[440px]"
            >
              <ol className="flex items-center">
                {STEPS.map((item, idx) => {
                  const isCompleted = idx < step;
                  const isCurrent = idx === step;
                  return (
                    <Fragment key={item.id}>
                      <li className="flex shrink-0 items-center">
                        <button
                          type="button"
                          disabled={!isCompleted}
                          onClick={() => {
                            if (isCompleted) {
                              hasChangedStepRef.current = true;
                              setStep(idx);
                            }
                          }}
                          aria-current={isCurrent ? "step" : undefined}
                          className={`group flex items-center gap-2.5 rounded-full px-2 py-1 text-left transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 ${
                            isCompleted
                              ? "cursor-pointer hover:bg-emerald-50/80"
                              : "cursor-default"
                          }`}
                        >
                          <span className="relative flex size-8 shrink-0 items-center justify-center">
                            {isCurrent && (
                              <span
                                aria-hidden="true"
                                className="animate-stepper-pulse absolute inset-0 rounded-full bg-primary/35"
                              />
                            )}
                            <span
                              className={`relative flex size-8 items-center justify-center rounded-full text-xs font-semibold tabular-nums transition-all duration-300 ${
                                isCompleted
                                  ? "bg-[var(--status-success)] text-white shadow-sm shadow-emerald-600/25 ring-4 ring-emerald-500/15 group-hover:scale-105"
                                  : isCurrent
                                    ? "bg-primary text-primary-foreground shadow-sm shadow-primary/30 ring-4 ring-primary/15"
                                    : "border-[1.5px] border-slate-300 bg-slate-50 text-slate-500"
                              }`}
                            >
                              {isCompleted ? (
                                <Check className="size-4 stroke-[2.75] animate-in zoom-in-50 duration-200" />
                              ) : (
                                idx + 1
                              )}
                            </span>
                          </span>
                          <span className="flex flex-col leading-tight">
                            <span
                              className={`text-[13px] font-semibold tracking-[-0.01em] transition-colors duration-300 ${
                                isCurrent
                                  ? "text-foreground"
                                  : isCompleted
                                    ? "text-emerald-700"
                                    : "text-slate-500"
                              }`}
                            >
                              {item.label}
                            </span>
                            <span
                              className={`mt-0.5 text-[10.5px] font-medium transition-colors duration-300 ${
                                isCompleted
                                  ? "text-emerald-600/90"
                                  : isCurrent
                                    ? "text-primary/85"
                                    : "text-slate-400"
                              }`}
                            >
                              {isCompleted
                                ? "Completed"
                                : isCurrent
                                  ? "In progress"
                                  : "Up next"}
                            </span>
                          </span>
                        </button>
                      </li>
                      {idx < STEPS.length - 1 && (
                        <li
                          aria-hidden="true"
                          className="mx-3 h-1 flex-1 overflow-hidden rounded-full bg-slate-200/90"
                        >
                          <div
                            className={`h-full rounded-full transition-all duration-500 ease-out ${
                              idx < step
                                ? "w-full bg-gradient-to-r from-[var(--status-success)] to-primary"
                                : "w-0 bg-primary"
                            }`}
                          />
                        </li>
                      )}
                    </Fragment>
                  );
                })}
              </ol>
            </nav>

            <h2
              ref={stepHeadingRef}
              tabIndex={-1}
              className="sr-only focus:outline-none"
            >
              Step {step + 1}: {currentStep.label}
            </h2>

            {serverError && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-xs font-medium text-destructive"
              >
                <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
                <span>{serverError}</span>
              </div>
            )}

            <form
              onSubmit={
                step < STEPS.length - 1
                  ? (e) => {
                      e.preventDefault();
                      void handleNext();
                    }
                  : handleSubmit(onSubmit)
              }
              className="space-y-5"
              noValidate
            >
              {/* Step 1: Profile, Academic & Contact Details */}
              {step === 0 && (
                <div className="space-y-4">
                  {/* Required Profile Photo Upload */}
                  <div>
                    <label htmlFor="photo" className={labelClass}>
                      Profile photo
                    </label>
                    <Controller
                      name="photo"
                      control={control}
                      render={({ field }) => (
                        <div className="flex items-center gap-4">
                          <div
                            className={`relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-dashed bg-muted/60 text-muted-foreground transition-colors ${
                              errors.photo
                                ? "border-destructive bg-destructive/5 text-destructive"
                                : "border-input"
                            }`}
                          >
                            {photoPreviewUrl ? (
                              <img
                                src={photoPreviewUrl}
                                alt="Profile photo preview"
                                className="size-full object-cover"
                              />
                            ) : (
                              <Camera className="size-6" aria-hidden="true" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                ref={photoInputRef}
                                id="photo"
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                aria-required="true"
                                aria-invalid={Boolean(errors.photo)}
                                aria-describedby={
                                  errors.photo ? "photo-error" : "photo-hint"
                                }
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  field.onChange(file);
                                  field.onBlur();
                                }}
                                className="sr-only"
                              />
                              <button
                                type="button"
                                onClick={() => photoInputRef.current?.click()}
                                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-input bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                              >
                                <Camera
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                                {photoPreviewUrl
                                  ? "Change photo"
                                  : "Upload photo"}
                              </button>
                              {photoPreviewUrl && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    field.onChange(undefined);
                                    if (photoInputRef.current) {
                                      photoInputRef.current.value = "";
                                    }
                                  }}
                                  className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-destructive"
                                >
                                  <X className="size-3.5" aria-hidden="true" />
                                  Remove
                                </button>
                              )}
                            </div>
                            <p
                              id="photo-hint"
                              className="text-xs text-muted-foreground"
                            >
                              JPG, PNG, or WebP (max 2 MB). Used for your ID
                              card and scanner greeting.
                            </p>
                          </div>
                        </div>
                      )}
                    />
                    {errors.photo && (
                      <p id="photo-error" className={errorClass}>
                        {errors.photo.message}
                      </p>
                    )}
                  </div>

                  {/* Full Name */}
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label htmlFor="first_name" className={labelClass}>
                        First name
                      </label>
                      <input
                        id="first_name"
                        autoComplete="given-name"
                        placeholder="Juan"
                        aria-required="true"
                        aria-invalid={Boolean(errors.first_name)}
                        aria-describedby={
                          errors.first_name ? "first_name-error" : undefined
                        }
                        className={inputClass}
                        {...register("first_name")}
                      />
                      {errors.first_name && (
                        <p id="first_name-error" className={errorClass}>
                          {errors.first_name.message}
                        </p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="middle_name" className={labelClass}>
                        Middle name{" "}
                        <span className="font-normal text-muted-foreground">
                          (opt.)
                        </span>
                      </label>
                      <input
                        id="middle_name"
                        autoComplete="additional-name"
                        placeholder="Santos"
                        aria-invalid={Boolean(errors.middle_name)}
                        aria-describedby={
                          errors.middle_name ? "middle_name-error" : undefined
                        }
                        className={inputClass}
                        {...register("middle_name")}
                      />
                      {errors.middle_name && (
                        <p id="middle_name-error" className={errorClass}>
                          {errors.middle_name.message}
                        </p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="last_name" className={labelClass}>
                        Last name
                      </label>
                      <input
                        id="last_name"
                        autoComplete="family-name"
                        placeholder="Dela Cruz"
                        aria-required="true"
                        aria-invalid={Boolean(errors.last_name)}
                        aria-describedby={
                          errors.last_name ? "last_name-error" : undefined
                        }
                        className={inputClass}
                        {...register("last_name")}
                      />
                      {errors.last_name && (
                        <p id="last_name-error" className={errorClass}>
                          {errors.last_name.message}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Academic Details */}
                  <div>
                    <label htmlFor="school" className={labelClass}>
                      School / University
                    </label>
                    <Controller
                      name="school"
                      control={control}
                      render={({ field }) => (
                        <SearchableSelect
                          id="school"
                          options={SCHOOL_OPTIONS}
                          value={field.value}
                          onChange={field.onChange}
                          onBlur={field.onBlur}
                          placeholder="Search or select school..."
                          otherPlaceholder="Enter your school / university"
                          invalid={Boolean(errors.school)}
                          required
                          describedBy={
                            errors.school ? "school-error" : undefined
                          }
                          inputClassName={inputClass}
                        />
                      )}
                    />
                    {errors.school && (
                      <p id="school-error" className={errorClass}>
                        {errors.school.message}
                      </p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="course" className={labelClass}>
                      Course / Program
                    </label>
                    <Controller
                      name="course"
                      control={control}
                      render={({ field }) => (
                        <SearchableSelect
                          id="course"
                          options={COURSE_OPTIONS}
                          value={field.value}
                          onChange={field.onChange}
                          onBlur={field.onBlur}
                          placeholder="Search or select course..."
                          otherPlaceholder="Enter your course / program"
                          invalid={Boolean(errors.course)}
                          required
                          describedBy={
                            errors.course ? "course-error" : undefined
                          }
                          inputClassName={inputClass}
                        />
                      )}
                    />
                    {errors.course && (
                      <p id="course-error" className={errorClass}>
                        {errors.course.message}
                      </p>
                    )}
                  </div>

                  {/* Assigned Office / Division */}
                  <div>
                    <label htmlFor="office_id" className={labelClass}>
                      Assigned Office / Division
                    </label>
                    <select
                      id="office_id"
                      aria-required="true"
                      aria-invalid={Boolean(errors.office_id)}
                      aria-describedby={
                        errors.office_id ? "office_id-error" : undefined
                      }
                      disabled={officesQuery.isPending}
                      className={`${inputClass} cursor-pointer disabled:cursor-not-allowed disabled:opacity-60`}
                      {...register("office_id", { valueAsNumber: true })}
                    >
                      <option value={0}>
                        {officesQuery.isPending
                          ? "Loading offices..."
                          : "Select assigned office / division..."}
                      </option>
                      {(officesQuery.data ?? []).map((office) => (
                        <option key={office.id} value={office.id}>
                          {office.name}
                        </option>
                      ))}
                    </select>
                    {officesQuery.isError && (
                      <p className={errorClass}>
                        Unable to load offices. Please refresh and try again.
                      </p>
                    )}
                    {errors.office_id && (
                      <p id="office_id-error" className={errorClass}>
                        {errors.office_id.message}
                      </p>
                    )}
                  </div>

                  {/* Contact Number */}
                  <div>
                    <label htmlFor="contact_number" className={labelClass}>
                      Contact number{" "}
                      <span className="font-normal text-muted-foreground">
                        (opt.)
                      </span>
                    </label>
                    <Controller
                      name="contact_number"
                      control={control}
                      render={({ field }) => (
                        <PhoneInput
                          id="contact_number"
                          value={field.value ?? ""}
                          onChange={field.onChange}
                          onBlur={field.onBlur}
                          invalid={Boolean(errors.contact_number)}
                          describedBy={
                            errors.contact_number
                              ? "contact_number-error"
                              : undefined
                          }
                        />
                      )}
                    />
                    {errors.contact_number && (
                      <p id="contact_number-error" className={errorClass}>
                        {errors.contact_number.message}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Step 2: OJT Schedule & Account */}
              {step === 1 && (
                <div className="space-y-4">
                  {/* OJT Schedule */}
                  <div>
                    <label htmlFor="required_hours" className={labelClass}>
                      Required OJT hours
                    </label>
                    <input
                      id="required_hours"
                      type="number"
                      min={1}
                      max={5000}
                      placeholder="500"
                      aria-required="true"
                      aria-invalid={Boolean(errors.required_hours)}
                      aria-describedby={
                        errors.required_hours
                          ? "required_hours-error"
                          : undefined
                      }
                      className={`${inputClass} tabular-nums`}
                      {...register("required_hours", { valueAsNumber: true })}
                    />
                    {errors.required_hours && (
                      <p id="required_hours-error" className={errorClass}>
                        {errors.required_hours.message}
                      </p>
                    )}
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="start_date" className={labelClass}>
                        OJT start date
                      </label>
                      <input
                        id="start_date"
                        type="date"
                        aria-required="true"
                        aria-invalid={Boolean(errors.start_date)}
                        aria-describedby={
                          errors.start_date ? "start_date-error" : undefined
                        }
                        className={`${inputClass} tabular-nums`}
                        {...register("start_date")}
                      />
                      {errors.start_date && (
                        <p id="start_date-error" className={errorClass}>
                          {errors.start_date.message}
                        </p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="expected_end_date" className={labelClass}>
                        Expected end date{" "}
                        <span className="font-normal text-muted-foreground">
                          (opt.)
                        </span>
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
                        className={`${inputClass} tabular-nums`}
                        {...register("expected_end_date")}
                      />
                      {errors.expected_end_date && (
                        <p id="expected_end_date-error" className={errorClass}>
                          {errors.expected_end_date.message}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Account Credentials */}
                  <div className="space-y-4 border-t border-border/70 pt-4">
                    <div>
                      <label htmlFor="email" className={labelClass}>
                        Email address
                      </label>
                      <input
                        id="email"
                        type="email"
                        autoComplete="email"
                        placeholder="name@example.com"
                        aria-required="true"
                        aria-invalid={Boolean(errors.email)}
                        aria-describedby={
                          errors.email ? "email-error" : undefined
                        }
                        className={inputClass}
                        {...register("email")}
                      />
                      {errors.email && (
                        <p id="email-error" className={errorClass}>
                          {errors.email.message}
                        </p>
                      )}
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="password" className={labelClass}>
                          Password
                        </label>
                        <div className="relative">
                          <input
                            id="password"
                            type={showPassword ? "text" : "password"}
                            autoComplete="new-password"
                            placeholder="Min. 8 characters"
                            aria-required="true"
                            aria-invalid={Boolean(errors.password)}
                            aria-describedby={
                              errors.password ? "password-error" : undefined
                            }
                            className={`${inputClass} pr-11`}
                            {...register("password")}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={
                              showPassword ? "Hide password" : "Show password"
                            }
                            className="absolute top-1/2 right-1 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                          >
                            {showPassword ? (
                              <EyeOff className="size-4" />
                            ) : (
                              <Eye className="size-4" />
                            )}
                          </button>
                        </div>
                        {errors.password && (
                          <p id="password-error" className={errorClass}>
                            {errors.password.message}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="password_confirmation"
                          className={labelClass}
                        >
                          Confirm password
                        </label>
                        <div className="relative">
                          <input
                            id="password_confirmation"
                            type={showConfirmPassword ? "text" : "password"}
                            autoComplete="new-password"
                            placeholder="Re-enter password"
                            aria-required="true"
                            aria-invalid={Boolean(errors.password_confirmation)}
                            aria-describedby={
                              errors.password_confirmation
                                ? "password_confirmation-error"
                                : undefined
                            }
                            className={`${inputClass} pr-11`}
                            {...register("password_confirmation")}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setShowConfirmPassword((prev) => !prev)
                            }
                            aria-label={
                              showConfirmPassword
                                ? "Hide password confirmation"
                                : "Show password confirmation"
                            }
                            className="absolute top-1/2 right-1 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                          >
                            {showConfirmPassword ? (
                              <EyeOff className="size-4" />
                            ) : (
                              <Eye className="size-4" />
                            )}
                          </button>
                        </div>
                        {errors.password_confirmation && (
                          <p
                            id="password_confirmation-error"
                            className={errorClass}
                          >
                            {errors.password_confirmation.message}
                          </p>
                        )}
                      </div>
                    </div>

                    <PasswordRequirements control={control} />
                  </div>
                </div>
              )}

              {/* Stepper Action Buttons */}
              <div className="flex items-center gap-3 border-t border-border/70 pt-5">
                {step > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleBack}
                    disabled={isSubmitting}
                    className="h-10 flex-1 rounded-lg border-input bg-card text-foreground hover:bg-muted"
                  >
                    <ArrowLeft className="size-4" />
                    Back
                  </Button>
                )}

                {step < STEPS.length - 1 ? (
                  <Button
                    type="submit"
                    className="h-10 flex-1 rounded-lg hover:bg-primary/90"
                  >
                    Continue
                    <ArrowRight className="size-4" />
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    className="h-10 flex-1 rounded-lg hover:bg-primary/90"
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        Submitting...
                      </>
                    ) : (
                      <>
                        <UserPlus className="size-4" />
                        Submit registration
                      </>
                    )}
                  </Button>
                )}
              </div>
            </form>

            <p className="mt-5 text-center text-xs text-muted-foreground">
              Already have an account?{" "}
              <Link
                to="/login"
                viewTransition
                className="font-semibold text-primary underline-offset-4 hover:text-primary/80 hover:underline"
              >
                Sign in
              </Link>
            </p>
          </div>
        </div>
      </section>

      {/* Right 50% — Deep DSWD Institutional Blue Panel */}
      <section className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-b from-[#0A2463] via-[#0B2D7A] to-[#081D4F] px-10 pt-9 pb-6 text-white lg:flex lg:h-full lg:w-1/2 xl:px-14 xl:pt-11 xl:pb-8">
        {/* Top DSWD tricolor signature line */}
        <div
          aria-hidden="true"
          className="absolute top-0 right-0 left-0 flex h-1.5"
        >
          <div className="w-[56%] bg-[var(--dswd-primary)]" />
          <div className="w-[28%] bg-[var(--dswd-red)]" />
          <div className="w-[16%] bg-[var(--dswd-yellow)]" />
        </div>

        <div className="relative z-10 max-w-md shrink-0">
          <p
            aria-hidden="true"
            className="text-2xl leading-[1.15] font-bold tracking-[-0.03em] text-balance text-white xl:text-[30px]"
          >
            Intern Registration
          </p>
          <p className="mt-2 text-xs leading-relaxed text-[var(--kiosk-text-bright)] xl:text-sm">
            Step {step + 1} of {STEPS.length} — {currentStep.description}
          </p>
        </div>

        <div className="relative z-10 flex min-h-0 flex-1 items-center justify-center py-2">
          <img
            src={registerIllustration}
            alt="Digital DSWD Intern QR Identification Card and Daily Time Record verification sheet"
            decoding="async"
            className="max-h-full w-full max-w-[480px] object-contain select-none"
          />
        </div>

        <div className="relative z-10 shrink-0 space-y-1">
          <p className="text-xs font-semibold text-white">
            OJT Daily Time Record System
          </p>
          <p className="text-xs text-[var(--kiosk-text-soft)]">
            Accounts require administrator approval before QR attendance is
            enabled.
          </p>
        </div>
      </section>
    </main>
  );
}
