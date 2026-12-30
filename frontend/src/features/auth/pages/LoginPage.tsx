import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, Eye, EyeOff, Loader2, LogIn } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import dswdLogo from "@/assets/dswd-ojt-dtr-horizontal-logo.svg";
import loginBg from "@/assets/images/login-bg.jpg";
import { useAuth } from "@/app/providers/AuthProvider";
import { AnimatedCheck } from "@/components/ui/animated-check";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { loginSchema, type LoginFormValues } from "@/features/auth/schemas";
import { setAuthToken } from "@/lib/api/client";
import { authApi } from "@/lib/api/endpoints/auth";
import { ApiError } from "@/lib/api/errors";
import { shakeInvalidFields } from "@/lib/formShake";
import type { User } from "@/types/auth";

const SUCCESS_HOLD_MS = 700;

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-slate-50/70 px-3 py-1.5 text-sm text-foreground shadow-xs transition-colors placeholder:text-slate-400 hover:border-slate-400 focus:border-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/20";

export function LoginPage() {
  const { updateUser } = useAuth();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [serverErrorSeq, setServerErrorSeq] = useState(0);
  const [confirmedUser, setConfirmedUser] = useState<User | null>(null);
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
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      const { token, user } = await authApi.login(values);
      setAuthToken(token);
      setConfirmedUser(user);

      const destination = user.must_change_password
        ? "/change-password"
        : user.role === "admin"
          ? "/admin"
          : "/intern";

      const prefersReducedMotion =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const delay = prefersReducedMotion ? 0 : SUCCESS_HOLD_MS;

      redirectTimerRef.current = window.setTimeout(() => {
        updateUser(user);
        navigate(destination, {
          replace: true,
          viewTransition: true,
        });
      }, delay);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.accountStatus === "pending") {
          navigate("/pending-approval", {
            state: { email: values.email },
            viewTransition: true,
          });
          return;
        }
        setServerError(error.message);
      } else {
        setServerError("Unable to reach the server. Please try again.");
      }
      setServerErrorSeq((seq) => seq + 1);
    }
  };

  const firstName = confirmedUser?.name.trim().split(/\s+/)[0] ?? "";

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#172554] px-4 py-6">
      {/* Full-bleed background photo */}
      <img
        src={loginBg}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover"
      />

      {/* Dark navy/DSWD scrim for crisp contrast */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-br from-[#0f172a]/85 via-[#172554]/78 to-[#003DA5]/68"
      />

      {/* DSWD tricolor overlapping wave ribbon — bottom-left */}
      <svg
        aria-hidden="true"
        viewBox="0 0 800 260"
        preserveAspectRatio="none"
        className="pointer-events-none absolute bottom-0 left-0 z-[2] h-32 w-[85%] opacity-90 sm:h-40 sm:w-[65%] lg:h-48 lg:w-[46%]"
      >
        <path d="M300,115 C460,155 620,210 800,260 L300,260 Z" fill="#FCD116" />
        <path
          d="M0,45 C180,15 360,85 560,215 C610,242 660,255 710,260 L0,260 Z"
          fill="#ED1C24"
        />
        <path
          d="M0,145 C165,68 365,92 530,195 C590,232 640,250 695,260 L0,260 Z"
          fill="#0A3A8A"
        />
        <path
          d="M60,260 C195,128 395,115 545,205 C600,238 645,252 695,260 Z"
          fill="#1450B8"
        />
      </svg>

      {/* Floating Login Card */}
      <section className="relative z-10 w-full max-w-[380px] overflow-hidden rounded-xl border border-white/15 bg-white shadow-2xl shadow-slate-950/35">
        {/* Top DSWD tricolor strip */}
        <div aria-hidden="true" className="flex h-1 w-full">
          <div className="w-[56%] bg-[var(--dswd-primary)]" />
          <div className="w-[28%] bg-[var(--dswd-red)]" />
          <div className="w-[16%] bg-[var(--dswd-yellow)]" />
        </div>

        <div className="px-5 py-5 sm:px-6">
          {/* Brand header */}
          <div className="mb-4 flex flex-col items-center border-b border-slate-200/70 pb-3.5 text-center">
            <img
              src={dswdLogo}
              alt="Department of Social Welfare and Development"
              className="mb-2 h-14 w-auto object-contain"
            />
            <h1 className="mt-1 text-xl font-bold tracking-[-0.02em] text-foreground">
              Sign in
            </h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Enter your email and password to access your portal.
            </p>
          </div>

          {confirmedUser ? (
            <div
              role="status"
              aria-live="polite"
              className="flex flex-col items-center py-6 text-center animate-in fade-in duration-200"
            >
              <AnimatedCheck size="md" className="mb-3.5" />
              <p className="text-base font-semibold tracking-tight text-foreground">
                {firstName ? `Welcome back, ${firstName}` : "Signed in"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {confirmedUser.must_change_password
                  ? "Redirecting to update your password..."
                  : "Opening your portal..."}
              </p>
            </div>
          ) : (
            <>
              {serverError && (
                <div
                  key={serverErrorSeq}
                  role="alert"
                  className="animate-field-shake mb-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800"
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
                className="space-y-2.5"
                noValidate
              >
                <div>
                  <label
                    htmlFor="email"
                    className="mb-1 block text-xs font-medium text-foreground"
                  >
                    Email address
                  </label>
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="name@example.com"
                    disabled={isSubmitting}
                    aria-invalid={Boolean(errors.email)}
                    aria-describedby={errors.email ? "email-error" : undefined}
                    className={inputClass}
                    {...register("email")}
                  />
                  <FieldError id="email-error" message={errors.email?.message} />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label
                      htmlFor="password"
                      className="block text-xs font-medium text-foreground"
                    >
                      Password
                    </label>
                    <Link
                      to="/forgot-password"
                      viewTransition
                      className="cursor-pointer text-[11px] font-medium text-primary hover:underline"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <div data-shake-group="" className="relative">
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="••••••••"
                      disabled={isSubmitting}
                      aria-invalid={Boolean(errors.password)}
                      aria-describedby={
                        errors.password ? "password-error" : undefined
                      }
                      className={`${inputClass} pr-9`}
                      {...register("password")}
                    />
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {showPassword ? (
                        <EyeOff className="size-4" />
                      ) : (
                        <Eye className="size-4" />
                      )}
                    </button>
                  </div>
                  <FieldError
                    id="password-error"
                    message={errors.password?.message}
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
                      Signing in...
                    </>
                  ) : (
                    <>
                      <LogIn className="size-4" />
                      Sign in
                    </>
                  )}
                </Button>
              </form>

              <p className="mt-3.5 text-center text-xs text-muted-foreground">
                New OJT intern?{" "}
                <Link
                  to="/register"
                  viewTransition
                  className="font-medium text-primary hover:underline"
                >
                  Create an account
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
