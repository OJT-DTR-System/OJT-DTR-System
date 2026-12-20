import {
  AlertTriangle,
  CameraOff,
  CheckCircle2,
  Clock,
  Flag,
  Info,
  Loader2,
  ShieldCheck,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { scanPhotosApi } from "@/lib/api/endpoints/scanPhotos";
import { ApiError } from "@/lib/api/errors";
import { formatManilaDate, formatManilaDateTime } from "@/lib/date/manila";
import type { AdminScanPhotoItem } from "@/types/attendance";

interface ScanPhotoModalProps {
  open: boolean;
  item: AdminScanPhotoItem | null;
  onClose: () => void;
  onUpdated?: (updated: AdminScanPhotoItem) => void;
}

export function ScanPhotoModal({
  open,
  item,
  onClose,
  onUpdated,
}: ScanPhotoModalProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isLoadingImage, setIsLoadingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isSavingFlag, setIsSavingFlag] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showFlagForm, setShowFlagForm] = useState(false);
  const [reviewNote, setReviewNote] = useState("");
  const [currentItem, setCurrentItem] = useState<AdminScanPhotoItem | null>(
    item,
  );

  useEffect(() => {
    setCurrentItem(item);
    setReviewNote(item?.review_note ?? "");
    setShowFlagForm(false);
    setActionError(null);
  }, [item]);

  /* Allow closing the photo modal with Escape */
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  /* Securely fetch private scan photo blob via authenticated API and revoke object URL on cleanup */
  useEffect(() => {
    if (!open || !currentItem || !currentItem.has_photo) {
      setImageUrl(null);
      setImageError(null);
      setIsLoadingImage(false);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setIsLoadingImage(true);
    setImageError(null);

    scanPhotosApi
      .fetchImageBlob(currentItem.scan_id)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setImageUrl(objectUrl);
      })
      .catch((err) => {
        if (cancelled) return;
        setImageError(
          err instanceof ApiError
            ? err.message
            : "Unable to load captured photo from private storage.",
        );
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingImage(false);
        }
      });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [open, currentItem?.scan_id, currentItem?.has_photo]);

  if (!open || !currentItem) return null;

  const handleMarkVerified = async () => {
    setActionError(null);
    setIsVerifying(true);
    try {
      const updated = await scanPhotosApi.verify(currentItem.scan_id);
      setCurrentItem(updated);
      onUpdated?.(updated);
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : "Unable to mark photo as visually verified.",
      );
    } finally {
      setIsVerifying(false);
    }
  };

  const handleToggleFlag = async (nextFlagged: boolean) => {
    setActionError(null);
    setIsSavingFlag(true);
    try {
      const updated = await scanPhotosApi.flag(currentItem.scan_id, {
        flagged: nextFlagged,
        review_note: nextFlagged ? reviewNote.trim() || null : null,
      });
      setCurrentItem(updated);
      if (!nextFlagged) {
        setReviewNote("");
      }
      setShowFlagForm(false);
      onUpdated?.(updated);
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : "Unable to update identity review flag.",
      );
    } finally {
      setIsSavingFlag(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="scan-photo-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        {/* Header with intern identity, session, and close button */}
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2
              id="scan-photo-modal-title"
              className="truncate text-base font-semibold text-foreground"
            >
              {currentItem.intern?.full_name ?? "Intern Scan Photo"}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {currentItem.intern?.intern_code ?? "No ID"} &middot;{" "}
              {currentItem.scan_type_label} &middot;{" "}
              {formatManilaDate(currentItem.work_date)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close photo viewer"
            className="cursor-pointer rounded-md p-1 text-muted-foreground hover:bg-muted"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Body: captured webcam photo + metadata + visual verification controls */}
        <div className="space-y-4 overflow-y-auto px-5 py-4">
          <div className="relative flex min-h-[260px] w-full items-center justify-center overflow-hidden rounded-lg border border-border bg-slate-950/90">
            {!currentItem.has_photo ? (
              <div className="flex flex-col items-center gap-2 p-6 text-center text-slate-300">
                <CameraOff
                  className="size-10 text-amber-400"
                  aria-hidden="true"
                />
                <p className="text-sm font-semibold text-white">
                  Photo Missing
                </p>
                <p className="max-w-sm text-xs text-slate-400">
                  {currentItem.review_note ||
                    "No webcam photo was saved for this QR scan. Attendance remains recorded."}
                </p>
              </div>
            ) : isLoadingImage ? (
              <div className="flex flex-col items-center gap-2 p-6 text-slate-300">
                <Loader2 className="size-6 animate-spin" aria-hidden="true" />
                <span className="text-xs">Loading private photo...</span>
              </div>
            ) : imageError ? (
              <div className="flex flex-col items-center gap-2 p-6 text-center text-red-300">
                <AlertTriangle className="size-8" aria-hidden="true" />
                <p className="text-xs">{imageError}</p>
              </div>
            ) : imageUrl ? (
              <img
                src={imageUrl}
                alt={`Captured scan photo for ${currentItem.intern?.full_name ?? "intern"}`}
                className="max-h-[380px] w-full object-contain"
              />
            ) : null}
          </div>

          {/* Scan details & verification status badges */}
          <div className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-muted/30 p-3.5 text-xs sm:grid-cols-2">
            <div>
              <p className="text-muted-foreground">
                Recorded Time (Asia/Manila)
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 font-semibold text-foreground">
                <Clock
                  className="size-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
                {currentItem.recorded_time} (
                {formatManilaDate(currentItem.work_date)})
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">
                Session &amp; Attendance Status
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <Badge variant="outline">{currentItem.scan_type_label}</Badge>
                {currentItem.attendance_status && (
                  <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 capitalize">
                    {currentItem.attendance_status.replace("_", " ")}
                  </Badge>
                )}
              </div>
            </div>
            <div className="sm:col-span-2 flex flex-wrap items-center gap-2 pt-1">
              {currentItem.verified_at ? (
                <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
                  <ShieldCheck className="mr-1 size-3.5" aria-hidden="true" />
                  Verified Visually
                  {currentItem.verified_by_name
                    ? ` by ${currentItem.verified_by_name}`
                    : ""}{" "}
                  ({formatManilaDateTime(currentItem.verified_at)})
                </Badge>
              ) : currentItem.has_photo ? (
                <Badge className="bg-sky-100 text-sky-800 hover:bg-sky-100">
                  Awaiting Visual Check
                </Badge>
              ) : (
                <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">
                  Photo Missing
                </Badge>
              )}

              {currentItem.flagged_for_review && (
                <Badge className="bg-red-100 text-red-800 hover:bg-red-100">
                  <Flag className="mr-1 size-3" aria-hidden="true" />
                  Flagged for Identity Review
                </Badge>
              )}
            </div>
            {currentItem.flagged_for_review && currentItem.review_note && (
              <div className="sm:col-span-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                <span className="font-semibold">Review note:</span>{" "}
                {currentItem.review_note}
              </div>
            )}
          </div>

          {/* Policy notice: Visual verification only (no approve/reject) */}
          <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>
              Visual verification only — marking a photo as verified or flagged
              does not approve, reject, or change the intern&apos;s recorded
              attendance status.
            </span>
          </div>

          {actionError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
            >
              {actionError}
            </div>
          )}

          {/* Optional note form for flagging suspicious/mismatch scans */}
          {showFlagForm && (
            <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
              <label
                htmlFor="scan-photo-review-note"
                className="block text-xs font-medium text-foreground"
              >
                Identity Review Note (optional)
              </label>
              <textarea
                id="scan-photo-review-note"
                rows={2}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="e.g., Person in photo does not match intern profile, or photo-of-photo suspected..."
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowFlagForm(false)}
                  className="cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={isSavingFlag}
                  onClick={() => void handleToggleFlag(true)}
                  className="cursor-pointer disabled:cursor-not-allowed"
                >
                  {isSavingFlag ? "Saving..." : "Confirm Flag for Review"}
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Footer action bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={
                !currentItem.has_photo ||
                Boolean(currentItem.verified_at) ||
                isVerifying
              }
              onClick={() => void handleMarkVerified()}
              className="cursor-pointer disabled:cursor-not-allowed"
            >
              <CheckCircle2 className="mr-1.5 size-4" aria-hidden="true" />
              {currentItem.verified_at
                ? "Verified Visually ✓"
                : isVerifying
                  ? "Verifying..."
                  : "Mark as Visually Verified"}
            </Button>

            {currentItem.flagged_for_review ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSavingFlag}
                onClick={() => void handleToggleFlag(false)}
                className="cursor-pointer disabled:cursor-not-allowed"
              >
                Clear Review Flag
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSavingFlag}
                onClick={() => setShowFlagForm((prev) => !prev)}
                className="cursor-pointer disabled:cursor-not-allowed"
              >
                <Flag className="mr-1.5 size-3.5" aria-hidden="true" />
                Flag for Identity Review
              </Button>
            )}
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="cursor-pointer"
          >
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}
