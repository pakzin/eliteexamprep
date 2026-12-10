import { NextResponse, type NextRequest } from 'next/server'
import { canReadAssignment, idOf } from '@/lib/access-rules'
import { getSessionUser } from '@/lib/auth'
import { getLiveGrants } from '@/lib/grants'
import { getPayloadClient } from '@/lib/payload'
import { isSignalImportant } from '@/lib/question-importance'
import { buildSessionQuestions } from '@/lib/session-builder'
import { masterySnapshot, publicSessionQuestion, sessionTotalMarks } from '@/lib/sessions'
import { createSessionSchema } from '@/lib/validation'
import { timedLimitSeconds } from '@/lib/access-rules'

/**
 * GET /api/app/sessions?id=<id> — one session with its questions
 * (answers stripped), for the session page and for refresh-resume.
 * GET /api/app/sessions?list=active — the student's active sessions,
 * for the dashboard resume card.
 * POST /api/app/sessions — build a new session from grant-scoped
 * questions, weighted by mastery (see src/lib/session-builder.ts).
 */
export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user || user.role !== 'student' || !user.organizationId) {
    return NextResponse.json({ error: 'Students only.' }, { status: 403 })
  }
  const payload = await getPayloadClient()
  const url = new URL(request.url)
  const id = url.searchParams.get('id')

  if (url.searchParams.get('list') === 'active') {
    const res = await payload.find({
      collection: 'practiceSessions',
      where: { and: [{ student: { equals: user.id } }, { status: { equals: 'active' } }] },
      sort: '-startedAt',
      limit: 5,
      depth: 1,
      overrideAccess: true,
    })
    return NextResponse.json({
      sessions: res.docs.map((s: any) => ({
        id: String(s.id),
        subjectName: typeof s.subject === 'object' ? s.subject?.name : null,
        mode: s.mode,
        status: s.status,
        currentIndex: s.currentIndex ?? 0,
        total: Array.isArray(s.questionIds) ? s.questionIds.length : 0,
        startedAt: s.startedAt,
      })),
    })
  }

  if (!id) return NextResponse.json({ error: 'id is required.' }, { status: 400 })
  const session: any = await payload
    .findByID({ collection: 'practiceSessions', id, depth: 1, overrideAccess: true })
    .catch(() => null)
  if (!session || idOf(session.student) !== user.id) {
    return NextResponse.json({ error: 'Session not found.' }, { status: 404 })
  }
  const questionIds: string[] = Array.isArray(session.questionIds) ? session.questionIds : []
  const questions: any[] = []
  for (const qid of questionIds) {
    const q: any = await payload.findByID({ collection: 'questions', id: qid, depth: 2, overrideAccess: true }).catch(() => null)
    if (q) questions.push(q)
  }
  const timed = session.mode === 'timed'
  const remainingSeconds =
    timed && session.timeLimitSeconds
      ? Math.max(0, Math.floor((new Date(session.startedAt).getTime() + session.timeLimitSeconds * 1000 - Date.now()) / 1000))
      : null
  return NextResponse.json({
    session: {
      id: String(session.id),
      mode: session.mode,
      status: session.status,
      currentIndex: session.currentIndex ?? 0,
      score: session.score ?? 0,
      maxScore: session.maxScore ?? 0,
      startedAt: session.startedAt,
      completedAt: session.completedAt ?? null,
      timeLimitSeconds: session.timeLimitSeconds ?? null,
      remainingSeconds,
      answers: session.answers ?? [],
      masteryBefore: session.masteryBefore ?? null,
      masteryAfter: session.masteryAfter ?? null,
      subjectName: typeof session.subject === 'object' ? session.subject?.name : null,
      assignmentId: idOf(session.assignment),
    },
    questions: questions.map((q) => publicSessionQuestion(q, { timed })),
  })
}

