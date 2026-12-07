import { NextResponse, type NextRequest } from 'next/server'
import { idOf } from '@/lib/access-rules'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { calculateMastery } from '@/lib/mastery'

/**
 * GET /api/app/progress?classId=&topicId=&format=csv
 * Class progress for staff: each student's attempts, accuracy and
 * topic mastery labels, filterable by class and topic, with CSV export.
 * Teachers see only students in their own classes.
 */
export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user || (user.role !== 'orgAdmin' && user.role !== 'teacher') || !user.organizationId) {
    return NextResponse.json({ error: 'Organization staff only.' }, { status: 403 })
  }
  const payload = await getPayloadClient()
  const url = new URL(request.url)
  const classId = url.searchParams.get('classId')
  const topicId = url.searchParams.get('topicId')
  const format = url.searchParams.get('format')

  const classWhere: Record<string, unknown> = { organization: { equals: user.organizationId } }
  if (user.role === 'teacher') classWhere.teachers = { contains: user.id }
  if (classId) classWhere.id = { equals: classId }
  const classes: any[] = (
    await payload.find({ collection: 'classes', where: classWhere as never, limit: 100, depth: 1, overrideAccess: true })
  ).docs

  const studentIds = new Set<string>()
  for (const c of classes) {
    for (const s of c.students ?? []) {
      const id = idOf(s)
      if (id) studentIds.add(id)
    }
  }
  const students: any[] = studentIds.size
    ? (await payload.find({ collection: 'users', where: { id: { in: [...studentIds] } }, limit: 500, depth: 0, overrideAccess: true })).docs
    : []

  const attempts: any[] = studentIds.size
    ? (await payload.find({ collection: 'attempts', where: { user: { in: [...studentIds] } }, limit: 2000, depth: 1, overrideAccess: true, sort: '-attemptedAt' })).docs
    : []

  const quizAttempts: any[] = studentIds.size
    ? (await payload.find({ collection: 'quizAttempts', where: { user: { in: [...studentIds] } }, limit: 2000, depth: 1, overrideAccess: true, sort: '-attemptedAt' })).docs
    : []
  const completions: any[] = studentIds.size
    ? (await payload.find({ collection: 'completions', where: { user: { in: [...studentIds] } }, limit: 2000, depth: 0, overrideAccess: true })).docs
    : []

  const topicWhere: Record<string, unknown> = {}
  if (topicId) topicWhere.id = { equals: topicId }
  const topics: any[] = (await payload.find({ collection: 'topics', where: topicWhere as never, limit: 500, depth: 1, overrideAccess: true })).docs

  const rows = students.map((student) => {
    const studentAttempts = attempts.filter((a) => idOf(a.user) === String(student.id))
    const accuracy =
      studentAttempts.length === 0
        ? null
        : studentAttempts.filter((a) => a.isCorrect).length / studentAttempts.length
    const perTopic = topics.map((topic) => {
      const scoped = studentAttempts.filter((a) => idOf(a.question?.topic) === String(topic.id))
      const { mastery, attemptCount, label } = calculateMastery(
        scoped.map((a) => ({ isCorrect: Boolean(a.isCorrect), attemptedAt: a.attemptedAt })),
      )
      return {
        topicId: String(topic.id),
        topicName: topic.name,
        mastery,
        attemptCount,
        label,
      }
    })
    const classNames = classes.filter((c) => (c.students ?? []).some((s: unknown) => idOf(s) === String(student.id))).map((c) => c.name)
    const studentQuiz = quizAttempts.filter((a) => idOf(a.user) === String(student.id))
    const validQuiz = studentQuiz.filter((a) => a.total > 0)
    const quizBest = validQuiz.length === 0 ? null : Math.max(...validQuiz.map((a) => a.score / a.total))
    return {
      studentId: String(student.id),
      name: student.name,
      email: student.email,
      status: student.status,
      classes: classNames,
      attempts: studentAttempts.length,
      accuracy,
      quizAttempts: studentQuiz.length,
      quizBest,
      completedItems: completions.filter((c) => idOf(c.user) === String(student.id)).length,
      topics: topicId ? perTopic.filter((t) => t.topicId === topicId) : perTopic,
    }
  })

  if (format === 'csv') {
    const header = 'student,email,status,classes,attempts,accuracy,quiz_attempts,quiz_best,completed_items,topic,topic_attempts,topic_mastery,topic_label'
    const lines = [header]
    for (const row of rows) {
      const base = [row.name, row.email, row.status, row.classes.join('; '), row.attempts, row.accuracy ?? '', row.quizAttempts, row.quizBest ?? '', row.completedItems]
      if (row.topics.length === 0) {
        lines.push([...base, '', '', '', ''].map(csvCell).join(','))
      } else {
        for (const t of row.topics) {
          lines.push([...base, t.topicName, t.attemptCount, t.mastery ?? '', t.label].map(csvCell).join(','))
        }
      }
    }
    return new NextResponse(lines.join('\n'), {
      headers: { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="class-progress.csv"' },
    })
  }
  return NextResponse.json({ rows, classes: classes.map((c) => ({ id: String(c.id), name: c.name })), topics: topics.map((t) => ({ id: String(t.id), name: t.name })) })
}

function csvCell(v: unknown): string {
  const s = String(v ?? '')
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
