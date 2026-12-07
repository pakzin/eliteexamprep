import { NextResponse, type NextRequest } from 'next/server'
import { idOf } from '@/lib/access-rules'
import { assignmentStatusForStudent } from '@/lib/assignments'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { createAssignmentSchema } from '@/lib/validation'

/**
 * GET /api/app/assignments — staff: assignments in the org with
 * per-student status and score. Students: assignments for their
 * classes with their own status.
 * POST /api/app/assignments — staff create an assignment for a
 * class (topic practice, quiz, or study item).
 */
export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user || !user.organizationId) {
    return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  }
  const payload = await getPayloadClient()

  let classes: any[] = (
    await payload.find({
      collection: 'classes',
      where: { organization: { equals: user.organizationId } },
      limit: 100,
      depth: 1,
      overrideAccess: true,
    })
  ).docs
  if (user.role === 'teacher') {
    classes = classes.filter((c: any) => (c.teachers ?? []).some((t: unknown) => idOf(t) === user.id))
  }
  if (user.role === 'student') {
    classes = classes.filter((c: any) => (c.students ?? []).some((s: unknown) => idOf(s) === user.id))
  }
  const classIds = classes.map((c) => String(c.id))
  if (classIds.length === 0) return NextResponse.json({ assignments: [] })

  const assignments: any[] = (
    await payload.find({
      collection: 'assignments',
      where: { class: { in: classIds } },
      sort: 'dueAt',
      limit: 100,
      depth: 1,
      overrideAccess: true,
    })
  ).docs

  const studentIds = new Set<string>()
  for (const c of classes) for (const s of c.students ?? []) {
    const id = idOf(s)
    if (id) studentIds.add(id)
  }
  const students: any[] = studentIds.size
    ? (await payload.find({ collection: 'users', where: { id: { in: [...studentIds] } }, limit: 500, depth: 0, overrideAccess: true })).docs
    : []
  const sessions: any[] = studentIds.size
    ? (await payload.find({ collection: 'practiceSessions', where: { student: { in: [...studentIds] } }, limit: 1000, depth: 0, overrideAccess: true })).docs
    : []
  const quizAttempts: any[] = studentIds.size
    ? (await payload.find({ collection: 'quizAttempts', where: { user: { in: [...studentIds] } }, limit: 1000, depth: 0, overrideAccess: true, sort: '-attemptedAt' })).docs
    : []
  const completions: any[] = studentIds.size
    ? (await payload.find({ collection: 'completions', where: { user: { in: [...studentIds] } }, limit: 1000, depth: 0, overrideAccess: true })).docs
    : []

  const scopedStudents = user.role === 'student' ? students.filter((s) => String(s.id) === user.id) : students

  const result = assignments.map((a: any) => {
    const klass = classes.find((c) => String(c.id) === idOf(a.class))
    const classStudents = (klass?.students ?? []).map((s: unknown) => idOf(s)).filter(Boolean) as string[]
    const perStudent = scopedStudents
      .filter((s) => classStudents.includes(String(s.id)))
      .map((s) => {
        const sid = String(s.id)
        const mySessions = sessions
          .filter((x) => idOf(x.student) === sid && idOf(x.assignment) === String(a.id))
          .sort((x, y) => new Date(y.startedAt).getTime() - new Date(x.startedAt).getTime())
        const quizId = idOf(a.quiz)
        const studyId = idOf(a.studyItem)
        const myQuiz = quizAttempts.filter((x) => idOf(x.user) === sid && quizId && idOf(x.content) === quizId)
        const myCompletions = completions.filter((x) => idOf(x.user) === sid && studyId && idOf(x.content) === studyId)
        const status = assignmentStatusForStudent({
          assignment: { type: a.type, dueAt: a.dueAt },
          sessions: mySessions.map((x) => ({ status: x.status, completedAt: x.completedAt ?? null, score: x.score ?? 0, maxScore: x.maxScore ?? 0 })),
          quizAttempts: myQuiz.map((x) => ({ attemptedAt: x.attemptedAt, score: x.score, total: x.total })),
          completions: myCompletions.map((x) => ({ completedAt: x.completedAt })),
        })
        return { studentId: sid, name: s.name, email: s.email, ...status }
      })
    return {
      id: String(a.id),
      title: a.title,
      type: a.type,
      dueAt: a.dueAt,
      status: a.status,
      questionCount: a.questionCount,
      className: klass?.name ?? null,
      classId: idOf(a.class),
      topicIds: (a.topics ?? []).map((t: unknown) => idOf(t)).filter(Boolean),
      subjectId: null,
      quizId: idOf(a.quiz),
      studyItemId: idOf(a.studyItem),
      perStudent,
    }
  })
  return NextResponse.json({ assignments: result })
}

export async function POST(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user || (user.role !== 'orgAdmin' && user.role !== 'teacher') || !user.organizationId) {
    return NextResponse.json({ error: 'Organization staff only.' }, { status: 403 })
  }
  const body = await request.json().catch(() => null)
  const parsed = createAssignmentSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((i) => i.message).join('; ') }, { status: 400 })
  }
  const { classId, title, type, topicIds, quizId, studyItemId, questionCount, dueAt } = parsed.data
  const payload = await getPayloadClient()
  const klass: any = await payload
    .findByID({ collection: 'classes', id: classId, depth: 0, overrideAccess: true })
    .catch(() => null)
  if (!klass || idOf(klass.organization) !== user.organizationId) {
    return NextResponse.json({ error: 'Class not found.' }, { status: 404 })
  }
  if (user.role === 'teacher' && !(klass.teachers ?? []).some((t: unknown) => idOf(t) === user.id)) {
    return NextResponse.json({ error: 'You can only assign work to your own classes.' }, { status: 403 })
  }
  if (type === 'topicPractice' && topicIds.length === 0) {
    return NextResponse.json({ error: 'Choose at least one topic for a topic-practice assignment.' }, { status: 400 })
  }
  if (type === 'quiz' && !quizId) {
    return NextResponse.json({ error: 'Choose a quiz for a quiz assignment.' }, { status: 400 })
  }
  if (type === 'studyItem' && !studyItemId) {
    return NextResponse.json({ error: 'Choose a study item for a study-item assignment.' }, { status: 400 })
  }
  const created: any = await payload.create({
    collection: 'assignments',
    data: {
      organization: user.organizationId,
      class: classId,
      createdBy: user.id,
      title,
      type,
      topics: topicIds,
      quiz: quizId ?? null,
      studyItem: studyItemId ?? null,
      questionCount,
      dueAt: new Date(dueAt).toISOString(),
      status: 'active',
    },
    overrideAccess: true,
  } as never)
  return NextResponse.json({ id: String(created.id) }, { status: 201 })
}
