import { AlertTriangle, CameraOff, Loader2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { scanPhotosApi } from "@/lib/api/endpoints/scanPhotos";
import { ApiError } from "@/lib/api/errors";
import { formatManilaDate } from "@/lib/date/manila";
import type { AdminScanPhotoItem } from "@/types/attendance";

interface ScanPhotoModalProps {
  open: boolean;
  item: AdminScanPhotoItem | null;
  onClose: () => void;
  onUpdated?: (updated: AdminScanPhotoItem) => void;
}

/* Minimal image lightbox showing the captured webcam photo with a timestamp and LATE stamp */
export function ScanPhotoModal({
  open,
  item,
  onClose,
}: ScanPhotoModalProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isLoadingImage, setIsLoadingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);

  /* Allow closing the lightbox with Escape */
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

  /* Fetch private scan photo blob via authenticated API and revoke object URL on cleanup */
  useEffect(() => {
    if (!open || !item || !item.has_photo) {
      setImageUrl(null);
      setImageError(null);
      setIsLoadingImage(false);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setImageUrl(null);
    setIsLoadingImage(true);
    setImageError(null);

    scanPhotosApi
      .fetchImageBlob(item.scan_id)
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
            : "Unable to load captured photo.",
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
  }, [open, item?.scan_id, item?.has_photo]);

  if (!open || !item) return null;

  const isLate = Boolean(item.is_late || item.attendance_status === "late");

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${item.intern?.full_name ?? "Intern"} — ${item.scan_type_label}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
    >
      <div className="relative flex min-h-[260px] w-full max-w-2xl items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-slate-950 shadow-2xl">
        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close photo viewer"
          className="absolute top-3 right-3 z-20 inline-flex size-9 cursor-pointer items-center justify-center rounded-full bg-slate-950/70 text-white transition-colors hover:bg-slate-950/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <X className="size-4" aria-hidden="true" />
        </button>

        {/* Late stamp when scan was recorded late */}
        {isLate && (
          <div className="pointer-events-none absolute top-3 left-3 z-20 rounded-md border-2 border-amber-300 bg-amber-400 px-2.5 py-0.5 text-xs font-extrabold tracking-widest text-slate-950 uppercase shadow-sm">
            Late
          </div>
        )}

        {/* Photo canvas */}
        {!item.has_photo ? (
          <div className="flex flex-col items-center gap-2 p-8 text-center text-slate-300">
            <CameraOff className="size-9 text-amber-400" aria-hidden="true" />
            <p className="text-sm font-semibold text-white">No photo captured</p>
          </div>
        ) : isLoadingImage ? (
          <div className="flex flex-col items-center gap-2 p-8 text-slate-300">
            <Loader2 className="size-6 animate-spin" aria-hidden="true" />
            <span className="text-xs">Loading photo...</span>
          </div>
        ) : imageError ? (
          <div className="flex flex-col items-center gap-2 p-8 text-center text-red-300">
            <AlertTriangle className="size-8" aria-hidden="true" />
            <p className="text-xs">{imageError}</p>
          </div>
        ) : imageUrl ? (
          <img
            src={imageUrl}
            alt={`Captured scan photo for ${item.intern?.full_name ?? "intern"}`}
            className="max-h-[82vh] w-full object-contain"
          />
        ) : null}

        {/* Subtle bottom camera-style timestamp stamp */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-slate-950/70 px-4 py-2 text-xs tabular-nums text-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="truncate font-medium">
              {item.intern?.full_name ?? "Intern"} &middot; {item.scan_type_label}
            </span>
            <span className="shrink-0 text-slate-300">
              {item.recorded_time} &middot; {formatManilaDate(item.work_date)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
