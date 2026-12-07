import { NextResponse, type NextRequest } from 'next/server'
import { canStudentReadQuestion, idOf } from '@/lib/access-rules'
import { getSessionUser } from '@/lib/auth'
import { getLiveGrants } from '@/lib/grants'
import { recordAttempt } from '@/lib/learning-record'
import { markAnswer } from '@/lib/marking'
import { getPayloadClient } from '@/lib/payload'
import { checkRateLimit, payloadRateLimitStore, RATE_LIMITS, rateLimitResponse } from '@/lib/rate-limit'
import { submitAttemptSchema } from '@/lib/validation'

/**
 * POST /api/app/practice — mark one attempt on the server.
 * The correct answer and worked solution are never sent to the browser
 * before submission; they are revealed only in this response, after
 * the attempt has been saved through the Learning Record Service.
 */
export async function POST(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user || user.role !== 'student') {
    return NextResponse.json({ error: 'Students only.' }, { status: 403 })
  }
  if (user.status !== 'active' || !user.organizationId) {
    return NextResponse.json({ error: 'Your account is not active.' }, { status: 403 })
  }

  const body = await request.json().catch(() => null)
  const parsed = submitAttemptSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((i) => i.message).join('; ') }, { status: 400 })
  }
  const { questionId, response, clientAttemptId, source } = parsed.data
  const payload = await getPayloadClient()
  const limit = await checkRateLimit(
    payloadRateLimitStore(payload as never),
    `answer:${user.id}`,
    RATE_LIMITS.answerSubmit.limit,
    RATE_LIMITS.answerSubmit.windowMs,
  )
  if (!limit.allowed) {
    return rateLimitResponse(limit, 'Too many answers submitted. Slow down and try again in a minute.')
  }

  const question: any = await payload.findByID({
    collection: 'questions',
    id: questionId,
    depth: 1,
    overrideAccess: true,
  }).catch(() => null)
  if (!question || !question.isActive) {
    return NextResponse.json({ error: 'Question not found.' }, { status: 404 })
  }

  // Server-side access check: the student must hold a live grant
  // covering this question's subject, in an active organization.
  const org: any = await payload.findByID({
    collection: 'organizations',
    id: user.organizationId,
    depth: 0,
    overrideAccess: true,
  }).catch(() => null)
  const grants = await getLiveGrants(payload, user.organizationId)
  const subjectId = idOf(question.subject) ?? idOf(question.topic?.subject)
  const allowed = canStudentReadQuestion(
    { id: user.id, role: 'student', organizationId: user.organizationId, status: user.status },
    { id: String(question.id), subjectId: subjectId ?? '', isActive: question.isActive },
    grants,
    org ? { id: String(org.id), type: org.type, status: org.status } : null,
  )
  if (!allowed) {
    return NextResponse.json({ error: 'Your organization does not have access to this question.' }, { status: 403 })
  }

  const marked = markAnswer(
    {
      answerType: question.answerType,
      correctAnswer: String(question.correctAnswer),
      tolerance: question.tolerance ?? 0.01,
      options: question.options ?? [],
    },
    response,
  )
  if (marked.invalid) {
    return NextResponse.json({ error: marked.invalid }, { status: 422 })
  }

  const topicId = idOf(question.topic) ?? ''
  const { attempt, duplicate, performance } = await recordAttempt(payload, {
    userId: user.id,
    questionId: String(question.id),
    topicId,
    response,
    isCorrect: marked.isCorrect,
    source,
    clientAttemptId,
  })

  return NextResponse.json({
    isCorrect: marked.isCorrect,
    correctAnswer: String(question.correctAnswer),
    workedSolution: question.workedSolution ?? null,
    attemptId: String(attempt.id),
    duplicate: duplicate ?? false,
    performance: performance ?? null,
  })
}
