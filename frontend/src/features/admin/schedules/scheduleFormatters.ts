export const WEEKDAYS = [
  { value: 1, short: 'Mon' },
  { value: 2, short: 'Tue' },
  { value: 3, short: 'Wed' },
  { value: 4, short: 'Thu' },
  { value: 5, short: 'Fri' },
  { value: 6, short: 'Sat' },
  { value: 7, short: 'Sun' },
] as const

/* Format ISO weekday numbers into a compact range (e.g., Mon–Thu) or comma list */
export function formatWorkingDays(days: number[]): string {
  const sorted = [...days].sort((a, b) => a - b)
  if (sorted.length === 0) return '—'

  const isContiguous =
    sorted.length >= 3 && sorted.every((day, idx) => idx === 0 || day === sorted[idx - 1] + 1)

  if (isContiguous) {
    const first = WEEKDAYS.find((w) => w.value === sorted[0])?.short
    const last = WEEKDAYS.find((w) => w.value === sorted[sorted.length - 1])?.short
    if (first && last) return `${first}–${last}`
  }

  return WEEKDAYS.filter((day) => sorted.includes(day.value))
    .map((day) => day.short)
    .join(', ')
}

/* Format minutes into a concise hours label without redundant minute parentheticals */
export function formatHours(minutes: number | null): string {
  if (minutes === null) return 'No cap'
  const hours = minutes / 60
  const formatted = Number.isInteger(hours) ? String(hours) : hours.toFixed(1)
  return `${formatted} ${hours === 1 ? 'hr' : 'hrs'}`
}
