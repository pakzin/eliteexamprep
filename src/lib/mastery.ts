export type MasteryLabel = 'Insufficient data' | 'Weak' | 'Developing' | 'Secure'

export interface ScoredAttempt {
  isCorrect: boolean
  attemptedAt: string | Date
}

/**
 * Recency-weighted accuracy (spec §6): the k-th most recent attempt
 * (k = 0 for the newest) has weight 0.9^k.
 * Returns null when there are no attempts.
 */
export function recencyWeightedAccuracy(attempts: ScoredAttempt[]): number | null {
  if (attempts.length === 0) return null
  const sorted = [...attempts].sort(
    (a, b) => new Date(b.attemptedAt).getTime() - new Date(a.attemptedAt).getTime(),
  )
  let weighted = 0
  let totalWeight = 0
  sorted.forEach((attempt, k) => {
    const weight = Math.pow(0.9, k)
    weighted += (attempt.isCorrect ? 1 : 0) * weight
    totalWeight += weight
  })
  return weighted / totalWeight
}

export function masteryLabel(attemptCount: number, mastery: number | null): MasteryLabel {
  if (attemptCount < 3 || mastery === null) return 'Insufficient data'
  if (mastery < 0.5) return 'Weak'
  if (mastery < 0.75) return 'Developing'
  return 'Secure'
}

export function calculateMastery(attempts: ScoredAttempt[]): {
  mastery: number | null
  attemptCount: number
  label: MasteryLabel
} {
  const mastery = recencyWeightedAccuracy(attempts)
  return { mastery, attemptCount: attempts.length, label: masteryLabel(attempts.length, mastery) }
}

/** Tailwind classes for a mastery label — colour *and* text, never colour alone. */
export const MASTERY_STYLES: Record<MasteryLabel, string> = {
  'Insufficient data': 'bg-slate-100 text-slate-600 ring-slate-300',
  Weak: 'bg-red-50 text-red-700 ring-red-200',
  Developing: 'bg-amber-50 text-amber-700 ring-amber-200',
  Secure: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
}
