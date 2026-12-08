import { NextResponse, type NextRequest } from 'next/server'
import { canStudentReadQuestion, idOf, isSessionExpired } from '@/lib/access-rules'
import { getSessionUser } from '@/lib/auth'
import { getLiveGrants } from '@/lib/grants'
import { recordAttempt } from '@/lib/learning-record'
import { markAnswer, markParts } from '@/lib/marking'
import { getPayloadClient } from '@/lib/payload'
import { checkRateLimit, payloadRateLimitStore, RATE_LIMITS, rateLimitResponse } from '@/lib/rate-limit'
import { masterySnapshot, parseSessionAnswers, updateReviewItem } from '@/lib/sessions'
import { answerSessionSchema } from '@/lib/validation'
import { reportError } from '@/lib/monitoring'

/** Complete a session that has run out of questions (or time). */
async function completeSession(payload: any, session: any, userId: string) {
  const performances: any[] = (
    await payload.find({
      collection: 'topicPerformance',
      where: { user: { equals: userId } },
      limit: 100,
      depth: 0,
      overrideAccess: true,
    })
  ).docs
  return payload.update({
    collection: 'practiceSessions',
    id: session.id,
    data: { status: 'completed', completedAt: new Date().toISOString(), masteryAfter: masterySnapshot(performances) },
    overrideAccess: true,
  } as never)
}

/**
 * POST /api/app/sessions/answer — mark one session question on the
 * server, record it through the Learning Record Service, advance
 * the session, and return feedback (correct/incorrect, worked
 * solution, marks) for that question only. Timed sessions are
 * enforced here: answers after startedAt + limit + 30s grace are
 * rejected and the session is completed with the rest unanswered.
 */
