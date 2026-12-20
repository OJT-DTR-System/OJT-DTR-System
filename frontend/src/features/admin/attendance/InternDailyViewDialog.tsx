import { Camera, Clock, Edit3, Flag, History, Plus, ShieldCheck, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatDurationMinutes, formatManilaDate, formatManilaDateTime } from '@/lib/date/manila'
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
  onClose: () => void
  onCorrectSlot: (
    day: AdminAttendanceDay,
    scan: AdminScanSlot,
    session: AttendanceSessionType,
  ) => void
  onAddManualSlot: (internId: number, workDate: string, session: AttendanceSessionType) => void
  onViewPhoto?: (item: AdminScanPhotoItem) => void
}

const SESSION_META: Array<{ key: AttendanceSessionType; label: string }> = [
  { key: 'morning_in', label: 'Morning Time-In' },
  { key: 'morning_out', label: 'Morning Time-Out' },
  { key: 'afternoon_in', label: 'Afternoon Time-In' },
  { key: 'afternoon_out', label: 'Afternoon Time-Out' },
]

const STATUS_BADGE: Record<AdminAttendanceStatus, { label: string; className: string }> = {
  present: { label: 'Present', className: 'bg-emerald-100 text-emerald-800 hover:bg-emerald-100' },
  late: { label: 'Late', className: 'bg-amber-100 text-amber-800 hover:bg-amber-100' },
  undertime: { label: 'Undertime', className: 'bg-orange-100 text-orange-800 hover:bg-orange-100' },
  half_day: { label: 'Half Day', className: 'bg-sky-100 text-sky-800 hover:bg-sky-100' },
  incomplete: { label: 'Incomplete', className: 'bg-orange-100 text-orange-800 hover:bg-orange-100' },
  absent: { label: 'Absent', className: 'bg-red-100 text-red-800 hover:bg-red-100' },
}

const ARRANGEMENT_LABEL: Record<AttendanceArrangementType, string> = {
  full_day: 'Full Day',
  morning_only: 'Morning Only',
  afternoon_only: 'Afternoon Only',
}

