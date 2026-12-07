import { NextResponse, type NextRequest } from 'next/server'
import { idOf } from '@/lib/access-rules'
import { getSessionUser } from '@/lib/auth'
import {
  checkRevision,
  gradeQuiz,
  validateLearningContent,
  type QuizDocument,
} from '@/lib/learning-content'
import { getPayloadClient } from '@/lib/payload'
import { assertStudentMayUseContent } from '@/lib/study'
import { submitQuizSchema } from '@/lib/validation'

/**
 * POST /api/app/study/attempts — grade one quiz attempt on the server.
 * The answer key and explanations live only in the published snapshot
 * and are revealed in this response, after the attempt has been saved.
 * Replays with the same clientAttemptId return the original result.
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
  const parsed = submitQuizSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((i) => i.message).join('; ') }, { status: 400 })
  }
  const { contentId, revision, answers, clientAttemptId } = parsed.data
  const payload = await getPayloadClient()

  const gate = await assertStudentMayUseContent(payload, user, contentId)
  if ('status' in gate) return NextResponse.json({ error: gate.error }, { status: gate.status })
  const doc = gate.doc
  if (doc.kind !== 'quiz') {
    return NextResponse.json({ error: 'Choose a published quiz.' }, { status: 422 })
  }
  const revisionCheck = checkRevision(doc.revision ?? 0, revision)
  if (!revisionCheck.ok) return NextResponse.json({ error: revisionCheck.error }, { status: 409 })

  const { content } = validateLearningContent(doc.publishedSnapshot ?? doc.document)
  if (!content || content.kind !== 'quiz') {
    return NextResponse.json({ error: 'This quiz is not available.' }, { status: 422 })
  }
  const quiz = content as QuizDocument

  // Idempotent replay: the same clientAttemptId returns the original.
  if (clientAttemptId) {
    const existing: any[] = (
      await payload.find({
        collection: 'quizAttempts',
        where: { and: [{ user: { equals: user.id } }, { clientAttemptId: { equals: clientAttemptId } }] },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
    ).docs
    if (existing.length > 0) {
      const prior = existing[0]
      const graded = gradeQuiz(quiz, prior.answers ?? [])
      const feedback = 'error' in graded ? [] : graded.feedback
      return NextResponse.json({
        attemptId: String(prior.id),
        duplicate: true,
        score: prior.score,
        total: prior.total,
        feedback,
      })
    }
  }

  const graded = gradeQuiz(quiz, answers)
  if ('error' in graded) {
    return NextResponse.json({ error: graded.error }, { status: 422 })
  }
  const now = new Date().toISOString()
  const attempt: any = await payload.create({
    collection: 'quizAttempts',
    data: {
      user: user.id,
      content: contentId,
      clientAttemptId: clientAttemptId ?? null,
      revision: doc.revision ?? 0,
      title: quiz.title,
      subject: quiz.subject,
      score: graded.score,
      total: graded.total,
      answers,
      attemptedAt: now,
    },
    overrideAccess: true,
  })
  void idOf
  return NextResponse.json({
    attemptId: String(attempt.id),
    duplicate: false,
    score: graded.score,
    total: graded.total,
    feedback: graded.feedback,
  })
}
