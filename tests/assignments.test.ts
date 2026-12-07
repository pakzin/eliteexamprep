import { describe, expect, it } from 'vitest'
import { assignmentStatusForStudent } from '../src/lib/assignments'

const NOW = '2027-04-05T10:00:00.000Z'
const FUTURE = '2027-04-10T10:00:00.000Z'
const PAST = '2027-04-01T10:00:00.000Z'

describe('assignment status', () => {
  it('topic practice: not started, in progress, completed, late', () => {
    const base = { assignment: { type: 'topicPractice' as const, dueAt: FUTURE }, sessions: [], quizAttempts: [], completions: [], now: NOW }
    expect(assignmentStatusForStudent(base).status).toBe('not started')
    expect(assignmentStatusForStudent({ ...base, sessions: [{ status: 'active', score: 3, maxScore: 10 }] }).status).toBe('in progress')
    expect(assignmentStatusForStudent({ ...base, sessions: [{ status: 'completed', completedAt: NOW, score: 8, maxScore: 10 }] })).toEqual({
      status: 'completed',
      scorePercent: 80,
    })
    expect(assignmentStatusForStudent({ ...base, assignment: { type: 'topicPractice', dueAt: PAST } }).status).toBe('late')
    expect(
      assignmentStatusForStudent({
        ...base,
        assignment: { type: 'topicPractice', dueAt: PAST },
        sessions: [{ status: 'completed', completedAt: NOW, score: 8, maxScore: 10 }],
      }).status,
    ).toBe('late')
  })

  it('quiz: completed with best score, or late when overdue', () => {
    const base = { assignment: { type: 'quiz' as const, dueAt: FUTURE }, sessions: [], quizAttempts: [], completions: [], now: NOW }
    expect(assignmentStatusForStudent({ ...base, quizAttempts: [{ attemptedAt: NOW, score: 2, total: 3 }] })).toEqual({
      status: 'completed',
      scorePercent: 67,
    })
    expect(assignmentStatusForStudent({ ...base, assignment: { type: 'quiz', dueAt: PAST } }).status).toBe('late')
  })

  it('study item: completion marks it completed', () => {
    const base = { assignment: { type: 'studyItem' as const, dueAt: FUTURE }, sessions: [], quizAttempts: [], completions: [], now: NOW }
    expect(assignmentStatusForStudent({ ...base, completions: [{ completedAt: NOW }] }).status).toBe('completed')
    expect(assignmentStatusForStudent(base).status).toBe('not started')
  })
})
