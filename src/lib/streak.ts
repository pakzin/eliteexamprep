/**
 * Practice streak — pure and unit-tested.
 *
 * A streak is the number of consecutive calendar days (in the given
 * timezone, Asia/Karachi by default) on which the student did at
 * least one piece of practice activity, counting back from today.
 * If there is no activity today yet but there was yesterday, the
 * streak is still alive and counts through yesterday; a missed day
 * breaks it. Future-dated activity never extends a streak.
 */

export const DEFAULT_STREAK_TIME_ZONE = 'Asia/Karachi'

const dayFormatterCache = new Map<string, Intl.DateTimeFormat>()

function dayFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = dayFormatterCache.get(timeZone)
  if (cached) return cached
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  dayFormatterCache.set(timeZone, formatter)
  return formatter
}

/** Calendar day key (`YYYY-MM-DD`) for a timestamp in the timezone. */
export function dayKey(value: Date | string, timeZone: string = DEFAULT_STREAK_TIME_ZONE): string {
  const date = value instanceof Date ? value : new Date(value)
  return dayFormatter(timeZone).format(date)
}

function addDays(key: string, delta: number): string {
  const [y, m, d] = key.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d + delta))
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

/**
 * Current consecutive-day practice streak. `activityAt` is the list
 * of activity timestamps (attempts, quiz attempts, completions —
 * the caller decides what counts); duplicates and ordering do not
 * matter.
 */
export function currentStreak(
  activityAt: (Date | string)[],
  opts: { timeZone?: string; now?: Date | string } = {},
): number {
  const timeZone = opts.timeZone ?? DEFAULT_STREAK_TIME_ZONE
  const now = opts.now ? new Date(opts.now) : new Date()
  const today = dayKey(now, timeZone)
  const days = new Set<string>()
  for (const at of activityAt) {
    const key = dayKey(at, timeZone)
    if (key <= today) days.add(key)
  }
  if (days.size === 0) return 0
  // The streak is alive if today or yesterday has activity.
  let cursor = today
  if (!days.has(cursor)) {
    cursor = addDays(today, -1)
    if (!days.has(cursor)) return 0
  }
  let streak = 0
  while (days.has(cursor)) {
    streak += 1
    cursor = addDays(cursor, -1)
  }
  return streak
}
