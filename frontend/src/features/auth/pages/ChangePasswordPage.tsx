import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  ShieldAlert,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import dswdLogo from "@/assets/dswd-ojt-dtr-horizontal-logo.svg";
import loginBg from "@/assets/images/login-bg.jpg";
import { useAuth } from "@/app/providers/AuthProvider";
import { AnimatedCheck } from "@/components/ui/animated-check";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import {
  changePasswordSchema,
  type ChangePasswordFormValues,
} from "@/features/auth/schemas";
import { authApi } from "@/lib/api/endpoints/auth";
import { ApiError } from "@/lib/api/errors";
import { shakeInvalidFields } from "@/lib/formShake";

const SUCCESS_HOLD_MS = 700;

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-slate-50/70 px-3 py-1.5 text-sm text-foreground shadow-xs transition-colors placeholder:text-slate-400 hover:border-slate-400 focus:border-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary/20 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/20";

export function ChangePasswordPage() {
  const { user, logout, updateUser } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [passwordUpdated, setPasswordUpdated] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const redirectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current !== null) {
        window.clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      current_password: "",
      password: "",
      password_confirmation: "",
    },
  });

  /* Replace the admin-issued temporary password, show confirmation check, then enter the portal */
  const onSubmit = async (values: ChangePasswordFormValues) => {
    setServerError(null);
    try {
      const response = await authApi.changePassword(values);
      setPasswordUpdated(true);

      const prefersReducedMotion =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const delay = prefersReducedMotion ? 0 : SUCCESS_HOLD_MS;

      redirectTimerRef.current = window.setTimeout(() => {
        updateUser(response.user);
        navigate(response.user.role === "admin" ? "/admin" : "/intern", {
          replace: true,
          viewTransition: true,
        });
      }, delay);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.errors) {
          for (const [field, messages] of Object.entries(error.errors)) {
            const firstMessage = messages[0];
            if (firstMessage) {
              setError(field as keyof ChangePasswordFormValues, {
                type: "server",
                message: firstMessage,
              });
            }
          }
          shakeInvalidFields(formRef.current);
        }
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

      <section className="relative z-10 w-full max-w-[400px] overflow-hidden rounded-xl border border-white/15 bg-white shadow-2xl shadow-slate-950/35">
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
              Set a New Password
            </h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {user?.email ? `Signed in as ${user.email}` : "Password update required."}
            </p>
          </div>

          {passwordUpdated ? (
            <div
              role="status"
              aria-live="polite"
              className="flex flex-col items-center py-6 text-center animate-in fade-in duration-200"
            >
              <AnimatedCheck size="md" className="mb-3.5" />
              <p className="text-base font-semibold tracking-tight text-foreground">
                Password updated
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Opening your portal...
              </p>
            </div>
          ) : (
            <>
              <div className="mb-3.5 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600" />
                <span>
                  Your password was reset by an administrator. Choose a new password
                  (at least 8 characters) before accessing your portal.
                </span>
              </div>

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
                ref={formRef}
                onSubmit={(event) => {
                  const form = event.currentTarget;
                  void handleSubmit(onSubmit, () => shakeInvalidFields(form))(event);
                }}
                className="space-y-3"
                noValidate
              >
                <div>
                  <label
                    htmlFor="current_password"
                    className="mb-1 block text-xs font-medium text-foreground"
                  >
                    Temporary password
                  </label>
                  <div data-shake-group="" className="relative">
                    <input
                      id="current_password"
                      type={showCurrent ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="Enter temporary password"
                      aria-invalid={Boolean(errors.current_password)}
                      aria-describedby={
                        errors.current_password
                          ? "current_password-error"
                          : undefined
                      }
                      className={`${inputClass} pr-9`}
                      {...register("current_password")}
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrent((prev) => !prev)}
                      aria-label={showCurrent ? "Hide temporary password" : "Show temporary password"}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
                    >
                      {showCurrent ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                  <FieldError
                    id="current_password-error"
                    message={errors.current_password?.message}
                  />
                </div>

                <div>
                  <label
                    htmlFor="new_password"
                    className="mb-1 block text-xs font-medium text-foreground"
                  >
                    New password
                  </label>
                  <div data-shake-group="" className="relative">
                    <input
                      id="new_password"
                      type={showNew ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
                      aria-invalid={Boolean(errors.password)}
                      aria-describedby={
                        errors.password ? "new_password-error" : undefined
                      }
                      className={`${inputClass} pr-9`}
                      {...register("password")}
                    />
                    <button
                      type="button"
                      onClick={() => setShowNew((prev) => !prev)}
                      aria-label={showNew ? "Hide new password" : "Show new password"}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
                    >
                      {showNew ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                  <FieldError
                    id="new_password-error"
                    message={errors.password?.message}
                  />
                </div>

                <div>
                  <label
                    htmlFor="confirm_password"
                    className="mb-1 block text-xs font-medium text-foreground"
                  >
                    Confirm new password
                  </label>
                  <div data-shake-group="" className="relative">
                    <input
                      id="confirm_password"
                      type={showConfirm ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="Re-enter new password"
                      aria-invalid={Boolean(errors.password_confirmation)}
                      aria-describedby={
                        errors.password_confirmation
                          ? "confirm_password-error"
                          : undefined
                      }
                      className={`${inputClass} pr-9`}
                      {...register("password_confirmation")}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((prev) => !prev)}
                      aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
                    >
                      {showConfirm ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                  <FieldError
                    id="confirm_password-error"
                    message={errors.password_confirmation?.message}
                  />
                </div>

                <Button
                  type="submit"
                  className="mt-1 w-full cursor-pointer disabled:cursor-not-allowed"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Updating password...
                    </>
                  ) : (
                    <>
                      <KeyRound className="size-4" />
                      Update Password &amp; Continue
                    </>
                  )}
                </Button>
              </form>

              <div className="mt-3.5 flex justify-center">
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  <LogOut className="size-3.5" />
                  Sign out instead
                </button>
              </div>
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
