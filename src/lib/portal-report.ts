import { idOf } from './access-rules'
import { flagAtRisk, type AtRiskFlag } from './at-risk'
import { assignmentStatusForStudent } from './assignments'
import { calculateMastery } from './mastery'

/**
 * Shared portal reporting: one place that loads a staff member's
 * students, their attempts, per-topic mastery, at-risk flags and
 * assignment statuses — used by the class heatmap and the portal
 * dashboard so both views agree.
 */

export interface PortalStudentReport {
  id: string
  name: string
  email: string
  status: string
  classes: string[]
  /** Class ids parallel to `classes` (names). Membership checks must use
   * ids, never names: duplicate class names in one org would merge. */
  classIds: string[]
  attempts: number
  accuracy: number | null
  lastActivityAt: string | null
  perTopic: { topicId: string; topicName: string; subjectName: string; mastery: number | null; attemptCount: number; label: string }[]
  flags: AtRiskFlag[]
  assignments: { id: string; title: string; dueAt: string; status: string; scorePercent: number | null }[]
}

export async function loadPortalReport(
  payload: any,
  opts: { organizationId: string; teacherId?: string | null; classId?: string | null; topicId?: string | null; now?: Date },
): Promise<{ students: PortalStudentReport[]; classes: { id: string; name: string }[]; topics: { id: string; name: string; subjectName: string }[] }> {
  const now = opts.now ?? new Date()
  const classWhere: Record<string, unknown> = { organization: { equals: opts.organizationId } }
  if (opts.teacherId) classWhere.teachers = { contains: opts.teacherId }
  if (opts.classId) classWhere.id = { equals: opts.classId }
  const classes: any[] = (
    await payload.find({ collection: 'classes', where: classWhere, limit: 100, depth: 1, overrideAccess: true })
  ).docs

  const studentIds = new Set<string>()
  for (const c of classes) for (const s of c.students ?? []) {
    const id = idOf(s)
    if (id) studentIds.add(id)
  }
  const students: any[] = studentIds.size
    ? (await payload.find({ collection: 'users', where: { id: { in: [...studentIds] } }, limit: 500, depth: 0, overrideAccess: true })).docs
    : []
  const attempts: any[] = studentIds.size
    ? (await payload.find({ collection: 'attempts', where: { user: { in: [...studentIds] } }, limit: 2000, depth: 1, overrideAccess: true, sort: '-attemptedAt' })).docs
    : []
  const topics: any[] = (
    await payload.find({
      collection: 'topics',
      where: opts.topicId ? { id: { equals: opts.topicId } } : {},
      limit: 500,
      depth: 1,
      overrideAccess: true,
    })
  ).docs

  const assignments: any[] = (
    await payload.find({
      collection: 'assignments',
      where: { organization: { equals: opts.organizationId } },
      limit: 100,
      depth: 1,
      overrideAccess: true,
    })
  ).docs
  const sessions: any[] = studentIds.size
    ? (await payload.find({ collection: 'practiceSessions', where: { student: { in: [...studentIds] } }, limit: 1000, depth: 0, overrideAccess: true })).docs
    : []
  const quizAttempts: any[] = studentIds.size
    ? (await payload.find({ collection: 'quizAttempts', where: { user: { in: [...studentIds] } }, limit: 1000, depth: 0, overrideAccess: true, sort: '-attemptedAt' })).docs
    : []
  const completions: any[] = studentIds.size
    ? (await payload.find({ collection: 'completions', where: { user: { in: [...studentIds] } }, limit: 1000, depth: 0, overrideAccess: true })).docs
    : []

  const reports: PortalStudentReport[] = students.map((student: any) => {
    const sid = String(student.id)
    const mine = attempts.filter((a) => idOf(a.user) === sid)
    const accuracy = mine.length ? mine.filter((a) => a.isCorrect).length / mine.length : null
    const perTopic = topics.map((topic) => {
      const scoped = mine.filter((a) => idOf(a.question?.topic) === String(topic.id))
      const calc = calculateMastery(scoped.map((a) => ({ isCorrect: Boolean(a.isCorrect), attemptedAt: a.attemptedAt })))
      return {
        topicId: String(topic.id),
        topicName: topic.name,
        subjectName: typeof topic.subject === 'object' ? (topic.subject?.name ?? '') : '',
        ...calc,
      }
    })
    const myAssignments = assignments
      .filter((a) => {
        const klass = classes.find((c) => String(c.id) === idOf(a.class))
        return klass && (klass.students ?? []).some((s: unknown) => idOf(s) === sid)
      })
      .map((a) => {
        const quizId = idOf(a.quiz)
        const studyId = idOf(a.studyItem)
        const st = assignmentStatusForStudent({
          assignment: { type: a.type, dueAt: a.dueAt },
          sessions: sessions
            .filter((x) => idOf(x.student) === sid && idOf(x.assignment) === String(a.id))
            .map((x) => ({ status: x.status, completedAt: x.completedAt ?? null, score: x.score ?? 0, maxScore: x.maxScore ?? 0 })),
          quizAttempts: quizAttempts
            .filter((x) => idOf(x.user) === sid && quizId && idOf(x.content) === quizId)
            .map((x) => ({ attemptedAt: x.attemptedAt, score: x.score, total: x.total })),
          completions: completions
            .filter((x) => idOf(x.user) === sid && studyId && idOf(x.content) === studyId)
            .map((x) => ({ completedAt: x.completedAt })),
          now,
        })
        return { id: String(a.id), title: a.title, dueAt: a.dueAt, status: st.status, scorePercent: st.scorePercent }
      })
    const overdueCount = myAssignments.filter((a) => a.status === 'late').length
    const flags = flagAtRisk({
      lastActivityAt: mine[0]?.attemptedAt ?? null,
      attempts: mine.map((a) => ({ isCorrect: Boolean(a.isCorrect), attemptedAt: a.attemptedAt })),
      overdueAssignmentCount: overdueCount,
      now,
    })
    return {
      id: sid,
      name: student.name,
      email: student.email,
      status: student.status,
      classes: classes.filter((c) => (c.students ?? []).some((s: unknown) => idOf(s) === sid)).map((c) => c.name),
      classIds: classes.filter((c) => (c.students ?? []).some((s: unknown) => idOf(s) === sid)).map((c) => String(c.id)),
      attempts: mine.length,
      accuracy,
      lastActivityAt: mine[0]?.attemptedAt ?? null,
      perTopic,
      flags,
      assignments: myAssignments,
    }
  })

  return {
    students: reports,
    classes: classes.map((c) => ({ id: String(c.id), name: c.name })),
    topics: topics.map((t) => ({
      id: String(t.id),
      name: t.name,
      subjectName: typeof t.subject === 'object' ? (t.subject?.name ?? '') : '',
    })),
  }
}
