import { Calendar as CalendarIcon, Check, Pencil, Sparkles, X } from 'lucide-react'
import { EmptyState } from '@/components/common/EmptyState'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { HOLIDAY_TYPE_BADGE } from '@/features/admin/holidays/holidayBadges'
import { formatManilaDate } from '@/lib/date/manila'
import type { HolidayCandidate } from '@/types/holiday'

interface PendingHolidayProps {
  candidates: HolidayCandidate[]
  isLoading: boolean
  isBusy: boolean
  onConfirm: (candidate: HolidayCandidate) => void
  onEditAndConfirm: (candidate: HolidayCandidate) => void
  onDismiss: (candidate: HolidayCandidate) => void
}

/* Pending holiday candidates review panel with confirm, edit, and dismiss actions */
export function PendingHoliday({
  candidates,
  isLoading,
  isBusy,
  onConfirm,
  onEditAndConfirm,
  onDismiss,
}: PendingHolidayProps) {
  return (
    <Card size="sm" className="border-[#E2E8F0] bg-white shadow-none">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
        <div>
          <CardTitle className="flex items-center gap-2 text-sm font-semibold text-[#172554]">
            <Sparkles className="h-4 w-4 text-[#003DA5]" />
            Pending Holiday Candidates
            <Badge className="bg-[#E8F0FF] text-[#003DA5] hover:bg-[#E8F0FF]">
              {candidates.length}
            </Badge>
          </CardTitle>
          <CardDescription className="text-xs text-[#64748B]">
            Detected from Nager.Date. Candidates only affect attendance after an administrator
            confirms them.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="py-3 text-xs text-[#64748B]">Loading pending candidates...</p>
        ) : candidates.length === 0 ? (
          <EmptyState
            icon={CalendarIcon}
            title="No pending candidates"
            description='Click "Check for Holidays" to fetch announced Philippine holidays from Nager.Date.'
          />
        ) : (
          <div className="divide-y divide-[#E2E8F0] rounded-lg border border-[#E2E8F0]">
            {candidates.map((candidate) => {
              const typeBadge = HOLIDAY_TYPE_BADGE[candidate.suggested_type]
              return (
                <div
                  key={candidate.id}
                  className="flex flex-col justify-between gap-2 px-3 py-2.5 sm:flex-row sm:items-center"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-[#172554]">{candidate.name}</span>
                      <Badge className={typeBadge.className}>{typeBadge.label}</Badge>
                    </div>
                    <p className="text-xs text-[#64748B]">
                      {formatManilaDate(candidate.holiday_date)} ({candidate.holiday_date})
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => onConfirm(candidate)}
                      className="h-7 cursor-pointer bg-[#003DA5] px-2.5 text-xs text-white hover:bg-[#002D7A] disabled:cursor-not-allowed"
                    >
                      <Check className="mr-1 h-3 w-3" />
                      Confirm
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={() => onEditAndConfirm(candidate)}
                      className="h-7 cursor-pointer px-2.5 text-xs disabled:cursor-not-allowed"
                    >
                      <Pencil className="mr-1 h-3 w-3" />
                      Edit &amp; Confirm
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={() => onDismiss(candidate)}
                      className="h-7 cursor-pointer px-2.5 text-xs text-slate-600 hover:text-[#DC2626] disabled:cursor-not-allowed"
                    >
                      <X className="mr-1 h-3 w-3" />
                      Dismiss
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
