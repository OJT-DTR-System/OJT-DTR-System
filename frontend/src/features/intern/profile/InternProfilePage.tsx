import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Camera, Check, CheckCircle2, Copy, Loader2, RefreshCw, Upload } from "lucide-react";
import { useAuth } from "@/app/providers/AuthProvider";
import { EmptyState } from "@/components/common/EmptyState";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { InternLanyardIdCard } from "@/components/common/InternLanyardIdCard";
import { idTemplateApi } from "@/lib/api/endpoints/idTemplate";
import { internsApi } from "@/lib/api/endpoints/interns";
import { qrApi } from "@/lib/api/endpoints/qr";
import { ApiError } from "@/lib/api/errors";
import { formatManilaDate, formatManilaDateTime } from "@/lib/date/manila";
import { cn } from "@/lib/utils";

/* Intern profile page showing lanyard flip ID pass and structured OJT/profile details */
export function InternProfilePage() {
  const { user, refreshUser } = useAuth();
  const profile = user?.intern_profile;
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoNotice, setPhotoNotice] = useState<string | null>(null);

  /* Maintain object URL preview for selected profile photo and revoke on change/unmount */
  useEffect(() => {
    if (!selectedFile) {
      setPhotoPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPhotoPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const qrQuery = useQuery({
    queryKey: ["intern", "me", "qr"],
    queryFn: () => qrApi.getInternOwnQr(),
  });

  const templateQuery = useQuery({
    queryKey: ["intern", "id-template"],
    queryFn: () => idTemplateApi.getForIntern(),
    retry: false,
  });

  const uploadPhotoMutation = useMutation({
    mutationFn: (file: File) => internsApi.uploadOwnPhoto(file),
    onSuccess: async () => {
      setSelectedFile(null);
      setPhotoError(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      await Promise.all([
        refreshUser(),
        queryClient.invalidateQueries({ queryKey: ["intern", "me", "qr"] }),
      ]);
      setPhotoNotice("Profile photo uploaded. Contact an administrator if you need to replace it later.");
    },
    onError: (err) => {
      setPhotoError(
        err instanceof ApiError
          ? err.message
          : "Unable to upload photo right now. Please try again.",
      );
    },
  });

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setPhotoError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setSelectedFile(null);
      setPhotoError("Photo must be 2 MB or smaller (JPG, PNG, or WebP).");
      return;
    }
    setSelectedFile(file);
  }

  async function handleCopyInternId(code: string) {
    try {
      await navigator.clipboard?.writeText(code);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard unavailable in restricted browser context
    }
  }

  if (qrQuery.isPending) {
    return (
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_360px]">
        <Skeleton className="h-[420px] rounded-xl border border-border" />
        <div className="flex flex-col items-center lg:items-end">
          <Skeleton className="h-[510px] w-full max-w-[340px] rounded-2xl border border-border" />
        </div>
      </div>
    );
  }

  if (qrQuery.isError || !qrQuery.data) {
    return (
      <div className="rounded-xl border border-border bg-card shadow-surface">
        <EmptyState
          icon={AlertCircle}
          tone="error"
          title="Unable to load your ID & QR"
          description={
            qrQuery.error instanceof ApiError
              ? qrQuery.error.message
              : "Your QR attendance pass could not be loaded right now."
          }
          action={
            <Button
              variant="outline"
              size="sm"
              className="cursor-pointer disabled:cursor-not-allowed"
              onClick={() => void qrQuery.refetch()}
            >
              <RefreshCw className="size-3.5" />
              Try again
            </Button>
          }
        />
      </div>
    );
  }

  const card = qrQuery.data;
  const activeQr = card.qr_code?.is_active ? card.qr_code : null;
  const hasPhoto = Boolean(profile?.photo_url || card.photo_url);

  return (
    <div className="space-y-6">
      {photoNotice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/90 px-4 py-2.5 text-xs text-emerald-900"
        >
          <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <span>{photoNotice}</span>
        </div>
      )}

      {/* One-time ID photo upload card shown only when intern has no photo yet */}
      {!hasPhoto && (
        <section
          aria-labelledby="upload-photo-heading"
          className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 shadow-surface"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3.5">
              {/* Live object-cover preview matching registration */}
              <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-amber-300 bg-white">
                {photoPreviewUrl ? (
                  <img
                    src={photoPreviewUrl}
                    alt="Profile photo preview"
                    className="size-full object-cover"
                  />
                ) : (
                  <Camera className="size-6 text-amber-700/70" aria-hidden="true" />
                )}
              </div>

              <div className="min-w-0 space-y-1">
                <h2
                  id="upload-photo-heading"
                  className="text-sm font-semibold text-amber-950"
                >
                  Upload Your ID Photo
                </h2>
                <p className="text-xs leading-relaxed text-amber-900/90">
                  JPG, PNG, or WebP, max 2 MB. Once uploaded, only an administrator can replace it.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                aria-label="Choose profile photo"
                className="hidden"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploadPhotoMutation.isPending}
                onClick={() => fileInputRef.current?.click()}
                className="cursor-pointer bg-white disabled:cursor-not-allowed"
              >
                {photoPreviewUrl ? "Change photo" : "Choose photo"}
              </Button>
              {photoPreviewUrl && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={uploadPhotoMutation.isPending}
                  onClick={() => {
                    setSelectedFile(null);
                    setPhotoError(null);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  className="cursor-pointer text-amber-950 hover:bg-amber-100 disabled:cursor-not-allowed"
                >
                  Remove
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                disabled={!selectedFile || uploadPhotoMutation.isPending}
                onClick={() => selectedFile && uploadPhotoMutation.mutate(selectedFile)}
                className="cursor-pointer disabled:cursor-not-allowed"
              >
                {uploadPhotoMutation.isPending ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="size-3.5" aria-hidden="true" />
                )}
                {uploadPhotoMutation.isPending ? "Uploading…" : "Upload Photo"}
              </Button>
            </div>
          </div>

          {photoError && (
            <p role="alert" className="mt-2 text-xs font-medium text-destructive">
              {photoError}
            </p>
          )}
        </section>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_360px]">
        {/* Structured Intern Details panel (left on desktop) */}
        <section
          aria-labelledby="intern-details-heading"
          className="overflow-hidden rounded-xl border border-border bg-card shadow-surface"
        >
          {/* Identity header */}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4">
            <div className="min-w-0 space-y-1">
              <h1
                id="intern-details-heading"
                className="text-lg font-semibold tracking-tight text-foreground"
              >
                {card.full_name}
              </h1>

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
                <div className="inline-flex items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">ID</span>
                  <span className="font-mono text-[13px] font-semibold tabular-nums text-foreground">
                    {card.intern_code ?? "—"}
                  </span>
                  {card.intern_code && (
                    <button
                      type="button"
                      onClick={() => void handleCopyInternId(card.intern_code!)}
                      className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                      aria-label="Copy Intern ID number"
                    >
                      {copiedId ? (
                        <>
                          <Check className="size-3 text-emerald-600" />
                          <span className="text-emerald-700">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="size-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {profile?.approved_at && (
                  <>
                    <span className="text-border" aria-hidden="true">
                      |
                    </span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      Approved {formatManilaDate(profile.approved_at)}
                    </span>
                  </>
                )}
              </div>
            </div>

            {profile && <StatusBadge status={profile.ojt_status} />}
          </div>

          {/* OJT program schedule terms */}
          <div className="grid grid-cols-1 divide-y divide-border border-b border-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="px-5 py-3">
              <p className="text-xs font-medium text-muted-foreground">
                Required OJT Hours
              </p>
              <p className="mt-0.5 text-[15px] font-semibold tabular-nums text-foreground">
                {profile ? `${profile.required_hours} hrs` : "—"}
              </p>
            </div>

            <div className="px-5 py-3">
              <p className="text-xs font-medium text-muted-foreground">
                OJT Start Date
              </p>
              <p className="mt-0.5 text-[15px] font-semibold tabular-nums text-foreground">
                {formatManilaDate(profile?.start_date)}
              </p>
            </div>

            <div className="px-5 py-3">
              <p className="text-xs font-medium text-muted-foreground">
                {profile?.completed_at ? "Completed Date" : "Expected End Date"}
              </p>
              <p
                className={cn(
                  "mt-0.5 text-[15px] tabular-nums",
                  profile?.completed_at || profile?.expected_end_date
                    ? "font-semibold text-foreground"
                    : "font-normal text-muted-foreground",
                )}
              >
                {profile?.completed_at
                  ? formatManilaDate(profile.completed_at)
                  : profile?.expected_end_date
                    ? formatManilaDate(profile.expected_end_date)
                    : "Not set"}
              </p>
            </div>
          </div>

          {/* Academic and contact information */}
          <div className="border-b border-border px-5 py-3.5">
            <h3 className="text-[13px] font-semibold text-foreground">
              Academic &amp; Contact Information
            </h3>

            <dl className="mt-2 divide-y divide-border/70">
              <div className="grid grid-cols-1 gap-0.5 py-2 first:pt-1 last:pb-0 sm:grid-cols-[152px_1fr] sm:items-baseline sm:gap-4">
                <dt className="text-xs font-medium text-muted-foreground">
                  School
                </dt>
                <dd className="text-sm font-medium text-foreground">
                  {card.school}
                </dd>
              </div>

              <div className="grid grid-cols-1 gap-0.5 py-2 last:pb-0 sm:grid-cols-[152px_1fr] sm:items-baseline sm:gap-4">
                <dt className="text-xs font-medium text-muted-foreground">
                  Course / Program
                </dt>
                <dd className="text-sm font-medium text-foreground">
                  {card.course}
                </dd>
              </div>

              <div className="grid grid-cols-1 gap-0.5 py-2 last:pb-0 sm:grid-cols-[152px_1fr] sm:items-baseline sm:gap-4">
                <dt className="text-xs font-medium text-muted-foreground">
                  Email Address
                </dt>
                <dd className="break-all text-sm font-medium text-foreground">
                  {user?.email ?? "—"}
                </dd>
              </div>

              <div className="grid grid-cols-1 gap-0.5 py-2 last:pb-0 sm:grid-cols-[152px_1fr] sm:items-baseline sm:gap-4">
                <dt className="text-xs font-medium text-muted-foreground">
                  Contact Number
                </dt>
                <dd
                  className={cn(
                    "text-sm tabular-nums",
                    profile?.contact_number
                      ? "font-medium text-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {profile?.contact_number || "Not provided"}
                </dd>
              </div>
            </dl>
          </div>

          {/* QR attendance pass credential status */}
          <div className="px-5 py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[13px] font-semibold text-foreground">
                Attendance Pass
              </h3>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 text-xs font-medium",
                  activeQr ? "text-emerald-700" : "text-amber-700",
                )}
              >
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    activeQr ? "bg-emerald-600" : "bg-amber-500",
                  )}
                  aria-hidden="true"
                />
                {activeQr ? "Active for kiosk scanning" : "Inactive pass"}
              </span>
            </div>

            <dl className="mt-2 divide-y divide-border/70">
              <div className="grid grid-cols-1 gap-0.5 py-1.5 first:pt-1 last:pb-0 sm:grid-cols-[152px_1fr] sm:items-baseline sm:gap-4">
                <dt className="text-xs font-medium text-muted-foreground">
                  QR Pass Issued
                </dt>
                <dd
                  className={cn(
                    "text-sm tabular-nums",
                    activeQr
                      ? "font-medium text-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {activeQr
                    ? formatManilaDateTime(activeQr.issued_at)
                    : "Not active"}
                </dd>
              </div>

              {activeQr?.issued_by?.name && (
                <div className="grid grid-cols-1 gap-0.5 py-1.5 last:pb-0 sm:grid-cols-[152px_1fr] sm:items-baseline sm:gap-4">
                  <dt className="text-xs font-medium text-muted-foreground">
                    Issued By
                  </dt>
                  <dd className="text-sm font-medium text-foreground">
                    {activeQr.issued_by.name}
                  </dd>
                </div>
              )}
            </dl>

            {!activeQr && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs leading-relaxed text-amber-900"
              >
                Your QR code is currently inactive or revoked. Please contact
                your DSWD administrator to issue a replacement pass.
              </div>
            )}
          </div>

          {/* Quiet record maintenance footer */}
          <div className="border-t border-border bg-muted/50 px-5 py-2.5">
            <p className="text-xs text-muted-foreground">
              Need to update your profile details or replace your QR pass?
              Contact your DSWD OJT administrator.
            </p>
          </div>
        </section>

        {/* Lanyard ID card with click-to-flip interaction (right on desktop, top on mobile) */}
        <div className="order-first flex justify-center lg:order-last lg:justify-end">
          <InternLanyardIdCard
            card={card}
            profile={profile}
            template={templateQuery.data?.settings}
            customLogoUrl={templateQuery.data?.custom_logo_url ?? null}
          />
        </div>
      </div>
    </div>
  );
}
