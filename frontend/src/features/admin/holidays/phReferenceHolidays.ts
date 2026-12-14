import type { Holiday, HolidayCandidate, HolidayType } from '@/types/holiday'

export interface ReferenceHoliday {
  id: string
  holiday_date: string
  name: string
  type: HolidayType
}

/* Known Lunar New Year dates in Asia/Manila for common OJT planning years */
const CHINESE_NEW_YEAR_DATES: Record<number, string> = {
  2024: '2024-02-10',
  2025: '2025-01-29',
  2026: '2026-02-17',
  2027: '2027-02-06',
  2028: '2028-01-26',
  2029: '2029-02-13',
  2030: '2030-02-03',
}

/* Format year, 1-based month, and day into YYYY-MM-DD */
function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/* Shift a calendar date by a whole number of days in UTC to avoid DST/local drift */
function addDays(year: number, month: number, day: number, offset: number): string {
  const date = new Date(Date.UTC(year, month - 1, day + offset))
  return toIsoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate())
}

/* Compute Gregorian Easter Sunday (month 1-12, day 1-31) via Meeus/Jones/Butcher algorithm */
function getEasterSunday(year: number): { month: number; day: number } {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return { month, day }
}

/* Compute National Heroes Day (last Monday of August) for a given year */
function getLastMondayOfAugust(year: number): string {
  const aug31 = new Date(Date.UTC(year, 7, 31))
  const dayOfWeek = aug31.getUTCDay()
  const daysBackToMonday = (dayOfWeek + 6) % 7
  return toIsoDate(year, 8, 31 - daysBackToMonday)
}

/* Build standard Philippine regular and special holidays for a given year as calendar references */
export function getPhilippineReferenceHolidaysForYear(year: number): ReferenceHoliday[] {
  const easter = getEasterSunday(year)
  const items: Array<{ date: string; name: string; type: HolidayType }> = [
    { date: toIsoDate(year, 1, 1), name: "New Year's Day", type: 'regular' },
    { date: toIsoDate(year, 2, 25), name: 'EDSA People Power Revolution Anniversary', type: 'special_working' },
    { date: addDays(year, easter.month, easter.day, -3), name: 'Maundy Thursday', type: 'regular' },
    { date: addDays(year, easter.month, easter.day, -2), name: 'Good Friday', type: 'regular' },
    { date: addDays(year, easter.month, easter.day, -1), name: 'Black Saturday', type: 'special_non_working' },
    { date: toIsoDate(year, 4, 9), name: 'Araw ng Kagitingan', type: 'regular' },
    { date: toIsoDate(year, 5, 1), name: 'Labor Day', type: 'regular' },
    { date: toIsoDate(year, 6, 12), name: 'Independence Day', type: 'regular' },
    { date: toIsoDate(year, 8, 21), name: 'Ninoy Aquino Day', type: 'special_non_working' },
    { date: getLastMondayOfAugust(year), name: 'National Heroes Day', type: 'regular' },
    { date: toIsoDate(year, 11, 1), name: "All Saints' Day", type: 'special_non_working' },
    { date: toIsoDate(year, 11, 2), name: "All Souls' Day", type: 'special_non_working' },
    { date: toIsoDate(year, 11, 30), name: 'Bonifacio Day', type: 'regular' },
    {
      date: toIsoDate(year, 12, 8),
      name: 'Feast of the Immaculate Conception',
      type: 'special_non_working',
    },
    { date: toIsoDate(year, 12, 24), name: 'Christmas Eve', type: 'special_non_working' },
    { date: toIsoDate(year, 12, 25), name: 'Christmas Day', type: 'regular' },
    { date: toIsoDate(year, 12, 30), name: 'Rizal Day', type: 'regular' },
    { date: toIsoDate(year, 12, 31), name: 'Last Day of the Year', type: 'special_non_working' },
  ]

  const chineseNewYear = CHINESE_NEW_YEAR_DATES[year]
  if (chineseNewYear) {
    items.push({
      date: chineseNewYear,
      name: 'Chinese New Year',
      type: 'special_non_working',
    })
  }

  return items
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name))
    .map((item) => ({
      id: `ref-${item.date}-${item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      holiday_date: item.date,
      name: item.name,
      type: item.type,
    }))
}

/* Normalize holiday names to detect duplicates across Nager.Date aliases and manual entries */
function normalizeHolidayName(name: string): string {
  return name
    .toLowerCase()
    .replace(/labour/g, 'labor')
    .replace(/holy saturday/g, 'black saturday')
    .replace(/new year'?s? eve/g, 'last day of the year')
    .replace(/day of valor/g, 'araw ng kagitingan')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/* Check whether an existing holiday/candidate name matches a reference holiday on the same date */
function isSameHolidayName(existingName: string, referenceName: string): boolean {
  const a = normalizeHolidayName(existingName)
  const b = normalizeHolidayName(referenceName)
  return a === b || a.includes(b) || b.includes(a)
}

/* Return reference PH holidays for selectedYear plus adjacent Dec/Jan spillover, excluding already-recorded dates/names */
export function getVisibleReferenceHolidays(
  selectedYear: number,
  holidays: Holiday[],
  pendingCandidates: HolidayCandidate[],
): ReferenceHoliday[] {
  const spilloverPrevDec = getPhilippineReferenceHolidaysForYear(selectedYear - 1).filter((item) =>
    item.holiday_date.startsWith(`${selectedYear - 1}-12-`),
  )
  const currentYear = getPhilippineReferenceHolidaysForYear(selectedYear)
  const spilloverNextJan = getPhilippineReferenceHolidaysForYear(selectedYear + 1).filter((item) =>
    item.holiday_date.startsWith(`${selectedYear + 1}-01-`),
  )

  const existingByDate = new Map<string, string[]>()
  for (const holiday of holidays) {
    const names = existingByDate.get(holiday.holiday_date) ?? []
    names.push(holiday.name)
    existingByDate.set(holiday.holiday_date, names)
  }
  for (const candidate of pendingCandidates) {
    const names = existingByDate.get(candidate.holiday_date) ?? []
    names.push(candidate.name)
    existingByDate.set(candidate.holiday_date, names)
  }

  return [...spilloverPrevDec, ...currentYear, ...spilloverNextJan].filter((ref) => {
    const existingNames = existingByDate.get(ref.holiday_date)
    if (!existingNames) return true
    return !existingNames.some((existingName) => isSameHolidayName(existingName, ref.name))
  })
}