export async function POST(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user || user.role !== 'student' || !user.organizationId) {
    return NextResponse.json({ error: 'Students only.' }, { status: 403 })
  }
  if (user.status !== 'active') {
    return NextResponse.json({ error: 'Your account is not active.' }, { status: 403 })
  }
  const body = await request.json().catch(() => null)
  const parsed = createSessionSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((i) => i.message).join('; ') }, { status: 400 })
  }
  const { subjectId, topicIds, length, mode, assignmentId } = parsed.data
  const payload = await getPayloadClient()

  const org: any = await payload
    .findByID({ collection: 'organizations', id: user.organizationId, depth: 0, overrideAccess: true })
    .catch(() => null)
  if (!org || org.status !== 'active') {
    return NextResponse.json({ error: 'Your organization is suspended. Contact your teacher.' }, { status: 403 })
  }
  const grants = await getLiveGrants(payload, user.organizationId)
  if (!grants.some((g) => g.subjectId === subjectId)) {
    return NextResponse.json(
      { error: 'Your organization does not have live exam access to this subject. Contact your teacher.' },
      { status: 403 },
    )
  }

  // Topics must belong to the chosen subject.
  const topics: any[] = (
    await payload.find({
      collection: 'topics',
      where: { and: [{ id: { in: topicIds } }, { subject: { equals: subjectId } }] },
      limit: 100,
      depth: 0,
      overrideAccess: true,
    })
  ).docs
  if (topics.length === 0) {
    return NextResponse.json({ error: 'Choose at least one topic in this subject.' }, { status: 400 })
  }
  const validTopicIds = topics.map((t) => String(t.id))

  let questionIds: string[]
  let found = 0
  let shortfallMessage: string | undefined

  if (mode === 'review') {
    const due: any[] = (
      await payload.find({
        collection: 'reviewItems',
        where: {
          and: [{ student: { equals: user.id } }, { dueAt: { less_than_equal: new Date().toISOString() } }],
        },
        sort: 'dueAt',
        limit: length,
        depth: 1,
        overrideAccess: true,
      })
    ).docs
    const dueInTopics = due.filter((d: any) => validTopicIds.includes(idOf(d.question?.topic) ?? ''))
    if (dueInTopics.length === 0) {
      return NextResponse.json({ error: 'No questions are due for review in these topics yet.' }, { status: 400 })
    }
    questionIds = dueInTopics.map((d: any) => String(idOf(d.question) ?? d.question))
    found = questionIds.length
  } else {
    const allQuestions: any[] = (
      await payload.find({
        collection: 'questions',
        where: { and: [{ isActive: { equals: true } }, { topic: { in: validTopicIds } }] },
        limit: 1000,
        depth: 1,
        overrideAccess: true,
      })
    ).docs
    const performances: any[] = (
      await payload.find({
        collection: 'topicPerformance',
        where: { user: { equals: user.id } },
        limit: 100,
        depth: 0,
        overrideAccess: true,
      })
    ).docs
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
    const recentAttempts: any[] = (
      await payload.find({
        collection: 'attempts',
        where: {
          and: [{ user: { equals: user.id } }, { isCorrect: { equals: true } }, { attemptedAt: { greater_than_equal: sevenDaysAgo } }],
        },
        limit: 1000,
        depth: 0,
        overrideAccess: true,
      })
    ).docs
    const built = buildSessionQuestions({
      questions: allQuestions.map((q) => ({
        id: String(q.id),
        topicId: idOf(q.topic) ?? '',
        subjectId: idOf(q.subject) ?? subjectId,
        difficulty: q.difficulty ?? 'medium',
        marks: q.marks ?? 1,
        // Importance weighting is agnostic to how the flag/signal
        // was set: the human flag OR the frequency signal (3+
        // distinct years) surfaces the question first in its
        // bucket. See src/lib/question-importance.ts.
        isImportant: q.isImportant === true || isSignalImportant({ yearsSeen: q.yearsSeen, importanceScore: q.importanceScore }),
      })),
      masteryByTopic: performances.map((p) => ({
        topicId: idOf(p.topic) ?? '',
        mastery: p.mastery ?? null,
        attemptCount: p.attemptCount ?? 0,
      })),
      recentCorrectQuestionIds: recentAttempts.map((a) => idOf(a.question) ?? ''),
      requestedLength: length,
      topicIds: validTopicIds,
    })
    questionIds = built.questionIds
    found = built.found
    shortfallMessage = built.shortfallMessage
    if (questionIds.length === 0) {
      return NextResponse.json({ error: 'No questions were found for this selection.' }, { status: 400 })
    }
  }

  const orderedQuestions: any[] = []
  for (const qid of questionIds) {
    const q: any = await payload.findByID({ collection: 'questions', id: qid, depth: 0, overrideAccess: true }).catch(() => null)
    if (q) orderedQuestions.push(q)
  }
  const maxScore = sessionTotalMarks(orderedQuestions)
  const startedAt = new Date()
  const timeLimitSeconds = mode === 'timed' ? timedLimitSeconds(maxScore) : null

  const performances: any[] = (
    await payload.find({
      collection: 'topicPerformance',
      where: { user: { equals: user.id } },
      limit: 100,
      depth: 0,
      overrideAccess: true,
    })
  ).docs

  let assignment: string | null = null
  if (assignmentId) {
    const a: any = await payload.findByID({ collection: 'assignments', id: assignmentId, depth: 0, overrideAccess: true }).catch(() => null)
    if (a) {
      // Link only assignments the student may actually read: same
      // org AND one of their classes (canReadAssignment, Sprint 4).
      // An assignment from another class/org is silently unlinked
      // rather than rejected, so a stale dashboard link cannot break
      // session creation.
      const myClasses: any[] = (
        await payload.find({
          collection: 'classes',
          where: { students: { contains: user.id } },
          limit: 100,
          depth: 0,
          overrideAccess: true,
        })
      ).docs
      const actor = { id: user.id, role: user.role, organizationId: user.organizationId }
      if (
        canReadAssignment(actor, { organizationId: idOf(a.organization), classId: idOf(a.class) ?? '' }, {
          studentClassIds: myClasses.map((c) => String(c.id)),
        })
      ) {
        assignment = String(a.id)
      }
    }
  }

  const session: any = await payload.create({
    collection: 'practiceSessions',
    data: {
      student: user.id,
      organization: user.organizationId,
      subject: subjectId,
      topics: validTopicIds,
      mode,
      questionIds,
      currentIndex: 0,
      status: 'active',
      startedAt: startedAt.toISOString(),
      timeLimitSeconds,
      score: 0,
      maxScore,
      assignment: assignment ?? null,
      answers: [],
      masteryBefore: masterySnapshot(performances),
    },
    overrideAccess: true,
  } as never)

  return NextResponse.json(
    {
      sessionId: String(session.id),
      found,
      requested: length,
      shortfallMessage: shortfallMessage ?? null,
      timeLimitSeconds,
    },
    { status: 201 },
  )
}