export async function POST(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user || user.role !== 'student' || !user.organizationId) {
    return NextResponse.json({ error: 'Students only.' }, { status: 403 })
  }
  try {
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

    const body = await request.json().catch(() => null)
    const parsed = answerSessionSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues.map((i) => i.message).join('; ') }, { status: 400 })
    }
    const { sessionId, questionId, response, responses, clientAttemptId, index, hintsUsed } = parsed.data

    const session: any = await payload
      .findByID({ collection: 'practiceSessions', id: sessionId, depth: 0, overrideAccess: true })
      .catch(() => null)
    if (!session || idOf(session.student) !== user.id) {
      return NextResponse.json({ error: 'Session not found.' }, { status: 404 })
    }
    if (session.status !== 'active') {
      return NextResponse.json({ error: 'This session is already finished.' }, { status: 400 })
    }
    const questionIds: string[] = Array.isArray(session.questionIds) ? session.questionIds : []
    const currentIndex: number = session.currentIndex ?? 0
    if (typeof index === 'number' && index !== currentIndex) {
      return NextResponse.json({ error: 'This question has already been answered. Refresh the session.' }, { status: 409 })
    }
    if (questionIds[currentIndex] !== questionId) {
      return NextResponse.json({ error: 'That is not the current question in this session.' }, { status: 400 })
    }

    // Timed expiry is enforced on the server, not just in the browser.
    if (session.mode === 'timed' && isSessionExpired(session.startedAt, session.timeLimitSeconds)) {
      const answers = parseSessionAnswers(session.answers)
      const remaining = questionIds.slice(currentIndex)
      const remainingQuestions: any[] = []
      for (const qid of remaining) {
        const q: any = await payload.findByID({ collection: 'questions', id: qid, depth: 0, overrideAccess: true }).catch(() => null)
        if (q) remainingQuestions.push(q)
      }
      for (const q of remainingQuestions) {
        const maxMarks =
          Array.isArray(q.parts) && q.parts.length > 0
            ? q.parts.reduce((n: number, p: any) => n + (p.marks ?? 1), 0)
            : (q.marks ?? 1)
        answers.push({
          questionId: String(q.id),
          response: '',
          isCorrect: false,
          marksAwarded: 0,
          maxMarks,
        })
      }
      await payload.update({
        collection: 'practiceSessions',
        id: session.id,
        data: { answers, currentIndex: questionIds.length },
        overrideAccess: true,
      } as never)
      await completeSession(payload, session, user.id)
      return NextResponse.json({ expired: true, done: true })
    }

    const question: any = await payload
      .findByID({ collection: 'questions', id: questionId, depth: 1, overrideAccess: true })
      .catch(() => null)
    if (!question || !question.isActive) {
      return NextResponse.json({ error: 'Question not found.' }, { status: 404 })
    }
    const org: any = await payload
      .findByID({ collection: 'organizations', id: user.organizationId, depth: 0, overrideAccess: true })
      .catch(() => null)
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

    const parts: any[] = Array.isArray(question.parts) ? question.parts : []
    let isCorrect: boolean
    let marksAwarded: number
    let maxMarks: number
    let feedback: Record<string, unknown>
    let storedResponse: string

    if (parts.length > 0) {
      const partResponses = responses ?? []
      const marked = markParts(
        parts.map((p) => ({
          answerType: p.answerType,
          correctAnswer: String(p.correctAnswer),
          tolerance: p.tolerance ?? 0.01,
          options: p.options ?? [],
          marks: p.marks ?? 1,
        })),
        parts.map((_, i) => partResponses[i] ?? ''),
      )
      isCorrect = marked.allCorrect
      marksAwarded = marked.score
      maxMarks = marked.maxScore
      storedResponse = JSON.stringify(partResponses)
      feedback = {
        perPart: marked.perPart.map((p, i) => ({
          isCorrect: p.isCorrect,
          marksAwarded: p.marksAwarded,
          maxMarks: p.maxMarks,
          correctAnswer: String(parts[i].correctAnswer),
          workedSolution: parts[i].workedSolution ?? null,
          invalid: p.invalid ?? null,
        })),
        correctAnswers: parts.map((p) => String(p.correctAnswer)),
      }
    } else {
      if (response === undefined) {
        return NextResponse.json({ error: 'Answer is required.' }, { status: 400 })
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
      isCorrect = marked.isCorrect
      marksAwarded = marked.isCorrect ? (question.marks ?? 1) : 0
      maxMarks = question.marks ?? 1
      storedResponse = response
      feedback = {
        correctAnswer: String(question.correctAnswer),
        workedSolution: question.workedSolution ?? null,
      }
    }

    const topicId = idOf(question.topic) ?? ''
    await recordAttempt(payload, {
      userId: user.id,
      questionId: String(question.id),
      topicId,
      response: storedResponse,
      isCorrect,
      source: 'practice',
      clientAttemptId,
    })
    await updateReviewItem(payload, user.id, String(question.id), isCorrect)

    const answers = parseSessionAnswers(session.answers)
    answers.push({
      questionId: String(question.id),
      response: storedResponse,
      responses: responses ?? undefined,
      isCorrect,
      marksAwarded,
      maxMarks,
      hintsUsed: hintsUsed ?? 0,
      ...(feedback.correctAnswer ? { correctAnswer: feedback.correctAnswer as string } : {}),
      ...(feedback.correctAnswers ? { correctAnswers: feedback.correctAnswers as string[] } : {}),
      workedSolution: (feedback.workedSolution as string | null) ?? null,
      perPart: (feedback.perPart as any) ?? undefined,
    })
    const nextIndex = currentIndex + 1
    const done = nextIndex >= questionIds.length
    await payload.update({
      collection: 'practiceSessions',
      id: session.id,
      data: {
        answers,
        currentIndex: nextIndex,
        score: (session.score ?? 0) + marksAwarded,
      },
      overrideAccess: true,
    } as never)
    if (done) await completeSession(payload, session, user.id)

    return NextResponse.json({
      isCorrect,
      marksAwarded,
      maxMarks,
      ...feedback,
      done,
      score: (session.score ?? 0) + marksAwarded,
      maxScore: session.maxScore ?? 0,
      nextIndex,
    })
  } catch (e) {
    await reportError(e, { route: 'sessions/answer', userId: user.id })
    return NextResponse.json({ error: 'Could not mark that answer. Try again.' }, { status: 500 })
  }
}
