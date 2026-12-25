import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Printer,
  QrCode,
  RefreshCw,
  ShieldAlert,
  X,
} from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { EmptyState } from "@/components/common/EmptyState";
import { InternLanyardIdCard } from "@/components/common/InternLanyardIdCard";
import { StatusBadge } from "@/components/common/StatusBadge";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { idTemplateApi } from "@/lib/api/endpoints/idTemplate";
import { qrApi } from "@/lib/api/endpoints/qr";
import { ApiError } from "@/lib/api/errors";
import { formatManilaDateTime } from "@/lib/date/manila";

type DialogMode = "generate" | "replace" | "revoke" | null;

/* Admin ID card preview and QR lifecycle management (generate, replace, revoke, print) */
export function InternIdCardPage() {
  const { id } = useParams<{ id: string }>();
  const internId = Number(id);
  const isValidId = Number.isInteger(internId) && internId > 0;
  const queryClient = useQueryClient();

  const [notice, setNotice] = useState<string | null>(null);
  const [dialogMode, setDialogMode] = useState<DialogMode>(null);
  const [reason, setReason] = useState("");
  const [dialogError, setDialogError] = useState<string | null>(null);

  const idCardQuery = useQuery({
    queryKey: ["admin", "interns", internId, "id-card"],
    queryFn: () => qrApi.getAdminIdCard(internId),
    enabled: isValidId,
  });

  const templateQuery = useQuery({
    queryKey: ["admin", "id-template"],
    queryFn: () => idTemplateApi.get(),
    retry: false,
  });

  const replaceMutation = useMutation({
    mutationFn: (mutationReason: string) =>
      qrApi.replaceQr(internId, { reason: mutationReason }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["admin", "interns", internId, "id-card"],
      });
      const wasGenerate = dialogMode === "generate";
      setDialogMode(null);
      setReason("");
      setDialogError(null);
      const message = wasGenerate
        ? "A new active QR code has been issued for this intern."
        : "The previous QR code was revoked and a replacement QR code has been issued.";
      setNotice(message);
      toast.success({
        title: wasGenerate ? "QR code issued" : "QR code replaced",
        description: message,
      });
    },
    onError: (err) => {
      const message =
        err instanceof ApiError
          ? err.message
          : "Failed to issue a replacement QR code.";
      setDialogError(message);
      toast.error({ title: "QR update failed", description: message });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (mutationReason: string) =>
      qrApi.revokeQr(internId, { reason: mutationReason }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["admin", "interns", internId, "id-card"],
      });
      setDialogMode(null);
      setReason("");
      setDialogError(null);
      const message = "The active QR code has been revoked.";
      setNotice(message);
      toast.success({ title: "QR code revoked", description: message });
    },
    onError: (err) => {
      const message =
        err instanceof ApiError
          ? err.message
          : "Failed to revoke the active QR code.";
      setDialogError(message);
      toast.error({ title: "Revocation failed", description: message });
    },
  });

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

  if (idCardQuery.isPending) {
    return (
      <div className="space-y-4">
        <div className="h-4 w-32 animate-pulse rounded bg-slate-200/80" />
        <div className="h-8 w-64 animate-pulse rounded bg-slate-200/80" />
        <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
          <div className="h-96 animate-pulse rounded-2xl border border-border bg-card" />
          <div className="h-72 animate-pulse rounded-xl border border-border bg-card" />
        </div>
      </div>
    );
  }

  if (idCardQuery.isError || !idCardQuery.data) {
    return (
      <div className="space-y-3">
        <Link
          to={`/admin/interns/${internId}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          Back to Intern Profile
        </Link>
        <div className="rounded-xl border border-border bg-card shadow-surface">
          <EmptyState
            icon={AlertCircle}
            tone="error"
            title="Unable to load ID card"
            description={
              idCardQuery.error instanceof ApiError
                ? idCardQuery.error.message
                : "The intern ID card data could not be retrieved."
            }
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => void idCardQuery.refetch()}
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

  const card = idCardQuery.data;
  const activeQr = card.qr_code?.is_active ? card.qr_code : null;
  const isAccountActive = card.account_status === "active";
  const isMutating = replaceMutation.isPending || revokeMutation.isPending;

  const openDialog = (mode: Exclude<DialogMode, null>) => {
    setDialogError(null);
    setReason("");
    setDialogMode(mode);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link
          to={`/admin/interns/${internId}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          Back to Intern Profile
        </Link>

        <PageHeader
          title="Intern ID Card & QR"
          description={
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-foreground">
                {card.full_name}
              </span>
              {card.intern_code && (
                <span className="rounded-md border border-border bg-card px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-muted-foreground">
                  {card.intern_code}
                </span>
              )}
              <StatusBadge status={card.account_status} />
            </div>
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/admin/id-template"
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-white px-3 text-xs font-medium text-foreground transition-colors hover:bg-slate-50"
              >
                Customize Template
              </Link>
              <Button
                type="button"
                size="sm"
                disabled={!activeQr}
                onClick={() => window.print()}
              >
                <Printer className="size-3.5" />
                Print ID Card
              </Button>
            </div>
          }
        />
      </div>

      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3.5 py-2 text-xs text-emerald-800"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="rounded p-0.5 text-emerald-700 hover:bg-emerald-100"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[auto_1fr]">
        {/* Printable front & back lanyard ID preview styled by the active ID template */}
        <div className="flex justify-center overflow-x-auto xl:justify-start">
          <InternLanyardIdCard
            card={card}
            template={templateQuery.data?.settings}
            customLogoUrl={templateQuery.data?.custom_logo_url ?? null}
            mode="side-by-side"
            printable
            className="text-muted-foreground"
          />
        </div>

        {/* QR status and lifecycle controls */}
        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-surface">
          <div className="border-b border-border px-4 py-3">
            <h2 className="text-sm font-semibold text-foreground">
              QR Code Controls
            </h2>
            <p className="text-xs text-muted-foreground">
              Each intern has at most one active opaque QR code. Replacing or
              revoking takes effect immediately and is written to the audit log.
            </p>
          </div>

          <dl className="divide-y divide-border/70 px-4 text-xs">
            <div className="flex items-center justify-between gap-2 py-3">
              <dt className="text-muted-foreground">QR status</dt>
              <dd>
                {activeQr ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                    Active
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                    No active QR
                  </span>
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-3">
              <dt className="text-muted-foreground">Issued at (Asia/Manila)</dt>
              <dd className="tabular-nums text-foreground">
                {activeQr ? formatManilaDateTime(activeQr.issued_at) : "—"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-3">
              <dt className="text-muted-foreground">Issued by</dt>
              <dd className="text-foreground">
                {activeQr?.issued_by?.name ?? "—"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-3">
              <dt className="text-muted-foreground">Payload format</dt>
              <dd className="text-foreground">
                Opaque 64-char random token (no PII)
              </dd>
            </div>
          </dl>

          {!isAccountActive && (
            <div className="mx-4 mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Reactivate this intern account before issuing or replacing a QR
              code.
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-slate-50/60 px-4 py-3">
            {activeQr ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="text-destructive hover:border-rose-200 hover:bg-rose-50 hover:text-destructive"
                  onClick={() => openDialog("revoke")}
                >
                  <ShieldAlert className="size-3.5" />
                  Revoke QR
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={!isAccountActive}
                  onClick={() => openDialog("replace")}
                >
                  <RefreshCw className="size-3.5" />
                  Replace QR
                </Button>
              </>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled={!isAccountActive}
                onClick={() => openDialog("generate")}
              >
                <QrCode className="size-3.5" />
                Generate QR
              </Button>
            )}
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={dialogMode !== null}
        title={
          dialogMode === "revoke"
            ? "Revoke active QR code"
            : dialogMode === "replace"
              ? "Replace active QR code"
              : "Generate new QR code"
        }
        variant={dialogMode === "revoke" ? "destructive" : "default"}
        description={
          dialogMode === "revoke" ? (
            <>
              Revoking disables the current QR code for{" "}
              <span className="font-medium text-foreground">
                {card.full_name}
              </span>{" "}
              immediately. They will not be able to scan attendance until a new
              QR is issued.
            </>
          ) : dialogMode === "replace" ? (
            <>
              Issuing a replacement revokes the previous QR code for{" "}
              <span className="font-medium text-foreground">
                {card.full_name}
              </span>{" "}
              immediately and generates a new scannable pass.
            </>
          ) : (
            <>
              Issue a new active QR attendance pass for{" "}
              <span className="font-medium text-foreground">
                {card.full_name}
              </span>
              .
            </>
          )
        }
        confirmLabel={
          dialogMode === "revoke"
            ? "Revoke QR"
            : dialogMode === "replace"
              ? "Replace QR"
              : "Generate QR"
        }
        isPending={isMutating}
        error={dialogError}
        reason={{
          label:
            dialogMode === "revoke"
              ? "Reason for revocation"
              : dialogMode === "replace"
                ? "Reason for replacement"
                : "Audit note for QR issuance",
          placeholder:
            dialogMode === "revoke"
              ? "e.g., ID reported lost or stolen..."
              : dialogMode === "replace"
                ? "e.g., Lost ID card, damaged print..."
                : "e.g., Initial QR generation for ID printing...",
          value: reason,
          onChange: setReason,
          required: true,
          minLength: 5,
        }}
        onCancel={() => {
          setDialogMode(null);
          setReason("");
          setDialogError(null);
        }}
        onConfirm={() => {
          const trimmed = reason.trim();
          if (dialogMode === "revoke") {
            revokeMutation.mutate(trimmed);
          } else if (dialogMode === "replace" || dialogMode === "generate") {
            replaceMutation.mutate(trimmed);
          }
        }}
      />
    </div>
  );
}
