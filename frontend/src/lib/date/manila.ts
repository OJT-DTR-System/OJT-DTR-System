const MANILA_TIMEZONE = 'Asia/Manila'

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: MANILA_TIMEZONE,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

const shortDateFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: MANILA_TIMEZONE,
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})

const fullDateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: MANILA_TIMEZONE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

const timeFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: MANILA_TIMEZONE,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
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

export function formatManilaShortDate(value: string | null | undefined): string {
  if (!value) return '—'
  const date = value.length === 10 ? new Date(`${value}T00:00:00+08:00`) : new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return shortDateFormatter.format(date)
}

export function formatManilaFullDate(value: string | null | undefined): string {
  if (!value) return '—'
  const date = value.length === 10 ? new Date(`${value}T00:00:00+08:00`) : new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return fullDateFormatter.format(date)
}

export function formatManilaTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return timeFormatter.format(date)
}

export function formatManilaDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return `${dateFormatter.format(date)}, ${timeFormatter.format(date)}`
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

/* Format backend-provided minute totals into compact "Xh Ym" text and full screen-reader label */
export function formatDurationMinutes(totalMinutes: number): {
  short: string
  accessible: string
} {
  const safe = Math.max(0, Math.round(totalMinutes))
  if (safe === 0) {
    return { short: '0h', accessible: '0 hours' }
  }

  const hours = Math.floor(safe / 60)
  const minutes = safe % 60

  if (hours === 0) {
    return {
      short: `${minutes}m`,
      accessible: `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`,
    }
  }

  if (minutes === 0) {
    return {
      short: `${hours}h`,
      accessible: `${hours} ${hours === 1 ? 'hour' : 'hours'}`,
    }
  }

  return {
    short: `${hours}h ${minutes}m`,
    accessible: `${hours} ${hours === 1 ? 'hour' : 'hours'} ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`,
  }
}
