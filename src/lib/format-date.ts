/**
 * The one date formatter for the whole app. Dates render as
 * "5 Apr 2027" and date-times as "5 Apr 2027, 17:13" — never the
 * ambiguous 4/5/2027 format. All formatting is in the Europe/London
 * neutral en-GB style with explicit 24-hour time; callers pass a
 * Date, an ISO string, or null/undefined.
 */

const DATE_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

const TIME_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'UTC',
})

export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return '—'
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) return '—'
  return DATE_FORMATTER.format(d)
}

export function formatDateTime(value: Date | string | null | undefined): string {
  if (!value) return '—'
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) return '—'
  return `${DATE_FORMATTER.format(d)}, ${TIME_FORMATTER.format(d)}`
}

/** Exam countdown copy uses the same date format. */
export function formatExamDate(value: Date | string | null | undefined): string {
  return formatDate(value)
}
