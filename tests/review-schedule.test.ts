import { describe, expect, it } from 'vitest'
import { initialReview, isReviewDue, nextIntervalStep, scheduleReview } from '../src/lib/review-schedule'

const FROM = new Date('2027-04-05T10:00:00.000Z')

describe('review scheduling', () => {
  it('schedules a wrong answer for review after 1 day', () => {
    const r = scheduleReview({ lastResult: 'wrong', intervalStep: 2, from: FROM })
    expect(r.intervalStep).toBe(0)
    expect(r.intervalDays).toBe(1)
    expect(r.dueAt.toISOString()).toBe('2027-04-06T10:00:00.000Z')
  })

  it('advances correct reviews 1 → 3 → 7 → 21 days and caps at 21', () => {
    expect(scheduleReview({ lastResult: 'correct', intervalStep: 0, from: FROM }).intervalDays).toBe(3)
    expect(scheduleReview({ lastResult: 'correct', intervalStep: 1, from: FROM }).intervalDays).toBe(7)
    expect(scheduleReview({ lastResult: 'correct', intervalStep: 2, from: FROM }).intervalDays).toBe(21)
    expect(scheduleReview({ lastResult: 'correct', intervalStep: 3, from: FROM }).intervalDays).toBe(21)
    expect(nextIntervalStep('correct', 3)).toBe(3)
  })

  it('resets to 1 day on a wrong review', () => {
    expect(nextIntervalStep('wrong', 3)).toBe(0)
    expect(initialReview(FROM).dueAt.toISOString()).toBe('2027-04-06T10:00:00.000Z')
  })

  it('clamps out-of-range steps', () => {
    expect(nextIntervalStep('correct', 99)).toBe(3)
    expect(nextIntervalStep('wrong', -2)).toBe(0)
  })

  it('reports due items', () => {
    expect(isReviewDue('2027-04-05T10:00:00.000Z', FROM)).toBe(true)
    expect(isReviewDue('2027-04-06T10:00:00.000Z', FROM)).toBe(false)
  })
})
