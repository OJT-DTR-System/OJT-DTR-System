import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, ArrowLeft, KeyRound, Loader2 } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import dswdLogo from "@/assets/dswd-ojt-dtr-horizontal-logo.svg";
import loginBg from "@/assets/images/login-bg.jpg";
import { AnimatedCheck } from "@/components/ui/animated-check";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import {
  forgotPasswordSchema,
  type ForgotPasswordFormValues,
} from "@/features/auth/schemas";
import { authApi } from "@/lib/api/endpoints/auth";
import { ApiError } from "@/lib/api/errors";
import { shakeInvalidFields } from "@/lib/formShake";

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-slate-50/70 px-3 py-1.5 text-sm text-foreground shadow-xs transition-colors placeholder:text-slate-400 hover:border-slate-400 focus:border-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary/20 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/20";

export function ForgotPasswordPage() {
  const [serverError, setServerError] = useState<string | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  /* Submit forgot-password request to notify the DSWD administrator in-app */
  const onSubmit = async (values: ForgotPasswordFormValues) => {
    setServerError(null);
    try {
      const response = await authApi.forgotPassword(values);
      setSubmittedMessage(response.message);
    } catch (error) {
      if (error instanceof ApiError) {
        setServerError(error.message);
      } else {
        setServerError("Unable to reach the server. Please try again.");
      }
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#172554] px-4 py-6">
      <img
        src={loginBg}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-br from-[#0f172a]/85 via-[#172554]/78 to-[#003DA5]/68"
      />

      <section className="relative z-10 w-full max-w-[390px] overflow-hidden rounded-xl border border-white/15 bg-white shadow-2xl shadow-slate-950/35">
        <div aria-hidden="true" className="flex h-1 w-full">
          <div className="w-[56%] bg-[var(--dswd-primary)]" />
          <div className="w-[28%] bg-[var(--dswd-red)]" />
          <div className="w-[16%] bg-[var(--dswd-yellow)]" />
        </div>

        <div className="px-5 py-5 sm:px-6">
          <div className="mb-4 flex flex-col items-center border-b border-slate-200/70 pb-3.5 text-center">
            <img
              src={dswdLogo}
              alt="Department of Social Welfare and Development"
              className="mb-2 h-14 w-auto object-contain"
            />
            <h1 className="mt-1 text-xl font-bold tracking-[-0.02em] text-foreground">
              Request Password Reset
            </h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Enter your registered email to notify the administrator.
            </p>
          </div>

          {submittedMessage ? (
            <div className="space-y-4">
              <div
                role="status"
                aria-live="polite"
                className="flex flex-col items-center py-2 text-center animate-in fade-in duration-200"
              >
                <AnimatedCheck size="md" className="mb-3" />
                <p className="text-sm font-semibold text-foreground">
                  Request submitted
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  {submittedMessage}
                </p>
              </div>

              <Link
                to="/login"
                viewTransition
                className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowLeft className="size-4" />
                Back to Sign in
              </Link>
            </div>
          ) : (
            <>
              {serverError && (
                <div
                  role="alert"
                  className="mb-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800"
                >
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-red-600" />
                  <span>{serverError}</span>
                </div>
              )}

              <form
                onSubmit={(event) => {
                  const form = event.currentTarget;
                  void handleSubmit(onSubmit, () => shakeInvalidFields(form))(
                    event,
                  );
                }}
                className="space-y-3"
                noValidate
              >
                <div>
                  <label
                    htmlFor="forgot-email"
                    className="mb-1 block text-xs font-medium text-foreground"
                  >
                    Email address
                  </label>
                  <input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    placeholder="name@example.com"
                    aria-invalid={Boolean(errors.email)}
                    aria-describedby={
                      errors.email ? "forgot-email-error" : undefined
                    }
                    className={inputClass}
                    {...register("email")}
                  />
                  <FieldError
                    id="forgot-email-error"
                    message={errors.email?.message}
                  />
                </div>

                <Button
                  type="submit"
                  className="w-full cursor-pointer disabled:cursor-not-allowed"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Sending request...
                    </>
                  ) : (
                    <>
                      <KeyRound className="size-4" />
                      Notify Administrator
                    </>
                  )}
                </Button>
              </form>

              <p className="mt-3.5 text-center text-xs text-muted-foreground">
                Remembered your password?{" "}
                <Link
                  to="/login"
                  viewTransition
                  className="cursor-pointer font-medium text-primary hover:underline"
                >
                  Back to Sign in
                </Link>
              </p>
            </>
          )}
        </div>

        <footer className="border-t border-slate-100 bg-slate-50/70 px-5 py-2.5 text-center text-[11px] text-slate-500">
          DSWD OJT Daily Time Record System
        </footer>
      </section>
    </main>
  );
}
