/**
 * Assignment status derivation — pure given the student's
 * sessions / quiz attempts / completions for the assignment.
 * Status: not started | in progress | completed | late. A
 * completed-after-due assignment counts as late; an incomplete
 * assignment past its due date is late too.
 */

export type AssignmentStatus = 'not started' | 'in progress' | 'completed' | 'late'

export interface AssignmentInput {
  type: 'topicPractice' | 'quiz' | 'studyItem'
  dueAt: string | Date
}

export function assignmentStatusForStudent(opts: {
  assignment: AssignmentInput
  sessions: { status: string; completedAt?: string | Date | null; score: number; maxScore: number }[]
  quizAttempts: { attemptedAt: string | Date; score: number; total: number }[]
  completions: { completedAt: string | Date }[]
  now?: Date | string
}): { status: AssignmentStatus; scorePercent: number | null } {
  const now = opts.now ? new Date(opts.now) : new Date()
  const due = new Date(opts.assignment.dueAt).getTime()
  const overdue = now.getTime() > due

  if (opts.assignment.type === 'topicPractice') {
    const session = opts.sessions[0]
    if (!session) return { status: overdue ? 'late' : 'not started', scorePercent: null }
    const scorePercent = session.maxScore > 0 ? Math.round((session.score / session.maxScore) * 100) : null
    if (session.status === 'completed') {
      const completedAt = session.completedAt ? new Date(session.completedAt).getTime() : now.getTime()
      return { status: completedAt > due ? 'late' : 'completed', scorePercent }
    }
    return { status: overdue ? 'late' : 'in progress', scorePercent }
  }

  if (opts.assignment.type === 'quiz') {
    const best = opts.quizAttempts[0]
    if (!best) return { status: overdue ? 'late' : 'not started', scorePercent: null }
    const scorePercent = best.total > 0 ? Math.round((best.score / best.total) * 100) : null
    const attemptedAt = new Date(best.attemptedAt).getTime()
    return { status: attemptedAt > due ? 'late' : 'completed', scorePercent }
  }

  const completion = opts.completions[0]
  if (!completion) return { status: overdue ? 'late' : 'not started', scorePercent: null }
  const completedAt = new Date(completion.completedAt).getTime()
  return { status: completedAt > due ? 'late' : 'completed', scorePercent: null }
}
