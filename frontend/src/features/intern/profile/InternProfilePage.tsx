import { useQuery } from "@tanstack/react-query";
import { AlertCircle, RefreshCw } from "lucide-react";
import { useAuth } from "@/app/providers/AuthProvider";
import { EmptyState } from "@/components/common/EmptyState";
import { InternIdCardPreview } from "@/components/common/InternIdCardPreview";
import { StatusBadge } from "@/components/common/StatusBadge";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { qrApi } from "@/lib/api/endpoints/qr";
import { ApiError } from "@/lib/api/errors";
import { formatManilaDate, formatManilaDateTime } from "@/lib/date/manila";

/* Intern profile page showing own Intern ID number, OJT metadata, and scannable QR code */
export function InternProfilePage() {
  const { user } = useAuth();
  const profile = user?.intern_profile;

  const qrQuery = useQuery({
    queryKey: ["intern", "me", "qr"],
    queryFn: () => qrApi.getInternOwnQr(),
  });

  if (qrQuery.isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-56" />
        <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
          <Skeleton className="h-96 rounded-2xl border border-border" />
          <Skeleton className="h-72 rounded-xl border border-border" />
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

  return (
    <div className="space-y-6">
      <div className="grid items-start gap-6 lg:grid-cols-[360px_1fr]">
        <div className="flex justify-center lg:justify-start">
          <InternIdCardPreview card={card} />
        </div>

        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-surface">
          <div className="border-b border-border px-4 py-3">
            <h2 className="text-sm font-semibold text-foreground">
              Intern Details
            </h2>
            <p className="text-xs text-muted-foreground">
              Contact your DSWD administrator if any profile details need
              updating or if your QR code needs to be replaced.
            </p>
          </div>

          <dl className="divide-y divide-border/70 px-4 text-xs">
            <div className="flex items-center justify-between gap-2 py-3">
              <dt className="text-muted-foreground">Intern ID number</dt>
              <dd className="font-mono font-semibold tabular-nums text-foreground">
                {card.intern_code ?? "—"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-3">
              <dt className="text-muted-foreground">Full name</dt>
              <dd className="font-medium text-foreground">{card.full_name}</dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-3">
              <dt className="text-muted-foreground">Email address</dt>
              <dd className="text-right text-foreground">
                {user?.email ?? "—"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-3">
              <dt className="text-muted-foreground">Contact number</dt>
              <dd className="tabular-nums text-foreground">
                {profile?.contact_number || "—"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-3">
              <dt className="text-muted-foreground">School</dt>
              <dd className="text-right text-foreground">{card.school}</dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-3">
              <dt className="text-muted-foreground">Course / Program</dt>
              <dd className="text-right text-foreground">{card.course}</dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-3">
              <dt className="text-muted-foreground">Required OJT hours</dt>
              <dd className="font-medium tabular-nums text-foreground">
                {profile ? `${profile.required_hours} hrs` : "—"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-3">
              <dt className="text-muted-foreground">OJT start date</dt>
              <dd className="tabular-nums text-foreground">
                {formatManilaDate(profile?.start_date)}
              </dd>
            </div>
            {profile?.expected_end_date && (
              <div className="flex items-center justify-between gap-2 py-3">
                <dt className="text-muted-foreground">Expected end date</dt>
                <dd className="tabular-nums text-foreground">
                  {formatManilaDate(profile.expected_end_date)}
                </dd>
              </div>
            )}
            <div className="flex items-center justify-between gap-2 py-3">
              <dt className="text-muted-foreground">OJT status</dt>
              <dd>
                {profile ? <StatusBadge status={profile.ojt_status} /> : "—"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-3">
              <dt className="text-muted-foreground">QR pass issued</dt>
              <dd className="tabular-nums text-foreground">
                {activeQr
                  ? formatManilaDateTime(activeQr.issued_at)
                  : "Not active"}
              </dd>
            </div>
          </dl>

          {!activeQr && (
            <div className="mx-4 mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Your QR code is currently inactive or revoked. Please contact your
              DSWD administrator to issue a replacement pass.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
