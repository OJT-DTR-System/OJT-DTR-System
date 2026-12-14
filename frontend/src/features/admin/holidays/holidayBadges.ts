import type { HolidayType } from '@/types/holiday'

/* Shared badge labels, classes, and FullCalendar v7 colors for holiday types */
export const HOLIDAY_TYPE_BADGE: Record<
  HolidayType,
  { label: string; shortLabel: string; className: string; calendarColor: string }
> = {
  regular: {
    label: 'Regular Holiday',
    shortLabel: 'Regular',
    className: 'bg-[#CE1126]/10 text-[#CE1126] hover:bg-[#CE1126]/10',
    calendarColor: '#CE1126',
  },
  special_non_working: {
    label: 'Special Non-Working',
    shortLabel: 'Special Non-Working',
    className: 'bg-[#FCD116]/30 text-[#854D0E] hover:bg-[#FCD116]/30',
    calendarColor: '#CA8A04',
  },
  special_working: {
    label: 'Special Working',
    shortLabel: 'Special Working',
    className: 'bg-blue-100 text-blue-800 hover:bg-blue-100',
    calendarColor: '#2563EB',
  },
  local: {
    label: 'Local Holiday',
    shortLabel: 'Local',
    className: 'bg-purple-100 text-purple-800 hover:bg-purple-100',
    calendarColor: '#7C3AED',
  },
  office_suspension: {
    label: 'Office Suspension',
    shortLabel: 'Suspension',
    className: 'bg-amber-100 text-amber-800 hover:bg-amber-100',
    calendarColor: '#EA580C',
  },
}

export const PENDING_CANDIDATE_COLOR = '#F59E0B'
