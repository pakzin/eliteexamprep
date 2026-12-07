import { describe, expect, it } from 'vitest'
import { computeMistakes } from '../src/lib/mistakes'

const t = (day: number) => `2027-04-${String(day).padStart(2, '0')}T10:00:00.000Z`

describe('computeMistakes', () => {
  it('lists a wrong question, latest first', () => {
    const entries = computeMistakes([
      { questionId: 'q1', isCorrect: false, attemptedAt: t(3), response: '2' },
      { questionId: 'q2', isCorrect: false, attemptedAt: t(5), response: '9' },
      { questionId: 'q3', isCorrect: true, attemptedAt: t(5), response: '3' },
    ])
    expect(entries.map((e) => e.questionId)).toEqual(['q2', 'q1'])
    expect(entries[0].resolved).toBe(false)
  })

  it('marks resolved after two correct answers since the last wrong one', () => {
    const entries = computeMistakes([
      { questionId: 'q1', isCorrect: false, attemptedAt: t(1), response: '2' },
      { questionId: 'q1', isCorrect: true, attemptedAt: t(2), response: '3' },
      { questionId: 'q1', isCorrect: true, attemptedAt: t(3), response: '3' },
    ])
    expect(entries).toHaveLength(1)
    expect(entries[0].resolved).toBe(true)
    expect(entries[0].correctAfterWrong).toBe(2)
  })

  it('stays unresolved with only one correct answer since the wrong one', () => {
    const entries = computeMistakes([
      { questionId: 'q1', isCorrect: false, attemptedAt: t(1), response: '2' },
      { questionId: 'q1', isCorrect: true, attemptedAt: t(2), response: '3' },
    ])
    expect(entries[0].resolved).toBe(false)
  })

  it('a newer wrong answer resets the correct count', () => {
    const entries = computeMistakes([
      { questionId: 'q1', isCorrect: false, attemptedAt: t(1), response: '2' },
      { questionId: 'q1', isCorrect: true, attemptedAt: t(2), response: '3' },
      { questionId: 'q1', isCorrect: true, attemptedAt: t(3), response: '3' },
      { questionId: 'q1', isCorrect: false, attemptedAt: t(4), response: '4' },
    ])
    expect(entries[0].resolved).toBe(false)
    expect(entries[0].correctAfterWrong).toBe(0)
  })
})
