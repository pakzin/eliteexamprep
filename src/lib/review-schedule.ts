/**
 * Spaced-review scheduling — pure and unit-tested.
 *
 * A wrong answer schedules a review after 1 day. A correct review
 * moves the item to 3, then 7, then 21 days. A wrong review resets
 * it to 1 day. `intervalStep` is 0..3 and indexes REVIEW_INTERVALS_DAYS
 * for the *next* due date after a correct answer, except that a
 * correct answer at step 0 goes to 3 days (step 1).
 */

export const REVIEW_INTERVALS_DAYS = [1, 3, 7, 21] as const

export type ReviewResult = 'correct' | 'wrong'

export function nextIntervalStep(lastResult: ReviewResult, intervalStep: number): number {
  const step = Math.min(3, Math.max(0, Math.floor(intervalStep)))
  if (lastResult === 'wrong') return 0
  return Math.min(3, step + 1)
}

export function scheduleReview(opts: {
  lastResult: ReviewResult
  intervalStep: number
  from?: Date | string
}): { dueAt: Date; intervalStep: number; intervalDays: number } {
  const from = opts.from ? new Date(opts.from) : new Date()
  const step = nextIntervalStep(opts.lastResult, opts.intervalStep)
  const intervalDays = REVIEW_INTERVALS_DAYS[step]
  const dueAt = new Date(from.getTime() + intervalDays * 24 * 60 * 60 * 1000)
  return { dueAt, intervalStep: step, intervalDays }
}

/** First review for a newly-wrong question: due in 1 day, step 0. */
export function initialReview(from?: Date | string): { dueAt: Date; intervalStep: number; intervalDays: number } {
  return scheduleReview({ lastResult: 'wrong', intervalStep: 0, from })
}

export function isReviewDue(dueAt: Date | string, now: Date | string = new Date()): boolean {
  return new Date(dueAt).getTime() <= new Date(now).getTime()
}
