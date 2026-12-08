/**
 * The one date formatter for the whole app. Dates render as
 * "5 Apr 2027" and date-times as "5 Apr 2027, 17:13" — never the
 * ambiguous 4/5/2027 format. The default timezone is Asia/Karachi;
 * pass a per-user IANA timezone when one is set.
 */

const DEFAULT_TIME_ZONE = 'Asia/Karachi'

function dateFormatter(timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  })
}

function timeFormatter(timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  })
}

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null
  const d = value instanceof Date ? value : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

export function formatDate(value: Date | string | null | undefined, timeZone: string = DEFAULT_TIME_ZONE): string {
  const d = toDate(value)
  if (!d) return '—'
  return dateFormatter(timeZone).format(d)
}

export function formatDateTime(
  value: Date | string | null | undefined,
  timeZone: string = DEFAULT_TIME_ZONE,
): string {
  const d = toDate(value)
  if (!d) return '—'
  return `${dateFormatter(timeZone).format(d)}, ${timeFormatter(timeZone).format(d)}`
}

/** Exam countdown copy uses the same date format. */
export function formatExamDate(value: Date | string | null | undefined, timeZone?: string): string {
  return formatDate(value, timeZone)
}

/**
 * The Monday starting the calendar week containing `value`, in the
 * given timezone (Asia/Karachi by default — the same default as
 * formatDate). Returns the ISO date key plus the display label.
 * A Sunday-night UTC attempt can already be Monday in Karachi, so
 * week buckets must be computed in the display timezone, not UTC
 * (Phase 5: the student-profile chart used Monday-UTC buckets).
 */
export function mondayOfWeek(
  value: Date | string,
  timeZone: string = DEFAULT_TIME_ZONE,
): { key: string; label: string } {
  const d = toDate(value)
  if (!d) return { key: '', label: '—' }
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  }).formatToParts(d)
  const get = (t: Intl.DateTimeFormatPartTypes): string => parts.find((p) => p.type === t)?.value ?? ''
  const weekdayIndex = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday'))
  const day = Number(get('day')) - (weekdayIndex < 0 ? 0 : weekdayIndex)
  const monday = new Date(Date.UTC(Number(get('year')), Number(get('month')) - 1, day))
  const key = monday.toISOString().slice(0, 10)
  return { key, label: formatDate(monday.toISOString(), timeZone) }
}
