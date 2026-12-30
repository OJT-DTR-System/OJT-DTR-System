import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { useAuth } from "@/app/providers/AuthProvider";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import {
  changePasswordSchema,
  type ChangePasswordFormValues,
} from "@/features/auth/schemas";
import { authApi } from "@/lib/api/endpoints/auth";
import { ApiError } from "@/lib/api/errors";
import { formatManilaDate } from "@/lib/date/manila";
import { shakeInvalidFields } from "@/lib/formShake";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "AD";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function SettingsPage() {
  const { user, logout } = useAuth();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const passwordFormRef = useRef<HTMLFormElement>(null);

  const {
    register,
    handleSubmit,
    reset,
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

  /* Allow the signed-in administrator to rotate their own password */
  const onChangePassword = async (values: ChangePasswordFormValues) => {
    setPasswordError(null);
    setPasswordSuccess(null);
    try {
      const response = await authApi.changePassword(values);
      reset();
      setPasswordOpen(false);
      setPasswordSuccess(response.message);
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
          shakeInvalidFields(passwordFormRef.current);
        }
        setPasswordError(error.message);
      } else {
        setPasswordError("Failed to update password. Please try again.");
      }
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title="Settings"
        description="Review your account profile, DSWD system defaults, and active session."
        actions={
          <Badge
            variant="outline"
            className="h-7 gap-1.5 rounded-lg bg-card px-2.5 text-xs font-medium capitalize text-muted-foreground shadow-xs"
          >
            <ShieldCheck className="size-3.5 text-primary" aria-hidden="true" />
            <span>{user?.role ?? "admin"}</span>
          </Badge>
        }
      />

      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-surface">
        <div className="border-b border-border/80 px-6 py-4">
          <h2 className="text-sm font-semibold text-foreground">
            Account Profile
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Your signed-in identity and access role in the OJT DTR System.
          </p>
        </div>

        <div className="p-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <span
              aria-hidden="true"
              className="inline-flex size-14 shrink-0 items-center justify-center rounded-full bg-accent text-base font-bold tracking-tight text-accent-foreground ring-2 ring-primary/15"
            >
              {getInitials(user?.name ?? "")}
            </span>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="truncate text-base font-semibold text-foreground">
                  {user?.name ?? "Administrator"}
                </h3>
                {user?.role && (
                  <span className="inline-flex items-center rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-semibold capitalize text-accent-foreground">
                    {user.role}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium capitalize text-emerald-700 ring-1 ring-emerald-600/20">
                  <span className="size-1.5 rounded-full bg-emerald-600" />
                  {user?.account_status ?? "active"}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">{user?.email}</p>
            </div>
          </div>

          <dl className="mt-6 grid gap-4 border-t border-border/80 pt-5 sm:grid-cols-3">
            <div className="rounded-lg bg-muted/45 px-3.5 py-3">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                <UserRound className="size-3.5" />
                Full Name
              </dt>
              <dd className="mt-1 truncate text-xs font-semibold text-foreground">
                {user?.name ?? "—"}
              </dd>
            </div>

            <div className="rounded-lg bg-muted/45 px-3.5 py-3">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                <Mail className="size-3.5" />
                Email Address
              </dt>
              <dd className="mt-1 truncate text-xs font-semibold text-foreground">
                {user?.email ?? "—"}
              </dd>
            </div>

            <div className="rounded-lg bg-muted/45 px-3.5 py-3">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                <Clock className="size-3.5" />
                Account Created
              </dt>
              <dd className="mt-1 text-xs font-semibold text-foreground">
                {user?.created_at ? formatManilaDate(user.created_at) : "—"}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-surface">
          <div className="border-b border-border/80 px-6 py-4">
            <h2 className="text-sm font-semibold text-foreground">
              System Defaults
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Authoritative settings enforced by the backend service.
            </p>
          </div>
          <dl className="divide-y divide-border/70 px-6">
            <div className="flex items-center justify-between gap-4 py-3.5">
              <dt className="flex items-center gap-2 text-xs text-muted-foreground">
                <Globe className="size-3.5 text-primary" />
                Official Timezone
              </dt>
              <dd className="text-xs font-semibold text-foreground">
                Asia/Manila (UTC+8)
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3.5">
              <dt className="flex items-center gap-2 text-xs text-muted-foreground">
                <Bell className="size-3.5 text-primary" />
                Notification Alerts
              </dt>
              <dd className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                Coming soon
              </dd>
            </div>
          </dl>
        </section>

        <section className="flex flex-col justify-between overflow-hidden rounded-xl border border-border bg-card shadow-surface">
          <div>
            <div className="border-b border-border/80 px-6 py-4">
              <h2 className="text-sm font-semibold text-foreground">
                Session &amp; Security
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Manage your active authentication token on this browser.
              </p>
            </div>
            <div className="flex items-start gap-3 px-6 py-4">
              <span
                aria-hidden="true"
                className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground"
              >
                <ShieldCheck className="size-4" />
              </span>
              <div>
                <p className="text-xs font-semibold text-foreground">
                  Authenticated Admin Session
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Sign out when stepping away from a shared workstation.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/80 bg-muted/30 px-6 py-3.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="cursor-pointer"
              onClick={() => {
                setPasswordError(null);
                setPasswordSuccess(null);
                if (passwordOpen) {
                  reset();
                }
                setPasswordOpen((prev) => !prev);
              }}
            >
              <KeyRound className="size-3.5" />
              Change password
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="cursor-pointer"
              onClick={() => void logout()}
            >
              <LogOut className="size-3.5" />
              Sign out
            </Button>
          </div>

          {passwordSuccess && (
            <div
              role="status"
              className="flex items-center gap-2 border-t border-emerald-200 bg-emerald-50 px-6 py-2.5 text-xs text-emerald-800"
            >
              <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" />
              <span>{passwordSuccess}</span>
            </div>
          )}

          {passwordOpen && (
            <form
              ref={passwordFormRef}
              onSubmit={(event) => {
                const form = event.currentTarget;
                void handleSubmit(onChangePassword, () =>
                  shakeInvalidFields(form),
                )(event);
              }}
              className="space-y-3 border-t border-border/80 bg-card px-6 py-4"
              noValidate
            >
              {passwordError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800"
                >
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-red-600" />
                  <span>{passwordError}</span>
                </div>
              )}
              <div>
                <label
                  htmlFor="admin-current-password"
                  className="mb-1 block text-xs font-medium text-foreground"
                >
                  Current password
                </label>
                <div data-shake-group="" className="relative">
                  <input
                    id="admin-current-password"
                    type={showCurrentPw ? "text" : "password"}
                    autoComplete="current-password"
                    aria-invalid={Boolean(errors.current_password)}
                    aria-describedby={
                      errors.current_password
                        ? "admin-current-password-error"
                        : undefined
                    }
                    className="h-9 w-full rounded-lg border border-input bg-card px-3 pr-9 text-xs text-foreground transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15"
                    {...register("current_password")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPw((prev) => !prev)}
                    aria-label={showCurrentPw ? "Hide current password" : "Show current password"}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
                  >
                    {showCurrentPw ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                  </button>
                </div>
                <FieldError
                  id="admin-current-password-error"
                  message={errors.current_password?.message}
                />
              </div>
              <div>
                <label
                  htmlFor="admin-new-password"
                  className="mb-1 block text-xs font-medium text-foreground"
                >
                  New password
                </label>
                <div data-shake-group="" className="relative">
                  <input
                    id="admin-new-password"
                    type={showNewPw ? "text" : "password"}
                    autoComplete="new-password"
                    aria-invalid={Boolean(errors.password)}
                    aria-describedby={
                      errors.password ? "admin-new-password-error" : undefined
                    }
                    className="h-9 w-full rounded-lg border border-input bg-card px-3 pr-9 text-xs text-foreground transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15"
                    {...register("password")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPw((prev) => !prev)}
                    aria-label={showNewPw ? "Hide new password" : "Show new password"}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
                  >
                    {showNewPw ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                  </button>
                </div>
                <FieldError
                  id="admin-new-password-error"
                  message={errors.password?.message}
                />
              </div>
              <div>
                <label
                  htmlFor="admin-confirm-password"
                  className="mb-1 block text-xs font-medium text-foreground"
                >
                  Confirm new password
                </label>
                <div data-shake-group="" className="relative">
                  <input
                    id="admin-confirm-password"
                    type={showConfirmPw ? "text" : "password"}
                    autoComplete="new-password"
                    aria-invalid={Boolean(errors.password_confirmation)}
                    aria-describedby={
                      errors.password_confirmation
                        ? "admin-confirm-password-error"
                        : undefined
                    }
                    className="h-9 w-full rounded-lg border border-input bg-card px-3 pr-9 text-xs text-foreground transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 aria-invalid:border-destructive aria-invalid:bg-destructive/5 aria-invalid:focus:border-destructive aria-invalid:focus:ring-destructive/15"
                    {...register("password_confirmation")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPw((prev) => !prev)}
                    aria-label={showConfirmPw ? "Hide confirm password" : "Show confirm password"}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
                  >
                    {showConfirmPw ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                  </button>
                </div>
                <FieldError
                  id="admin-confirm-password-error"
                  message={errors.password_confirmation?.message}
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="cursor-pointer"
                  onClick={() => {
                    reset();
                    setPasswordError(null);
                    setPasswordOpen(false);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isSubmitting}
                  className="cursor-pointer disabled:cursor-not-allowed"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      Updating...
                    </>
                  ) : (
                    "Save password"
                  )}
                </Button>
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