export function InternDailyViewDialog({
  open,
  day,
  onClose,
  onCorrectSlot,
  onAddManualSlot,
  onViewPhoto,
}: InternDailyViewDialogProps) {
  if (!open || !day) return null

  const statusMeta = STATUS_BADGE[day.status]
  const renderedDuration = formatDurationMinutes(day.rendered_minutes)
  const undertimeMinutes = day.undertime_minutes ?? 0
  const undertimeDuration =
    undertimeMinutes > 0 ? formatDurationMinutes(undertimeMinutes) : null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="intern-daily-view-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-xl border border-border bg-card shadow-xl">
        {/* Header with intern identity and close control */}
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div>
            <h2 id="intern-daily-view-title" className="text-base font-semibold text-foreground">
              {day.intern.full_name}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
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
                <Clock className="size-3.5 text-muted-foreground" />
                {renderedDuration.short} rendered
              </span>
              {undertimeDuration && (
                <Badge className="bg-orange-100 text-orange-800 hover:bg-orange-100">
                  {undertimeDuration.short} undertime
                </Badge>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-md p-1 text-muted-foreground hover:bg-muted"
            aria-label="Close daily view dialog"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Scrollable body: 4 session slots + append-only scan history */}
        <div className="space-y-5 overflow-y-auto px-5 py-4">
          <section>
            <h3 className="mb-2.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Effective Session Slots
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {SESSION_META.map(({ key, label }) => {
                const slot = day[key]
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background p-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-muted-foreground">{label}</div>
                      {slot ? (
                        <div className="mt-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-semibold text-foreground">
                              {slot.recorded_time}
                            </span>
                            {slot.is_late && (
                              <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">
                                Late
                              </Badge>
                            )}
                            {slot.is_flagged_early_out && (
                              <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">
                                Early Out (Review)
                              </Badge>
                            )}
                            <Badge variant="outline" className="text-[10px] uppercase">
                              {slot.method}
                            </Badge>
                          </div>
                          {slot.credited_time && slot.credited_time !== slot.recorded_time && (
                            <div className="text-[11px] text-muted-foreground">
                              Counted as {slot.credited_time}
                            </div>
                          )}
                          {slot.method === 'qr' && slot.photo && (
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              {slot.photo.verified_at ? (
                                <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 text-[10px]">
                                  <ShieldCheck className="mr-0.5 size-3" aria-hidden="true" />
                                  Verified ✓
                                </Badge>
                              ) : slot.photo.has_photo ? (
                                <Badge className="bg-sky-100 text-sky-800 hover:bg-sky-100 text-[10px]">
                                  Photo Captured
                                </Badge>
                              ) : (
                                <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 text-[10px]">
                                  Photo Missing
                                </Badge>
                              )}
                              {slot.photo.flagged_for_review && (
                                <Badge className="bg-red-100 text-red-800 hover:bg-red-100 text-[10px]">
                                  <Flag className="mr-0.5 size-2.5" aria-hidden="true" />
                                  Flagged
                                </Badge>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="mt-1 text-xs text-muted-foreground">Not recorded</div>
                      )}
                    </div>

                    {slot ? (
                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        {slot.method === 'qr' && onViewPhoto && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              onViewPhoto({
                                scan_id: slot.id,
                                work_date: day.work_date,
                                scan_type: key,
                                scan_type_label: label,
                                recorded_at: slot.recorded_at,
                                recorded_time: slot.recorded_time,
                                attendance_status: day.status,
                                intern: day.intern,
                                photo_status: slot.photo?.status ?? 'missing',
                                has_photo: slot.photo?.has_photo ?? false,
                                captured_at: null,
                                captured_time: null,
                                verified_at: slot.photo?.verified_at ?? null,
                                verified_by_name: slot.photo?.verified_by_name ?? null,
                                flagged_for_review: slot.photo?.flagged_for_review ?? false,
                                review_note: slot.photo?.review_note ?? null,
                              })
                            }
                            className="cursor-pointer shrink-0"
                          >
                            <Camera className="size-3.5" aria-hidden="true" />
                            View Photo
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => onCorrectSlot(day, slot, key)}
                          className="cursor-pointer shrink-0"
                        >
                          <Edit3 className="size-3.5" />
                          Correct
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => onAddManualSlot(day.intern.id, day.work_date, key)}
                        className="cursor-pointer shrink-0"
                      >
                        <Plus className="size-3.5" />
                        Add Manual
                      </Button>
                    )}
                  </div>
                )
              })}
            </div>
          </section>

          <section>
            <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              <History className="size-3.5" />
              Audit / Scan History ({day.scans.length})
            </div>

            {day.scans.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                No scans recorded for this date yet.
              </p>
            ) : (
              <div className="divide-y divide-border rounded-lg border border-border">
                {day.scans.map((scan) => {
                  const sessionLabel =
                    SESSION_META.find((item) => item.key === scan.scan_type)?.label ?? scan.scan_type
                  return (
                    <div
                      key={scan.id}
                      className={`flex flex-wrap items-start justify-between gap-2 px-3.5 py-2.5 text-xs ${
                        scan.is_voided ? 'bg-red-50/40 text-muted-foreground' : 'bg-background'
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-foreground">{sessionLabel}</span>
                          <span
                            className={
                              scan.is_voided
                                ? 'line-through text-muted-foreground'
                                : 'font-medium text-foreground'
                            }
                          >
                            {scan.recorded_time}
                          </span>
                          <Badge variant="outline" className="text-[10px] uppercase">
                            {scan.method}
                          </Badge>
                          {scan.corrects_scan_id !== null && (
                            <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100">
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

                      <div className="text-right text-[11px] text-muted-foreground">
                        <div>{scan.recorded_by_name ?? 'System'}</div>
                        {scan.created_at && <div>{formatManilaDateTime(scan.created_at)}</div>}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        </div>

        <div className="flex items-center justify-end border-t border-border px-5 py-3">
          <Button type="button" variant="outline" size="sm" onClick={onClose} className="cursor-pointer">
            Close
          </Button>
        </div>
      </div>
    </div>
  )
}
