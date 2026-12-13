const MANILA_TIMEZONE = 'Asia/Manila'

const dateFormatter = new Intl.DateTimeFormat('en-PH', {
  timeZone: MANILA_TIMEZONE,
  year: 'numeric',
  month: 'short',
  day: 'numeric',
})

const dateTimeFormatter = new Intl.DateTimeFormat('en-PH', {
  timeZone: MANILA_TIMEZONE,
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

const weekdayFormatter = new Intl.DateTimeFormat('en-PH', {
  timeZone: MANILA_TIMEZONE,
  weekday: 'short',
})

const manilaIsoFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: MANILA_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function formatManilaDate(value: string | null | undefined): string {
  if (!value) return '—'
  const date = value.length === 10 ? new Date(`${value}T00:00:00+08:00`) : new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return dateFormatter.format(date)
}

export function formatManilaDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return dateTimeFormatter.format(date)
}

export function formatManilaWeekday(value: string | null | undefined): string {
  if (!value) return '—'
  const date = value.length === 10 ? new Date(`${value}T00:00:00+08:00`) : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return weekdayFormatter.format(date)
}

export function getManilaTodayIso(): string {
  return manilaIsoFormatter.format(new Date())
}
