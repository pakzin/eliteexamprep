/**
 * At-risk flags — pure and unit-tested. A student is flagged when:
 * - inactive for 7+ days (no attempt in that time, or never attempted
 *   and the account is older than 7 days — callers pass the last
 *   activity date, or null when there has been none),
 * - accuracy over the last 10 attempts fell by 15+ points compared
 *   with the 10 before (both windows need at least 5 attempts to
 *   avoid flagging on one or two answers),
 * - overdue on 2+ assignments.
 */

export interface AtRiskAttempt {
  isCorrect: boolean
  attemptedAt: string | Date
}

export type AtRiskFlagType = 'inactive' | 'accuracy-drop' | 'overdue-assignments'

export interface AtRiskFlag {
  type: AtRiskFlagType
  detail: string
}

export function flagAtRisk(opts: {
  lastActivityAt: string | Date | null
  attempts: AtRiskAttempt[]
  overdueAssignmentCount: number
  now?: Date | string
}): AtRiskFlag[] {
  const flags: AtRiskFlag[] = []
  const now = opts.now ? new Date(opts.now) : new Date()

  const last = opts.lastActivityAt ? new Date(opts.lastActivityAt).getTime() : null
  const daysSince = last === null ? null : (now.getTime() - last) / (24 * 60 * 60 * 1000)
  if (daysSince === null || daysSince >= 7) {
    flags.push({
      type: 'inactive',
      detail:
        daysSince === null
          ? 'No activity yet'
          : `Inactive for ${Math.floor(daysSince)} day${Math.floor(daysSince) === 1 ? '' : 's'}`,
    })
  }

  const sorted = [...opts.attempts].sort(
    (a, b) => new Date(b.attemptedAt).getTime() - new Date(a.attemptedAt).getTime(),
  )
  const recent = sorted.slice(0, 10)
  const previous = sorted.slice(10, 20)
  if (recent.length >= 5 && previous.length >= 5) {
    const accuracy = (list: AtRiskAttempt[]) =>
      list.filter((a) => a.isCorrect).length / list.length
    const drop = accuracy(previous) - accuracy(recent)
    if (drop >= 0.15) {
      flags.push({
        type: 'accuracy-drop',
        detail: `Accuracy fell from ${Math.round(accuracy(previous) * 100)}% to ${Math.round(accuracy(recent) * 100)}%`,
      })
    }
  }

  if (opts.overdueAssignmentCount >= 2) {
    flags.push({
      type: 'overdue-assignments',
      detail: `Overdue on ${opts.overdueAssignmentCount} assignments`,
    })
  }
  return flags
}
