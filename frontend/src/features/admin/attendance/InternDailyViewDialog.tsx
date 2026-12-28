import {
  AlertTriangle,
  CameraOff,
  ChevronDown,
  Clock,
  Edit3,
  Flag,
  History,
  Maximize2,
  Plus,
  Sun,
  Sunset,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { scanPhotosApi } from '@/lib/api/endpoints/scanPhotos'
import { formatDurationMinutes, formatManilaDate, formatManilaDateTime } from '@/lib/date/manila'
import { cn } from '@/lib/utils'
import type {
  AdminAttendanceDay,
  AdminAttendanceStatus,
  AdminScanPhotoItem,
  AdminScanSlot,
  AttendanceSessionType,
} from '@/types/attendance'
import type { AttendanceArrangementType } from '@/types/schedule'

interface InternDailyViewDialogProps {
  open: boolean
  day: AdminAttendanceDay | null
  disableEscape?: boolean
  onClose: () => void
  onCorrectSlot: (
    day: AdminAttendanceDay,
    scan: AdminScanSlot,
    session: AttendanceSessionType,
  ) => void
  onAddManualSlot: (internId: number, workDate: string, session: AttendanceSessionType) => void
  onViewPhoto?: (item: AdminScanPhotoItem) => void
}

const SESSION_LABELS: Record<AttendanceSessionType, string> = {
  morning_in: 'Morning Time-In',
  morning_out: 'Morning Time-Out',
  afternoon_in: 'Afternoon Time-In',
  afternoon_out: 'Afternoon Time-Out',
}

/* Paired morning and afternoon shifts so Time-In and Time-Out read together */
const SESSION_GROUPS: Array<{
  id: 'morning' | 'afternoon'
  title: string
  icon: typeof Sun
  inactiveArrangement: AttendanceArrangementType
  slots: Array<{ key: AttendanceSessionType; shortLabel: string; fullLabel: string }>
}> = [
  {
    id: 'morning',
    title: 'Morning Session',
    icon: Sun,
    inactiveArrangement: 'afternoon_only',
    slots: [
      { key: 'morning_in', shortLabel: 'Time-In', fullLabel: SESSION_LABELS.morning_in },
      { key: 'morning_out', shortLabel: 'Time-Out', fullLabel: SESSION_LABELS.morning_out },
    ],
  },
  {
    id: 'afternoon',
    title: 'Afternoon Session',
    icon: Sunset,
    inactiveArrangement: 'morning_only',
    slots: [
      { key: 'afternoon_in', shortLabel: 'Time-In', fullLabel: SESSION_LABELS.afternoon_in },
      { key: 'afternoon_out', shortLabel: 'Time-Out', fullLabel: SESSION_LABELS.afternoon_out },
    ],
  },
]

/* Shared DSWD semantic status badge mapping aligned with DESIGN.md tokens */
export const ADMIN_STATUS_BADGE: Record<
  AdminAttendanceStatus,
  { label: string; className: string }
> = {
  present: { label: 'Present', className: 'bg-emerald-100 text-emerald-800 hover:bg-emerald-100' },
  late: { label: 'Late', className: 'bg-amber-100 text-amber-800 hover:bg-amber-100' },
  undertime: { label: 'Undertime', className: 'bg-amber-100 text-amber-800 hover:bg-amber-100' },
  half_day: { label: 'Half Day', className: 'bg-blue-100 text-blue-800 hover:bg-blue-100' },
  incomplete: { label: 'Incomplete', className: 'bg-amber-100 text-amber-800 hover:bg-amber-100' },
  absent: { label: 'Absent', className: 'bg-red-100 text-red-800 hover:bg-red-100' },
  excused: { label: 'Excused', className: 'bg-blue-100 text-blue-800 hover:bg-blue-100' },
}

const ARRANGEMENT_LABEL: Record<AttendanceArrangementType, string> = {
  full_day: 'Full Day',
  morning_only: 'Morning Only',
  afternoon_only: 'Afternoon Only',
}

/* Inline authenticated webcam capture preview with resting expand cue and lightbox trigger */
function ScanPhotoThumbnail({
  scanId,
  hasPhoto,
  flagged,
  reviewNote,
  label,
  internName,
  onInspect,
}: {
  scanId: number
  hasPhoto: boolean
  flagged: boolean
  reviewNote: string | null
  label: string
  internName: string
  onInspect?: () => void
}) {
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(hasPhoto)
  const [failed, setFailed] = useState(false)

  /* Fetch private photo blob while mounted and revoke object URL on cleanup */
  useEffect(() => {
    if (!hasPhoto) {
      setImageUrl(null)
      setLoading(false)
      setFailed(false)
      return
    }

    let cancelled = false
    let objectUrl: string | null = null
    setImageUrl(null)
    setLoading(true)
    setFailed(false)

    scanPhotosApi
      .fetchImageBlob(scanId)
      .then((blob) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setImageUrl(objectUrl)
      })
      .catch(() => {
        if (cancelled) return
        setFailed(true)
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [scanId, hasPhoto])

  const frameClass = cn(
    'group/thumb relative flex h-11 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted/50 transition-colors',
    flagged ? 'border-red-400 ring-1 ring-red-400/30' : 'border-border',
    onInspect &&
      'cursor-pointer hover:border-primary/50 hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
  )

  const content = !hasPhoto ? (
    <div
      title={reviewNote ?? 'No webcam photo saved for this QR scan'}
      className="flex flex-col items-center justify-center gap-0.5 px-1 text-center text-amber-700"
    >
      <CameraOff className="size-3.5" aria-hidden="true" />
      <span className="text-[9px] leading-none font-medium">No photo</span>
    </div>
  ) : loading ? (
    <Skeleton className="h-full w-full rounded-none" aria-label={`Loading photo for ${label}`} />
  ) : failed || !imageUrl ? (
    <div
      title="Unable to load captured photo"
      className="flex flex-col items-center justify-center gap-0.5 px-1 text-center text-muted-foreground"
    >
      <AlertTriangle className="size-3.5 text-amber-600" aria-hidden="true" />
      <span className="text-[9px] leading-none">Unavailable</span>
    </div>
  ) : (
    <>
      <img
        src={imageUrl}
        alt={`${internName} — ${label} capture`}
        className="h-full w-full object-cover transition-transform duration-150 group-hover/thumb:scale-105"
      />
      {onInspect && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-1 bottom-1 inline-flex size-4 items-center justify-center rounded bg-slate-950/65 text-white transition-opacity duration-150 group-hover/thumb:opacity-0"
          >
            <Maximize2 className="size-2.5" />
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/0 text-white opacity-0 transition-all duration-150 group-hover/thumb:bg-slate-950/40 group-hover/thumb:opacity-100 group-focus-visible/thumb:bg-slate-950/40 group-focus-visible/thumb:opacity-100"
          >
            <Maximize2 className="size-3.5" />
          </span>
        </>
      )}
      {flagged && (
        <span
          aria-hidden="true"
          title="Flagged for identity review"
          className="pointer-events-none absolute top-1 right-1 inline-flex size-4 items-center justify-center rounded-full bg-red-600 text-white"
        >
          <Flag className="size-2.5" />
        </span>
      )}
    </>
  )

  if (onInspect) {
    return (
      <button
        type="button"
        onClick={onInspect}
        aria-label={hasPhoto ? `View photo for ${label}` : `Review missing photo for ${label}`}
        className={frameClass}
      >
        {content}
      </button>
    )
  }

  return <div className={frameClass}>{content}</div>
}

export function InternDailyViewDialog({
  open,
  day,
  disableEscape = false,
  onClose,
  onCorrectSlot,
  onAddManualSlot,
  onViewPhoto,
}: InternDailyViewDialogProps) {
  const hasAuditMutations = Boolean(
    day?.scans.some((scan) => scan.corrects_scan_id !== null || scan.is_voided),
  )
  const [auditExpanded, setAuditExpanded] = useState(hasAuditMutations)

  /* Auto-expand audit history when corrections/voids exist; collapse raw-only scans by default */
  useEffect(() => {
    setAuditExpanded(hasAuditMutations)
  }, [day?.id, hasAuditMutations])

  /* Allow closing the daily view modal with Escape when no stacked overlay is open */
  useEffect(() => {
    if (!open || disableEscape) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, disableEscape, onClose])

  if (!open || !day) return null

  const statusMeta = ADMIN_STATUS_BADGE[day.status]
  const renderedDuration = formatDurationMinutes(day.rendered_minutes)
  const undertimeMinutes = day.undertime_minutes ?? 0
  const undertimeDuration =
    undertimeMinutes > 0 ? formatDurationMinutes(undertimeMinutes) : null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="intern-daily-view-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-xl border border-border bg-card shadow-xl">
        {/* Header with intern identity, attendance summary, and close control */}
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2
              id="intern-daily-view-title"
              title={day.intern.full_name}
              className="truncate text-base font-semibold text-foreground"
            >
              {day.intern.full_name}
            </h2>
            <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
              {day.intern.intern_code ?? 'No ID'} &middot; {day.intern.school} &middot;{' '}
              {formatManilaDate(day.work_date)}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge className={statusMeta.className}>{statusMeta.label}</Badge>
              <Badge variant="outline">{ARRANGEMENT_LABEL[day.arrangement]}</Badge>
              <span
                className="inline-flex items-center gap-1 text-xs font-medium tabular-nums text-foreground"
                aria-label={`${renderedDuration.accessible} rendered`}
              >
                <Clock className="size-3.5 text-muted-foreground" aria-hidden="true" />
                {renderedDuration.short} rendered
              </span>
              {undertimeDuration && (
                <Badge className="bg-amber-100 tabular-nums text-amber-800 hover:bg-amber-100">
                  {undertimeDuration.short} undertime
                </Badge>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Close daily view dialog"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable body: paired Morning & Afternoon session cards + collapsible audit history */}
        <div className="space-y-5 overflow-y-auto px-5 py-4">
          <section>
            <h3 className="mb-2.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Effective Session Slots
            </h3>

            <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
              {SESSION_GROUPS.map((group) => {
                const GroupIcon = group.icon
                const isNotScheduled = day.arrangement === group.inactiveArrangement
                const inSlot = day[group.slots[0].key]
                const outSlot = day[group.slots[1].key]

                const shiftSummary =
                  inSlot && outSlot
                    ? `${inSlot.recorded_time} – ${outSlot.recorded_time}`
                    : inSlot
                      ? `In ${inSlot.recorded_time}`
                      : outSlot
                        ? `Out ${outSlot.recorded_time}`
                        : null

                return (
                  <div
                    key={group.id}
                    className={cn(
                      'overflow-hidden rounded-lg border border-border bg-card',
                      isNotScheduled && 'bg-muted/20',
                    )}
                  >
                    {/* Session card header with shift summary or arrangement notice */}
                    <div className="flex items-center justify-between gap-2 border-b border-border/80 bg-muted/40 px-3.5 py-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <GroupIcon
                          className="size-3.5 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                        <span>{group.title}</span>
                      </div>

                      {isNotScheduled ? (
                        <Badge
                          variant="outline"
                          className="shrink-0 text-[10px] font-medium text-muted-foreground"
                        >
                          Not Scheduled
                        </Badge>
                      ) : shiftSummary ? (
                        <span className="shrink-0 whitespace-nowrap text-[11px] font-medium tabular-nums text-muted-foreground">
                          {shiftSummary}
                        </span>
                      ) : null}
                    </div>

                    {/* Paired Time-In and Time-Out rows with flush-left text axis and right-aligned media/actions */}
                    <div className="divide-y divide-border/70">
                      {group.slots.map(({ key, shortLabel, fullLabel }) => {
                        const slot = day[key]
                        const photoItem: AdminScanPhotoItem | null =
                          slot && slot.method === 'qr'
                            ? {
                                scan_id: slot.id,
                                work_date: day.work_date,
                                scan_type: key,
                                scan_type_label: fullLabel,
                                recorded_at: slot.recorded_at,
                                recorded_time: slot.recorded_time,
                                is_late: slot.is_late,
                                attendance_status: day.status,
                                intern: day.intern,
                                photo_status:
                                  slot.photo?.status ??
                                  (slot.photo?.has_photo ? 'captured' : 'missing'),
                                has_photo: Boolean(slot.photo?.has_photo),
                                captured_at: null,
                                captured_time: null,
                                flagged_for_review: slot.photo?.flagged_for_review ?? false,
                                review_note: slot.photo?.review_note ?? null,
                              }
                            : null

                        return (
                          <div
                            key={key}
                            className="flex min-h-[68px] items-center justify-between gap-3 px-3.5 py-2.5"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-medium text-muted-foreground">
                                {shortLabel}
                              </div>

                              {slot ? (
                                <div className="mt-0.5 space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-sm font-semibold tabular-nums text-foreground">
                                      {slot.recorded_time}
                                    </span>
                                    <Badge
                                      variant="outline"
                                      className="h-4 px-1.5 text-[10px] uppercase"
                                    >
                                      {slot.method}
                                    </Badge>
                                    {slot.is_late && (
                                      <Badge className="h-4 bg-amber-100 px-1.5 text-[10px] text-amber-800 hover:bg-amber-100">
                                        Late
                                      </Badge>
                                    )}
                                    {slot.is_flagged_early_out && (
                                      <Badge className="h-4 bg-amber-100 px-1.5 text-[10px] text-amber-800 hover:bg-amber-100">
                                        Early Out
                                      </Badge>
                                    )}
                                    {slot.photo?.flagged_for_review && (
                                      <Badge className="h-4 bg-red-100 px-1.5 text-[10px] text-red-800 hover:bg-red-100">
                                        <Flag className="mr-0.5 size-2.5" aria-hidden="true" />
                                        Flagged
                                      </Badge>
                                    )}
                                  </div>
                                  {slot.credited_time &&
                                    slot.credited_time !== slot.recorded_time && (
                                      <div className="text-[11px] tabular-nums text-muted-foreground">
                                        Counted as {slot.credited_time}
                                      </div>
                                    )}
                                </div>
                              ) : (
                                <div className="mt-0.5 text-xs text-muted-foreground">
                                  {isNotScheduled ? 'Not scheduled' : 'Not recorded'}
                                </div>
                              )}
                            </div>

                            {slot ? (
                              <div className="flex shrink-0 items-center gap-2">
                                {slot.method === 'qr' && (
                                  <ScanPhotoThumbnail
                                    scanId={slot.id}
                                    hasPhoto={Boolean(slot.photo?.has_photo)}
                                    flagged={Boolean(slot.photo?.flagged_for_review)}
                                    reviewNote={slot.photo?.review_note ?? null}
                                    label={fullLabel}
                                    internName={day.intern.full_name}
                                    onInspect={
                                      onViewPhoto && photoItem
                                        ? () => onViewPhoto(photoItem)
                                        : undefined
                                    }
                                  />
                                )}
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => onCorrectSlot(day, slot, key)}
                                  className="h-8 shrink-0 cursor-pointer px-2.5 text-xs"
                                >
                                  <Edit3 className="size-3.5" aria-hidden="true" />
                                  Correct
                                </Button>
                              </div>
                            ) : (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  onAddManualSlot(day.intern.id, day.work_date, key)
                                }
                                className={cn(
                                  'h-8 shrink-0 cursor-pointer px-2.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground',
                                  isNotScheduled && 'opacity-70 hover:opacity-100',
                                )}
                              >
                                <Plus className="size-3.5" aria-hidden="true" />
                                Add Manual
                              </Button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          </section>

          {/* Append-only audit log: auto-open when corrections/voids exist, collapsible for raw scans */}
          <section>
            {day.scans.length === 0 ? (
              <>
                <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold tracking-wide tabular-nums text-muted-foreground uppercase">
                  <History className="size-3.5" aria-hidden="true" />
                  Audit / Scan History (0)
                </div>
                <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                  No scans recorded for this date yet.
                </p>
              </>
            ) : (
              <div className="overflow-hidden rounded-lg border border-border bg-card">
                <button
                  type="button"
                  onClick={() => setAuditExpanded((prev) => !prev)}
                  aria-expanded={auditExpanded}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 bg-muted/40 px-3.5 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide tabular-nums text-muted-foreground uppercase">
                    <History className="size-3.5" aria-hidden="true" />
                    Audit / Scan History ({day.scans.length})
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                    {!hasAuditMutations && <span>No corrections</span>}
                    <ChevronDown
                      className={cn(
                        'size-3.5 transition-transform duration-150',
                        auditExpanded && 'rotate-180',
                      )}
                      aria-hidden="true"
                    />
                  </span>
                </button>

                {auditExpanded && (
                  <div className="divide-y divide-border/70 border-t border-border/80">
                    {day.scans.map((scan) => {
                      const sessionLabel = SESSION_LABELS[scan.scan_type] ?? scan.scan_type
                      return (
                        <div
                          key={scan.id}
                          className={cn(
                            'flex flex-wrap items-start justify-between gap-2 px-3.5 py-2.5 text-xs',
                            scan.is_voided
                              ? 'bg-red-50/40 text-muted-foreground'
                              : 'bg-card',
                          )}
                        >
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-foreground">{sessionLabel}</span>
                              <span
                                className={
                                  scan.is_voided
                                    ? 'line-through tabular-nums text-muted-foreground'
                                    : 'font-medium tabular-nums text-foreground'
                                }
                              >
                                {scan.recorded_time}
                              </span>
                              <Badge variant="outline" className="text-[10px] uppercase">
                                {scan.method}
                              </Badge>
                              {scan.corrects_scan_id !== null && (
                                <Badge className="bg-blue-100 tabular-nums text-blue-800 hover:bg-blue-100">
                                  Correction of #{scan.corrects_scan_id}
                                </Badge>
                              )}
                              {scan.is_voided && (
                                <Badge className="bg-red-100 text-red-800 hover:bg-red-100">
                                  Voided
                                </Badge>
                              )}
                              {scan.is_late && !scan.is_voided && (
                                <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">
                                  Late
                                </Badge>
                              )}
                            </div>
                            {scan.reason && (
                              <p className="text-muted-foreground">Reason: {scan.reason}</p>
                            )}
                          </div>

                          <div className="text-[11px] tabular-nums text-muted-foreground sm:text-right">
                            <div>{scan.recorded_by_name ?? 'System'}</div>
                            {scan.created_at && <div>{formatManilaDateTime(scan.created_at)}</div>}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        <div className="flex items-center justify-end border-t border-border px-5 py-2.5">
          <Button type="button" variant="outline" size="sm" onClick={onClose} className="h-8 cursor-pointer">
            Close
          </Button>
        </div>
      </div>
    </div>
  )
}
