import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Power,
  Trash2,
} from 'lucide-react'
import { EmptyState } from '@/components/common/EmptyState'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { HOLIDAY_TYPE_BADGE } from '@/features/admin/holidays/holidayBadges'
import { formatManilaDate } from '@/lib/date/manila'
import type { Holiday, HolidayType } from '@/types/holiday'

interface ConfirmedHolidayProps {
  holidays: Holiday[]
  selectedYear: number
  typeFilter: HolidayType | ''
  isLoading: boolean
  isToggling?: boolean
  onYearChange: (year: number) => void
  onTypeFilterChange: (type: HolidayType | '') => void
  onToggleActive: (holiday: Holiday) => void
  onEditHoliday: (holiday: Holiday) => void
  onDeleteHoliday: (holiday: Holiday) => void
}

/* Confirmed holidays table with year navigation and holiday type filter */
export function ConfirmedHoliday({
  holidays,
  selectedYear,
  typeFilter,
  isLoading,
  isToggling = false,
  onYearChange,
  onTypeFilterChange,
  onToggleActive,
  onEditHoliday,
  onDeleteHoliday,
}: ConfirmedHolidayProps) {
  return (
    <Card size="sm" className="border-[#E2E8F0] bg-white shadow-none">
      <CardHeader className="flex flex-col gap-2 pb-1.5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="text-sm font-semibold text-[#172554]">
            Confirmed Holidays ({selectedYear})
          </CardTitle>
          <CardDescription className="text-xs text-[#64748B]">
            Applied to all interns&apos; attendance calendar and OJT hour totals.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-[#E2E8F0] bg-white">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label="Previous year"
              onClick={() => onYearChange(selectedYear - 1)}
              className="h-7 w-7 cursor-pointer rounded-r-none p-0 text-[#334155]"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <span className="px-2 text-xs font-semibold tabular-nums text-[#172554]">
              {selectedYear}
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label="Next year"
              onClick={() => onYearChange(selectedYear + 1)}
              className="h-7 w-7 cursor-pointer rounded-l-none p-0 text-[#334155]"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
          <select
            aria-label="Filter by holiday type"
            value={typeFilter}
            onChange={(e) => onTypeFilterChange(e.target.value as HolidayType | '')}
            className="h-7 cursor-pointer rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#172554] focus:border-[#003DA5] focus:outline-none"
          >
            <option value="">All types</option>
            <option value="regular">Regular Holiday</option>
            <option value="special_non_working">Special Non-Working</option>
            <option value="special_working">Special Working</option>
            <option value="local">Local Holiday</option>
            <option value="office_suspension">Office Suspension</option>
          </select>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="py-4 text-xs text-[#64748B]">Loading confirmed holidays...</p>
        ) : holidays.length === 0 ? (
          <EmptyState
            icon={CalendarIcon}
            title={`No confirmed holidays for ${selectedYear}`}
            description="Confirm pending candidates or add a holiday manually."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                  <th className="pb-2 pr-3">Date</th>
                  <th className="pb-2 pr-3">Holiday</th>
                  <th className="pb-2 pr-3">Rules</th>
                  <th className="pb-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {holidays.map((holiday) => {
                  const typeBadge = HOLIDAY_TYPE_BADGE[holiday.type]
                  const isActive = holiday.is_active ?? true
                  return (
                    <tr
                      key={holiday.id}
                      className={isActive ? 'hover:bg-[#F8FAFC]' : 'bg-slate-50/70 opacity-75'}
                    >
                      <td className="whitespace-nowrap py-2 pr-3 text-xs font-medium text-[#172554]">
                        {formatManilaDate(holiday.holiday_date)}
                      </td>
                      <td className="py-2 pr-3">
                        <div
                          className={`text-sm font-medium text-[#172554] ${isActive ? '' : 'line-through'}`}
                        >
                          {holiday.name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          <Badge className={typeBadge.className}>{typeBadge.label}</Badge>
                          {!isActive && (
                            <Badge className="bg-slate-200 text-slate-700 hover:bg-slate-200">
                              Disabled
                            </Badge>
                          )}
                          {holiday.notes && (
                            <span className="text-xs text-[#64748B]">{holiday.notes}</span>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap py-2 pr-3 text-xs text-[#334155]">
                        {isActive ? (
                          <>
                            <div>
                              Attendance:{' '}
                              <span className="font-medium">
                                {holiday.attendance_required ? 'Required' : 'Exempt'}
                              </span>
                            </div>
                            <div>
                              OJT Hours:{' '}
                              <span className="font-medium">
                                {holiday.counts_toward_hours ? 'Credited' : 'Excluded'}
                              </span>
                            </div>
                          </>
                        ) : (
                          <span className="text-[#64748B]">Inactive · Regular working day</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap py-2 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isToggling}
                            aria-label={`${isActive ? 'Disable' : 'Enable'} ${holiday.name}`}
                            title={isActive ? 'Disable holiday' : 'Re-enable holiday'}
                            onClick={() => onToggleActive(holiday)}
                            className={`h-7 cursor-pointer px-2 text-xs disabled:cursor-not-allowed ${
                              isActive
                                ? 'text-slate-600 hover:text-amber-700'
                                : 'border-emerald-300 text-emerald-700 hover:bg-emerald-50'
                            }`}
                          >
                            <Power className="mr-1 h-3 w-3" />
                            {isActive ? 'Disable' : 'Enable'}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            aria-label={`Edit ${holiday.name}`}
                            onClick={() => onEditHoliday(holiday)}
                            className="h-7 w-7 cursor-pointer p-0"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            aria-label={`Remove ${holiday.name}`}
                            onClick={() => onDeleteHoliday(holiday)}
                            className="h-7 w-7 cursor-pointer p-0 text-[#DC2626] hover:bg-red-50 hover:text-[#DC2626]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
